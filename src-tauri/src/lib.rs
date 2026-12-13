//! bitplane Command Center: a sidebar of bitplane planes and tabbed terminal
//! sessions rooted in them.

pub mod agents;
pub mod app;
pub mod contract;
pub mod daemon;
pub mod diff;
pub mod editor;
pub mod env;
pub mod files;
pub mod git;
pub mod ipc;
pub mod jobs;
pub mod persist;
pub mod planes;
pub mod proto_git_log;
pub mod sessions;
pub mod workspace;

use std::sync::Arc;

use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
use tauri::{Manager, Runtime, Url, WindowEvent};
use tauri_plugin_window_state::StateFlags;
use tauri_specta::Event;

use crate::app::{App, DataDir, Emitters};
use crate::daemon::DaemonLink;
use crate::ipc::{
    AgentChanged, AgentKindsChanged, CreateChanged, CreateLog, DaemonChanged, FileTabsChanged,
    FilesChanged, PlanesChanged, SessionChanged, SourceControlChanged,
};
use crate::workspace::WorkspaceEmitters;

/// Where tauri-specta writes the TypeScript bindings.
pub const BINDINGS_PATH: &str = "../src/ipc/bindings.ts";

pub fn run() {
    let builder = ipc::builder();
    #[cfg(debug_assertions)]
    export_bindings(&builder, BINDINGS_PATH).expect("exporting TypeScript bindings");
    let invoke_handler = ipc::invoke_handler(&builder);

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(navigation_guard())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION)
                .build(),
        )
        .menu(menu)
        .invoke_handler(invoke_handler)
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event
                && let Some(app) = window.try_state::<ipc::AppState>()
            {
                app.close_window(window.label());
            }
        })
        .setup(move |tauri_app| {
            builder.mount_events(tauri_app);
            let handle = tauri_app.handle().clone();
            let daemon = {
                let handle = handle.clone();
                DaemonLink::new(
                    proto_daemon_dirs(),
                    bundled_daemon(),
                    Arc::new(move |status| {
                        let _ = DaemonChanged(status).emit(&handle);
                    }),
                )
            };
            match bitplane_sessiond::build::of(&bundled_daemon()) {
                Ok(build) => daemon.ships(build),
                Err(error) => eprintln!("bitplane-cc: no bundled daemon to hand over to: {error}"),
            }
            let emitters = Emitters {
                planes: {
                    let handle = handle.clone();
                    Arc::new(move |model| {
                        let _ = PlanesChanged(model).emit(&handle);
                    })
                },
                session: {
                    let handle = handle.clone();
                    Arc::new(move |event| {
                        let _ = SessionChanged(event).emit(&handle);
                    })
                },
                agent: {
                    let handle = handle.clone();
                    Arc::new(move |event| {
                        let _ = AgentChanged(event).emit(&handle);
                    })
                },
                agent_kinds: {
                    let handle = handle.clone();
                    Arc::new(move |kinds| {
                        let _ = AgentKindsChanged(kinds).emit(&handle);
                    })
                },
                create: {
                    let handle = handle.clone();
                    Arc::new(move |event| {
                        let _ = CreateChanged(event).emit(&handle);
                    })
                },
                create_log: {
                    let handle = handle.clone();
                    Arc::new(move |event| {
                        let _ = CreateLog(event).emit(&handle);
                    })
                },
                workspace: WorkspaceEmitters {
                    source_control: {
                        let handle = handle.clone();
                        Arc::new(move |window, event| {
                            let _ = SourceControlChanged(event).emit_to(&handle, window);
                        })
                    },
                    file_tabs: {
                        let handle = handle.clone();
                        Arc::new(move |window, event| {
                            let _ = FileTabsChanged(event).emit_to(&handle, window);
                        })
                    },
                    files: {
                        let handle = handle.clone();
                        Arc::new(move |window, event| {
                            let _ = FilesChanged(event).emit_to(&handle, window);
                        })
                    },
                },
            };
            let data_dir = match tauri_app.path().app_data_dir() {
                Ok(dir) => Some(DataDir(dir)),
                Err(error) => {
                    eprintln!("bitplane-cc: no app data directory, nothing is saved: {error}");
                    None
                }
            };
            let app = App::new(env::original(), &daemon, data_dir, emitters);
            tauri_app.manage::<ipc::AppState>(Arc::clone(&app));
            tauri_app.manage::<ipc::DaemonState>(Arc::clone(&daemon));
            tauri::async_runtime::spawn(async move {
                daemon.start();
                app.capture_env().await;
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("building the tauri application")
        .run(|_, _| {});
}

/// Keep the window on cc's own page: terminal output is untrusted, and its
/// links open in the browser instead.
fn navigation_guard<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("navigation-guard")
        .on_navigation(|webview, url| {
            let config = webview.app_handle().config();
            let dev_url = config.build.dev_url.as_ref().filter(|_| cfg!(dev));
            is_app_page(url, dev_url)
        })
        .build()
}

fn is_app_page(url: &Url, dev_url: Option<&Url>) -> bool {
    url.scheme() == "tauri"
        || url.host_str() == Some("tauri.localhost")
        || dev_url.is_some_and(|dev| dev.origin() == url.origin())
}

/// Tauri puts the sidecar next to cc's own executable, in a bundle and in
/// `target/<profile>` alike.
fn bundled_daemon() -> std::path::PathBuf {
    let exe = std::env::current_exe().unwrap_or_default();
    exe.with_file_name(bitplane_sessiond::DAEMON_NAME)
}

/// PROTOTYPE (alfonz/proto-git-graph): its own daemon under `bp-proto/`, so it never
/// attaches to an installed cc's older daemon. Short: the socket path must stay under 104 bytes.
fn proto_daemon_dirs() -> Result<bitplane_sessiond::paths::Dirs, String> {
    use bitplane_sessiond::paths::Dirs;
    let host = Dirs::for_host()?;
    let base = |dir: &std::path::Path| dir.ancestors().nth(3).unwrap_or(dir).join("bp-proto");
    Ok(Dirs::for_version(&base(&host.runtime), &base(&host.state)))
}

/// Write the TypeScript bindings to `path`.
pub fn export_bindings<R: Runtime>(
    builder: &tauri_specta::Builder<R>,
    path: impl AsRef<std::path::Path>,
) -> Result<(), String> {
    builder
        .export(
            specta_typescript::Typescript::default().header("// @ts-nocheck"),
            path,
        )
        .map_err(|e| e.to_string())
}

/// The standard menus minus Close Window, whose ⌘W closes a tab here.
fn menu<R: Runtime>(handle: &tauri::AppHandle<R>) -> tauri::Result<Menu<R>> {
    let name = handle.package_info().name.clone();
    Menu::with_items(
        handle,
        &[
            &Submenu::with_items(
                handle,
                &name,
                true,
                &[
                    &PredefinedMenuItem::about(handle, None, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::services(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::hide(handle, None)?,
                    &PredefinedMenuItem::hide_others(handle, None)?,
                    &PredefinedMenuItem::show_all(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::quit(handle, None)?,
                ],
            )?,
            &Submenu::with_items(
                handle,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::undo(handle, None)?,
                    &PredefinedMenuItem::redo(handle, None)?,
                    &PredefinedMenuItem::separator(handle)?,
                    &PredefinedMenuItem::cut(handle, None)?,
                    &PredefinedMenuItem::copy(handle, None)?,
                    &PredefinedMenuItem::paste(handle, None)?,
                    &PredefinedMenuItem::select_all(handle, None)?,
                ],
            )?,
            &Submenu::with_items(
                handle,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(handle, None)?,
                    &PredefinedMenuItem::maximize(handle, None)?,
                    &PredefinedMenuItem::fullscreen(handle, None)?,
                ],
            )?,
        ],
    )
}
