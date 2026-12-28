//! cc's own settings, `bitplane/cc/settings.toml` under the config dir. The
//! webview knows the keys; this reads the file and applies single edits, so
//! comments and unknown keys survive.

use std::io::Write;
use std::path::{Path, PathBuf};

use bitplane_protocol::settings::{FileStatus, SettingsFile};
use toml_edit::{DocumentMut, Item, Table, TableLike, Value};

use crate::home;

/// The newest `version` this cc reads.
const VERSION: i64 = 1;

/// Under `$XDG_CONFIG_HOME` when absolute, else `~/.config`.
pub fn locate() -> PathBuf {
    std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|dir| dir.is_absolute())
        .unwrap_or_else(|| home::user_home().join(".config"))
        .join("bitplane/cc/settings.toml")
}

pub fn read(path: &Path) -> SettingsFile {
    let (status, doc) = load(path);
    SettingsFile {
        status,
        document: doc.map(|doc| table_json(doc.as_table())),
    }
}

/// Sets the string at `keys`, or removes it with `None`, creating a missing
/// file. Refused for a file that won't load.
pub fn edit(path: &Path, keys: &[String], value: Option<&str>) -> Result<(), String> {
    let mut doc = match load(path) {
        (FileStatus::Missing, _) => {
            let mut doc = DocumentMut::new();
            doc["version"] = toml_edit::value(VERSION);
            doc
        }
        (FileStatus::Ok, Some(doc)) => doc,
        _ => {
            return Err(format!(
                "{} doesn't load, so cc won't change it",
                path.display()
            ));
        }
    };
    let Some((key, tables)) = keys.split_last() else {
        return Err("no key to edit".into());
    };
    match value {
        Some(value) => set(doc.as_table_mut(), tables, key, value)?,
        None => remove(doc.as_table_mut(), tables, key),
    }
    write_atomically(path, doc.to_string().as_bytes())
        .map_err(|error| format!("{}: {error}", path.display()))
}

fn set(root: &mut Table, tables: &[String], key: &str, value: &str) -> Result<(), String> {
    let mut table: &mut dyn TableLike = root;
    for (depth, name) in tables.iter().enumerate() {
        table = table
            .entry(name)
            .or_insert_with(|| {
                let mut table = Table::new();
                // No `[gateways]` header above `[gateways."<url>"]`.
                table.set_implicit(depth + 1 < tables.len());
                Item::Table(table)
            })
            .as_table_like_mut()
            .ok_or_else(|| format!("{} must be a table", tables[..=depth].join(".")))?;
    }
    match table.get_mut(key).and_then(Item::as_value_mut) {
        // Keeps the comment behind the value.
        Some(old) => {
            let decor = old.decor().clone();
            *old = value.into();
            *old.decor_mut() = decor;
        }
        None => {
            table.insert(key, toml_edit::value(value));
        }
    }
    Ok(())
}

fn remove(root: &mut Table, tables: &[String], key: &str) {
    let mut table: &mut dyn TableLike = root;
    for name in tables {
        match table.get_mut(name).and_then(Item::as_table_like_mut) {
            Some(inner) => table = inner,
            None => return,
        }
    }
    table.remove(key);
}

fn load(path: &Path) -> (FileStatus, Option<DocumentMut>) {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return (FileStatus::Missing, None);
        }
        Err(error) => {
            let message = error.to_string();
            return (FileStatus::Unreadable { message }, None);
        }
    };
    let invalid = |message: String, offset: usize| {
        let (line, col) = line_col(&bytes, offset);
        (FileStatus::Invalid { message, line, col }, None)
    };
    let text = match std::str::from_utf8(&bytes) {
        Ok(text) => text,
        Err(error) => return invalid("not UTF-8".into(), error.valid_up_to()),
    };
    let doc = match text.parse::<DocumentMut>() {
        Ok(doc) => doc,
        Err(error) => {
            let offset = error.span().map_or(0, |span| span.start);
            return invalid(error.message().trim().to_string(), offset);
        }
    };
    let version = doc.get("version").and_then(Item::as_integer);
    match version.filter(|version| *version > VERSION) {
        Some(version) => {
            let version = u32::try_from(version).unwrap_or(u32::MAX);
            (FileStatus::NewerVersion { version }, None)
        }
        None => (FileStatus::Ok, Some(doc)),
    }
}

/// Through a temp file renamed over `path`, so a crash leaves the old file or
/// the new one. An existing file keeps its permissions.
fn write_atomically(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let dir = path.parent().unwrap_or(Path::new("/"));
    std::fs::create_dir_all(dir)?;
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let temp = dir.join(format!(".{name}.{}.tmp", std::process::id()));
    let write = || {
        let mut file = std::fs::File::create(&temp)?;
        if let Ok(meta) = std::fs::metadata(path) {
            file.set_permissions(meta.permissions())?;
        }
        file.write_all(bytes)?;
        file.sync_all()?;
        std::fs::rename(&temp, path)
    };
    let result = write();
    if result.is_err() {
        let _ = std::fs::remove_file(&temp);
    }
    result
}

/// 1-based line and column (in characters) of byte `offset`.
fn line_col(bytes: &[u8], offset: usize) -> (u32, u32) {
    let before = String::from_utf8_lossy(&bytes[..offset.min(bytes.len())]).into_owned();
    let line = before.matches('\n').count() + 1;
    let col = before.rsplit('\n').next().unwrap_or("").chars().count() + 1;
    (line as u32, col as u32)
}

fn json(item: &Item) -> serde_json::Value {
    match item {
        Item::None => serde_json::Value::Null,
        Item::Value(value) => value_json(value),
        Item::Table(table) => table_json(table),
        Item::ArrayOfTables(tables) => tables.iter().map(|table| table_json(table)).collect(),
    }
}

fn table_json(table: &dyn TableLike) -> serde_json::Value {
    let entries = table
        .iter()
        .map(|(key, item)| (key.to_string(), json(item)));
    serde_json::Value::Object(entries.collect())
}

fn value_json(value: &Value) -> serde_json::Value {
    match value {
        Value::String(text) => text.value().clone().into(),
        Value::Integer(int) => (*int.value()).into(),
        Value::Float(float) => (*float.value()).into(),
        Value::Boolean(flag) => (*flag.value()).into(),
        Value::Datetime(datetime) => datetime.value().to_string().into(),
        Value::Array(array) => array.iter().map(value_json).collect(),
        Value::InlineTable(table) => table_json(table),
    }
}
