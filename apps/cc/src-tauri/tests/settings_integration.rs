//! Host settings through cc's daemon connection, against a daemon served
//! in-process with a settings file, and cc's own settings file.

mod support;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use bitplane_cc_lib::cc_settings::{self, DEFAULT_ACCENT, GatewaySetting};
use bitplane_cc_lib::daemon::{DaemonLink, DaemonStatus};
use bitplane_cc_lib::settings::{self, SettingsError};
use bitplane_protocol::settings::{
    FileStatus, SettingValue, SettingsOp, SettingsSetParams, WarningKind,
};
use bitplane_sessiond::env::EnvMap;
use bitplane_sessiond::paths::Dirs;
use bitplane_sessiond::server::{Config, ServeError, serve};
use tokio::sync::{mpsc, oneshot};
use tokio::task::JoinHandle;

const COMMENTED: &str = "# my notes\nversion = 1\n\n[env]\nEDITOR = \"vi\" # keep\n";

#[tokio::test]
async fn host_settings_are_read_and_patched_keeping_comments() {
    let host = Host::new(Some(COMMENTED));
    let link = host.connect().await;

    let before = settings::get(&link).await.unwrap();
    assert_eq!(before.file.status, FileStatus::Ok);
    let after = settings::set(
        &link,
        SettingsSetParams {
            revision: before.revision.clone(),
            ops: vec![SettingsOp::Set {
                path: vec!["env".into(), "FOO".into()],
                value: SettingValue::String("bar".into()),
            }],
        },
    )
    .await
    .unwrap();

    assert!(after.pending_restart);
    assert_eq!(after.file.document.unwrap()["env"]["FOO"], "bar");
    let text = std::fs::read_to_string(&host.settings).unwrap();
    assert!(text.starts_with("# my notes\nversion = 1\n"), "{text}");
    assert!(text.contains("EDITOR = \"vi\" # keep\n"), "{text}");
}

#[tokio::test]
async fn a_stale_revision_is_a_changed_file() {
    let host = Host::new(Some(COMMENTED));
    let link = host.connect().await;

    let error = settings::set(
        &link,
        SettingsSetParams {
            revision: Some("stale".into()),
            ops: vec![],
        },
    )
    .await
    .unwrap_err();

    assert!(matches!(error, SettingsError::Changed { .. }), "{error:?}");
}

#[tokio::test]
async fn a_write_that_breaks_the_file_names_its_op() {
    let host = Host::new(None);
    let link = host.connect().await;

    let error = settings::set(
        &link,
        SettingsSetParams {
            revision: None,
            ops: vec![
                SettingsOp::Set {
                    path: vec!["capture".into(), "enabled".into()],
                    value: SettingValue::Boolean(false),
                },
                SettingsOp::Set {
                    path: vec!["env".into()],
                    value: SettingValue::String("x".into()),
                },
            ],
        },
    )
    .await
    .unwrap_err();

    let SettingsError::Invalid { op, message } = error else {
        panic!("not invalid: {error:?}")
    };
    assert_eq!(op, Some(1));
    assert!(message.starts_with("ops[1]"), "{message}");
    assert!(!host.settings.exists());
}

#[test]
fn ccs_accent_is_saved_keeping_comments_and_unknown_keys() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::write(
        &path,
        "# mine\nversion = 1\naccent = \"#112233\" # favourite\nfont = \"Iosevka\"\n\n[later]\nk = 1\n",
    )
    .unwrap();
    assert_eq!(cc_settings::load(&path).accent, "#112233");

    let saved = cc_settings::set_accent(&path, "#445566").unwrap();

    assert_eq!(saved.accent, "#445566");
    assert_eq!(saved.file.document.unwrap()["font"], "Iosevka");
    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        "# mine\nversion = 1\naccent = \"#445566\" # favourite\nfont = \"Iosevka\"\n\n[later]\nk = 1\n"
    );
}

