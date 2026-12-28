//! What the webview asks of the shell; its side is `apps/cc/src/shell.ts`.

use std::path::PathBuf;

use bitplane_protocol::settings::SettingsFile;
use serde::Serialize;
use tauri::State;

use crate::local_gateway::LocalGateway;
use crate::settings_file;

pub struct Shell {
    pub gateway: Gateway,
    pub settings: PathBuf,
}

pub enum Gateway {
    /// Someone else runs it; the webview reports when it can't connect.
    Explicit(String),
    Own(LocalGateway),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Startup {
    gateway_url: String,
    settings_path: String,
}

#[tauri::command]
pub fn startup(shell: State<'_, Shell>) -> Startup {
    Startup {
        gateway_url: match &shell.gateway {
            Gateway::Explicit(url) => url.clone(),
            Gateway::Own(gateway) => gateway.url.clone(),
        },
        settings_path: shell.settings.display().to_string(),
    }
}

#[tauri::command]
pub async fn ensure_gateway(shell: State<'_, Shell>) -> Result<(), String> {
    match &shell.gateway {
        Gateway::Explicit(_) => Ok(()),
        Gateway::Own(gateway) => gateway.ensure_running().await,
    }
}

#[tauri::command]
pub fn read_settings(shell: State<'_, Shell>) -> SettingsFile {
    settings_file::read(&shell.settings)
}

#[tauri::command]
pub fn edit_settings(
    shell: State<'_, Shell>,
    path: Vec<String>,
    value: Option<String>,
) -> Result<(), String> {
    settings_file::edit(&shell.settings, &path, value.as_deref())
}
