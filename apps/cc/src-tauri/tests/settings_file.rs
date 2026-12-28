use std::path::PathBuf;

use bitplane_cc_lib::settings_file::{edit, read};
use serde_json::json;

const URL: &str = "http://lab:7420";

#[test]
fn a_missing_file_is_created_with_a_version() {
    let file = File::new(None);
    assert_eq!(
        file.json(),
        json!({ "status": "missing", "document": null })
    );

    file.edit(&["accent"], Some("#7c8cff")).unwrap();

    assert_eq!(file.text(), "version = 1\naccent = \"#7c8cff\"\n");
}

#[test]
fn an_edit_keeps_comments_and_unknown_keys() {
    let file = File::new(Some(
        "# mine\nversion = 1\naccent = \"#4cb8b4\" # teal\n\n[editor]\ntabs = 2\n",
    ));

    file.edit(&["accent"], Some("#7c8cff")).unwrap();

    assert_eq!(
        file.text(),
        "# mine\nversion = 1\naccent = \"#7c8cff\" # teal\n\n[editor]\ntabs = 2\n"
    );
    assert_eq!(
        file.json(),
        json!({
            "status": "ok",
            "document": { "version": 1, "accent": "#7c8cff", "editor": { "tabs": 2 } },
        })
    );
}

#[test]
fn a_gateways_name_is_added_and_removed_but_its_table_stays() {
    let file = File::new(Some("version = 1\n"));

    file.edit(&["gateways", URL, "name"], Some("Lab")).unwrap();
    assert_eq!(
        file.text(),
        "version = 1\n\n[gateways.\"http://lab:7420\"]\nname = \"Lab\"\n"
    );

    file.edit(&["gateways", URL, "name"], None).unwrap();
    assert_eq!(file.json()["document"]["gateways"], json!({ URL: {} }));
}

#[test]
fn removing_what_isnt_there_adds_nothing() {
    let file = File::new(Some("version = 1\n"));

    file.edit(&["gateways", URL, "name"], None).unwrap();

    assert_eq!(file.text(), "version = 1\n");
}

#[test]
fn a_file_that_doesnt_load_is_never_written() {
    for (text, status) in [
        ("version = 1\naccent = \n", json!({ "line": 2, "col": 10 })),
        ("version = 2\n", json!({ "version": 2 })),
    ] {
        let file = File::new(Some(text));
        let read = file.json();
        assert_eq!(read["document"], json!(null));
        let details = read["status"].as_object().unwrap().values().next().unwrap();
        for (key, value) in status.as_object().unwrap() {
            assert_eq!(&details[key], value, "{read}");
        }

        file.edit(&["accent"], Some("#7c8cff")).unwrap_err();
        assert_eq!(file.text(), text);
    }
}

#[test]
fn a_value_where_a_table_belongs_is_refused() {
    let file = File::new(Some("gateways = 1\n"));

    let error = file
        .edit(&["gateways", URL, "name"], Some("Lab"))
        .unwrap_err();

    assert_eq!(error, "gateways must be a table");
}

struct File {
    _dir: tempfile::TempDir,
    path: PathBuf,
}

impl File {
    fn new(text: Option<&str>) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cc/settings.toml");
        if let Some(text) = text {
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, text).unwrap();
        }
        Self { _dir: dir, path }
    }

    fn edit(&self, keys: &[&str], value: Option<&str>) -> Result<(), String> {
        let keys: Vec<String> = keys.iter().map(ToString::to_string).collect();
        edit(&self.path, &keys, value)
    }

    fn text(&self) -> String {
        std::fs::read_to_string(&self.path).unwrap()
    }

    fn json(&self) -> serde_json::Value {
        serde_json::to_value(read(&self.path)).unwrap()
    }
}
