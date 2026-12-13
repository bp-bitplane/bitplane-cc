//! cc's own settings file, `bitplane/cc/settings.toml` under the config
//! dir. It follows sessiond's conventions: `version = 1`, written through
//! `toml_edit` so comments and unknown keys survive, created on the first
//! change, and a file that won't load leaves cc on its defaults.

use std::path::{Path, PathBuf};

use bitplane_protocol::settings::{FileStatus, SettingsFile, SettingsWarning, WarningKind};
use bitplane_sessiond::config_file::{self, TomlFile};
use serde::{Deserialize, Serialize};
use specta::Type;
use toml_edit::{DocumentMut, Item};

use crate::env::EnvMap;

pub const VERSION: i64 = 1;
pub const DEFAULT_ACCENT: &str = "#4cb8b4";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CcSettings {
    pub path: String,
    /// The file as it was last read or written; `invalid`, `unreadable`
    /// and `newerVersion` lock editing.
    pub file: SettingsFile,
    /// `#rrggbb`, the default when the file doesn't give a valid one.
    pub accent: String,
    pub default_accent: String,
    pub warnings: Vec<SettingsWarning>,
}

/// The settings cc started with, and the UI's changes since; hand edits
/// apply at the next start.
pub struct CcSettingsStore {
    path: PathBuf,
    current: std::sync::Mutex<CcSettings>,
}

impl CcSettingsStore {
    pub fn load(path: PathBuf) -> Self {
        let current = std::sync::Mutex::new(load(&path));
        Self { path, current }
    }

    pub fn get(&self) -> CcSettings {
        self.current.lock().unwrap().clone()
    }

    pub fn set_accent(&self, accent: &str) -> Result<CcSettings, String> {
        let mut current = self.current.lock().unwrap();
        *current = set_accent(&self.path, accent)?;
        Ok(current.clone())
    }
}

/// `bitplane/cc/settings.toml` under the config dir, as sessiond finds its own.
pub fn locate(env: &EnvMap) -> PathBuf {
    config_file::config_dir(env).join("bitplane/cc/settings.toml")
}

pub fn load(path: &Path) -> CcSettings {
    let TomlFile { status, doc, .. } = config_file::read(path, VERSION);
    let mut settings = CcSettings {
        path: path.display().to_string(),
        file: SettingsFile {
            status,
            document: doc.as_ref().map(|doc| config_file::to_json(doc.as_item())),
        },
        accent: DEFAULT_ACCENT.into(),
        default_accent: DEFAULT_ACCENT.into(),
        warnings: Vec::new(),
    };
    if settings.file.status != FileStatus::Ok {
        return settings;
    }
    if let Some(accent) = doc.as_ref().and_then(|doc| doc.get("accent")) {
        match accent.as_str().filter(|accent| is_hex(accent)) {
            Some(accent) => settings.accent = accent.to_lowercase(),
            None => settings.warnings.push(SettingsWarning {
                path: vec!["accent".into()],
                kind: WarningKind::InvalidValue,
                message: format!(
                    "accent must be a colour like \"{DEFAULT_ACCENT}\"; using the default"
                ),
            }),
        }
    }
    settings
}

/// Writes `accent`, creating the file with `version = 1` when missing.
/// Refused for a bad colour, and for a file that won't load.
pub fn set_accent(path: &Path, accent: &str) -> Result<CcSettings, String> {
    if !is_hex(accent) {
        return Err(format!("{accent} isn't a colour like \"{DEFAULT_ACCENT}\""));
    }
    let TomlFile { status, doc, .. } = config_file::read(path, VERSION);
    let mut doc = match (status, doc) {
        (FileStatus::Missing, _) => {
            let mut doc = DocumentMut::new();
            doc["version"] = toml_edit::value(VERSION);
            doc
        }
        (FileStatus::Ok, Some(doc)) => doc,
        (status, _) => return Err(status_error(&status, path)),
    };
    match doc.get_mut("accent").and_then(Item::as_value_mut) {
        Some(value) => {
            let decor = value.decor().clone();
            *value = accent.into();
            *value.decor_mut() = decor;
        }
        None => doc["accent"] = toml_edit::value(accent),
    }
    config_file::write_atomically(path, doc.to_string().as_bytes(), 0o666)
        .map_err(|error| format!("{}: {error}", path.display()))?;
    Ok(load(path))
}

/// Why the file can't be edited, in the words cc shows.
pub fn status_error(status: &FileStatus, path: &Path) -> String {
    match status {
        FileStatus::Invalid { message, line, col } => format!(
            "{} is not valid TOML (line {line}, column {col}): {message}",
            path.display()
        ),
        FileStatus::NewerVersion { version } => {
            format!("written by a newer cc (version {version}); edit by hand or upgrade")
        }
        FileStatus::Unreadable { message } => format!("can't read {}: {message}", path.display()),
        _ => format!("{} can't be read", path.display()),
    }
}

fn is_hex(accent: &str) -> bool {
    accent.len() == 7
        && accent.starts_with('#')
        && accent[1..].chars().all(|c| c.is_ascii_hexdigit())
}