#[test]
fn gateways_are_added_renamed_and_removed_by_url() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::write(&path, "version = 1\naccent = \"#112233\" # mine\n").unwrap();

    cc_settings::set_gateway(&path, "http://box.lan:7420/", Some("server")).unwrap();
    cc_settings::set_gateway(&path, "http://127.0.0.1:7420", Some("This Mac")).unwrap();
    let renamed = cc_settings::set_gateway(&path, "http://box.lan:7420", None).unwrap();

    assert_eq!(
        renamed.gateways,
        [
            GatewaySetting {
                url: "http://box.lan:7420".into(),
                name: None,
            },
            GatewaySetting {
                url: "http://127.0.0.1:7420".into(),
                name: Some("This Mac".into()),
            },
        ]
    );
    let removed = cc_settings::remove_gateway(&path, "http://box.lan:7420").unwrap();
    assert_eq!(removed.gateways.len(), 1);
    assert_eq!(removed.accent, "#112233");
    assert!(
        std::fs::read_to_string(&path)
            .unwrap()
            .starts_with("version = 1\naccent = \"#112233\" # mine\n")
    );
}

#[test]
fn a_gateway_url_must_be_http_with_a_host() {
    for url in [
        "box:7420",
        "http://",
        "ftp://box",
        "http://box/ws",
        "http://a b",
    ] {
        assert!(cc_settings::normalize_gateway_url(url).is_err(), "{url}");
    }
    assert_eq!(
        cc_settings::normalize_gateway_url(" http://box:7420/ ").unwrap(),
        "http://box:7420"
    );
}

#[test]
fn ccs_missing_file_is_created_on_the_first_change() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("bitplane/cc/settings.toml");
    let loaded = cc_settings::load(&path);
    assert_eq!(loaded.file.status, FileStatus::Missing);
    assert_eq!(loaded.accent, DEFAULT_ACCENT);

    cc_settings::set_accent(&path, "#abcdef").unwrap();

    assert_eq!(
        std::fs::read_to_string(&path).unwrap(),
        "version = 1\naccent = \"#abcdef\"\n"
    );
}

#[test]
fn an_invalid_cc_file_gives_defaults_and_refuses_writes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::write(&path, "version = 1\naccent = \"#112233\"\nbroken =\n").unwrap();

    let loaded = cc_settings::load(&path);

    assert_eq!(loaded.accent, DEFAULT_ACCENT);
    let FileStatus::Invalid { line, .. } = loaded.file.status else {
        panic!("not invalid: {:?}", loaded.file.status)
    };
    assert_eq!(line, 3);
    assert!(cc_settings::set_accent(&path, "#445566").is_err());
    assert!(
        std::fs::read_to_string(&path)
            .unwrap()
            .ends_with("broken =\n")
    );
}

#[test]
fn a_newer_cc_file_gives_defaults_and_refuses_writes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::write(&path, "version = 2\naccent = \"#112233\"\n").unwrap();

    let loaded = cc_settings::load(&path);

    assert_eq!(loaded.accent, DEFAULT_ACCENT);
    assert_eq!(loaded.file.status, FileStatus::NewerVersion { version: 2 });
    assert!(cc_settings::set_accent(&path, "#445566").is_err());
}

#[test]
fn a_bad_accent_warns_and_uses_the_default() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::write(&path, "version = 1\naccent = \"teal\"\n").unwrap();

    let loaded = cc_settings::load(&path);

    assert_eq!(loaded.accent, DEFAULT_ACCENT);
    assert_eq!(loaded.file.status, FileStatus::Ok);
    assert_eq!(loaded.warnings[0].path, ["accent"]);
    assert_eq!(loaded.warnings[0].kind, WarningKind::InvalidValue);
    assert!(cc_settings::set_accent(&path, "teal").is_err());
}

