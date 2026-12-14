//! bitplane Command Center: a sidebar of bitplane planes and tabbed terminal
//! sessions rooted in them.

pub mod agents;
pub mod app;
pub mod backoff;
pub mod cc_settings;
pub mod contract;
pub mod daemon;
pub mod diff;
pub mod editor;
pub mod env;
pub mod files;
pub mod gateway;
pub mod gateway_link;
pub mod git;
pub mod hub;
pub mod ipc;
pub mod jobs;
pub mod persist;
pub mod planes;
pub mod sessions;
pub mod settings;
pub mod workspace;

use std::sync::Arc;

use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
use tauri::{Manager, Runtime, Url, WindowEvent};
use tauri_plugin_window_state::StateFlags;
use tauri_specta::Event;

use crate::app::DataDir;
use crate::hub::{Hub, HubEmitters};
use crate::ipc::{
    AgentChanged, AgentKindsChanged, CreateChanged, CreateLog, DaemonChanged, FileTabsChanged,
    FilesChanged, GatewaysChanged, PlanesChanged, SessionChanged, SourceControlChanged,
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
            let emitters = HubEmitters {
                gateways: {
                    let handle = handle.clone();
                    Arc::new(move |gateways| {
                        let _ = GatewaysChanged(gateways).emit(&handle);
                    })
                },
                daemon: {
                    let handle = handle.clone();
                    Arc::new(move |status| {
                        let _ = DaemonChanged(status).emit(&handle);
                    })
                },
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
            let explicit = explicit_gateway();
            let data_dir = match tauri_app.path().app_data_dir() {
                // Apart from the normal data dir, so a second cc beside the installed one can't overwrite its state.
                Ok(dir) => Some(DataDir(match &explicit {
                    Some(url) => dir.join("explicit").join(url_dir_name(url)),
                    None => dir,
                })),
                Err(error) => {
                    eprintln!("bitplane-cc: no app data directory, nothing is saved: {error}");
                    None
                }
            };
            let own = match explicit {
                Some(url) => Hub::explicit_gateway(url),
                None => Hub::own_gateway(Some(bundled_gateway()), gateway_state_dir()),
            };
            let hub = Hub::new(env::original(), data_dir, own, emitters);
            let settings = Arc::new(cc_settings::CcSettingsStore::load(cc_settings::locate(
                &env::original(),
            )));
            let gateways = settings.get().gateways;
            tauri_app.manage::<ipc::AppState>(Arc::clone(&hub));
            tauri_app.manage::<ipc::CcSettingsState>(settings);
            tauri::async_runtime::spawn(async move {
                hub.start(&gateways).await;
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
fn bundled_gateway() -> std::path::PathBuf {
    let exe = std::env::current_exe().unwrap_or_default();
    exe.with_file_name("bpg-server")
}

fn explicit_gateway() -> Option<String> {
    let url = std::env::var(gateway::EXPLICIT_GATEWAY_ENV)
        .ok()
        .filter(|url| !url.trim().is_empty())?;
    match cc_settings::normalize_gateway_url(&url) {
        Ok(url) => Some(url),
        Err(error) => {
            eprintln!("bitplane-cc: {}: {error}", gateway::EXPLICIT_GATEWAY_ENV);
            std::process::exit(2);
        }
    }
}

fn url_dir_name(url: &str) -> String {
    url.split_once("://")
        .map_or(url, |(_, rest)| rest)
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

/// `$BITPLANE_HOME_DIR/.bitplane/gateway/state`, where the gateway's start
/// lock is.
fn gateway_state_dir() -> std::path::PathBuf {
    bitplane_sessiond::paths::home_dir(&|name| std::env::var(name).ok())
        .join(".bitplane/gateway/state")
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
