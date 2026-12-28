//! bitplane Command Center: a sidebar of bitplane planes and tabbed terminal
//! sessions rooted in them.

pub mod agents;
pub mod app;
pub mod backoff;
pub mod cc_settings;
pub mod commands;
pub mod contract;
pub mod daemon;
pub mod diff;
pub mod editor;
pub mod env;
pub mod files;
pub mod gateway;
pub mod gateway_link;
pub mod git;
pub mod home;
pub mod hub;
pub mod ipc;
pub mod jobs;
pub mod local_gateway;
pub mod persist;
pub mod planes;
pub mod sessions;
pub mod settings;
pub mod settings_file;
pub mod workspace;

use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
use tauri::{Manager, Runtime, Url};
use tauri_plugin_window_state::StateFlags;

use crate::commands::{Gateway, Shell};
use crate::local_gateway::LocalGateway;

const EXPLICIT_GATEWAY_ENV: &str = "BITPLANE_CC_GATEWAY";

/// Where tauri-specta writes the TypeScript bindings.
pub const BINDINGS_PATH: &str = "../../../src/ipc/bindings.ts";

pub fn run() {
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
        .invoke_handler(tauri::generate_handler![
            commands::startup,
            commands::ensure_gateway,
            commands::read_settings,
            commands::edit_settings,
        ])
        .setup(|app| {
            let dev_url = app.config().build.dev_url.clone().filter(|_| cfg!(dev));
            app.manage(Shell {
                gateway: match explicit_gateway() {
                    Some(url) => Gateway::Explicit(url),
                    None => Gateway::Own(own_gateway(dev_url)),
                },
                settings: settings_file::locate(),
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("running the tauri application");
}

/// The bundled gateway, which always serves a release build's page; `dev_url`
/// is the page of a dev build.
fn own_gateway(dev_url: Option<Url>) -> LocalGateway {
    LocalGateway {
        url: local_gateway::URL.into(),
        exe: bundled_gateway(),
        state_dir: home::bitplane_home().join(".bitplane/gateway/state"),
        env: dev_url
            .map(|url| ("BPG_ALLOWED_ORIGINS".into(), url.into()))
            .into_iter()
            .collect(),
    }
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

/// A gateway cc uses instead of starting its own.
fn explicit_gateway() -> Option<String> {
    let url = std::env::var(EXPLICIT_GATEWAY_ENV)
        .ok()
        .filter(|url| !url.trim().is_empty())?;
    match local_gateway::normalize_url(&url) {
        Ok(url) => Some(url),
        Err(error) => {
            eprintln!("bitplane-cc: {EXPLICIT_GATEWAY_ENV}: {error}");
            std::process::exit(2);
        }
    }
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