#[test]
fn an_unreadable_cc_file_gives_defaults_and_refuses_writes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("settings.toml");
    std::fs::create_dir(&path).unwrap();

    let loaded = cc_settings::load(&path);

    assert_eq!(loaded.accent, DEFAULT_ACCENT);
    assert!(
        matches!(loaded.file.status, FileStatus::Unreadable { .. }),
        "{:?}",
        loaded.file.status
    );
    let error = cc_settings::set_accent(&path, "#445566").unwrap_err();
    assert!(
        error.starts_with(&format!("can't read {}: ", path.display())),
        "{error}"
    );
}

#[test]
fn ccs_file_ignores_a_relative_xdg_config_home() {
    let env = EnvMap::from([
        ("XDG_CONFIG_HOME".to_string(), "relative/config".to_string()),
        ("HOME".to_string(), "/home/me".to_string()),
    ]);

    assert_eq!(
        cc_settings::locate(&env),
        Path::new("/home/me/.config/bitplane/cc/settings.toml")
    );
}

#[test]
fn claude_lookup_drops_a_malformed_reference_as_sessiond_does() {
    let dir = tempfile::tempdir().unwrap();
    let bin = dir.path().join("bin");
    std::fs::create_dir(&bin).unwrap();
    let claude = bin.join("claude");
    std::fs::write(&claude, "#!/bin/sh\n").unwrap();
    std::fs::set_permissions(&claude, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
    let base = EnvMap::from([("PATH".to_string(), bin.display().to_string())]);
    let env = BTreeMap::from([("PATH".to_string(), Some("/nowhere:${1A}".to_string()))]);

    let found = settings::claude_on_path(&base, &env, &BTreeMap::new());

    assert_eq!(found, Some(claude.display().to_string()));
}

/// A host's directories and settings file in a short temp dir (macOS caps
/// socket paths at 104 bytes), with a daemon served in-process.
struct Host {
    gateway: support::TestGateway,
    settings: PathBuf,
    _daemon: InProcess,
    _root: tempfile::TempDir,
}

impl Host {
    fn new(settings: Option<&str>) -> Self {
        let root = tempfile::Builder::new()
            .prefix("cc")
            .tempdir_in("/tmp")
            .unwrap();
        let dirs = support::daemon_dirs(root.path());
        let gateway = support::TestGateway::start(root.path());
        let file = root.path().join("settings.toml");
        if let Some(text) = settings {
            std::fs::write(&file, text).unwrap();
        }
        let daemon = InProcess::serve(&dirs, &file);
        Self {
            gateway,
            settings: file,
            _daemon: daemon,
            _root: root,
        }
    }

    async fn connect(&self) -> Arc<DaemonLink> {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let link = DaemonLink::new(
            self.gateway.config(),
            Arc::new(move |status| {
                let _ = tx.send(status);
            }),
        );
        link.start();
        let deadline = Instant::now() + Duration::from_secs(15);
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            let status = tokio::time::timeout(left, rx.recv())
                .await
                .expect("timed out connecting")
                .expect("the link stopped");
            if matches!(status, DaemonStatus::Connected { .. }) {
                return link;
            }
        }
    }
}

struct InProcess {
    _stop: oneshot::Sender<()>,
    _task: JoinHandle<Result<(), ServeError>>,
}

impl InProcess {
    fn serve(dirs: &Dirs, settings: &Path) -> Self {
        let (stop, stopped) = oneshot::channel::<()>();
        let config = Config {
            dirs: dirs.clone(),
            listener: None,
            // SAFETY: getuid has no preconditions.
            peer_uid: unsafe { libc::getuid() },
            modules: vec![],
            env: Some(EnvMap::new()),
            settings: settings.to_path_buf(),
            home: dirs.state.join("home"),
            on_ready: None,
        };
        let task = tokio::spawn(serve(config, async move {
            let _ = stopped.await;
        }));
        Self {
            _stop: stop,
            _task: task,
        }
    }
}
