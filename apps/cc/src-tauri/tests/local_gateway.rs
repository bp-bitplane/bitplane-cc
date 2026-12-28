//! Starts the bundled gateway as cc does, with its home in a temp dir and no
//! hosts, so no daemon runs.

use std::net::TcpListener;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::Command;

use bitplane_cc_lib::local_gateway::LocalGateway;

const BUNDLED_GATEWAY: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/binaries/bpg-server-",
    env!("CC_TARGET_TRIPLE")
);

#[tokio::test]
async fn starts_one_gateway_however_many_ask() {
    let fixture = Fixture::new("");
    let (first, second) = tokio::join!(
        fixture.gateway.ensure_running(),
        fixture.gateway.ensure_running()
    );

    assert_eq!((first, second), (Ok(()), Ok(())));
    fixture.gateway.ensure_running().await.unwrap();
    assert_eq!(fixture.started(), 1);
}

#[tokio::test]
async fn starts_a_gateway_again_after_it_exited() {
    let fixture = Fixture::new("");
    fixture.gateway.ensure_running().await.unwrap();

    fixture.kill_all();
    fixture.gateway.ensure_running().await.unwrap();

    assert_eq!(fixture.started(), 2);
}

#[tokio::test]
async fn says_why_the_gateway_exited() {
    let fixture = Fixture::new("not toml");

    let error = fixture.gateway.ensure_running().await.unwrap_err();

    assert!(error.starts_with("the local gateway exited: "), "{error}");
    assert!(error.contains("config.toml"), "{error}");
}

#[tokio::test]
async fn never_starts_a_gateway_where_something_else_listens() {
    let fixture = Fixture::new("");
    let address = fixture.gateway.url.strip_prefix("http://").unwrap();
    let listener = TcpListener::bind(address).unwrap();
    std::thread::spawn(move || {
        use std::io::{Read, Write};
        for mut stream in listener.incoming().flatten() {
            let _ = stream.read(&mut [0; 1024]);
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\n\r\n");
        }
    });

    let error = fixture.gateway.ensure_running().await.unwrap_err();

    assert!(error.contains("not as a bitplane gateway"), "{error}");
    assert_eq!(fixture.started(), 0);
}

struct Fixture {
    dir: tempfile::TempDir,
    gateway: LocalGateway,
}

impl Fixture {
    /// `config` is the gateway's `config.toml`.
    fn new(config: &str) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let home = root.join(".bitplane/gateway");
        std::fs::create_dir_all(&home).unwrap();
        std::fs::write(home.join("config.toml"), config).unwrap();
        // Records each gateway's pid, so the test can count and end them.
        let exe = root.join("bpg-server");
        let script = format!(
            "#!/bin/sh\necho $$ >> '{}'\nexec '{BUNDLED_GATEWAY}' \"$@\"\n",
            pids(root).display()
        );
        std::fs::write(&exe, script).unwrap();
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755)).unwrap();
        let port = TcpListener::bind("127.0.0.1:0")
            .and_then(|listener| listener.local_addr())
            .unwrap()
            .port();
        let path = root.display().to_string();
        let gateway = LocalGateway {
            url: format!("http://127.0.0.1:{port}"),
            exe,
            state_dir: home.join("state"),
            env: ["HOME", "BITPLANE_HOME_DIR", "XDG_RUNTIME_DIR", "TMPDIR"]
                .map(|name| (name.to_string(), path.clone()))
                .into(),
        };
        Self { dir, gateway }
    }

    fn pids(&self) -> Vec<String> {
        let text = std::fs::read_to_string(pids(self.dir.path())).unwrap_or_default();
        text.lines().map(String::from).collect()
    }

    fn started(&self) -> usize {
        self.pids().len()
    }

    fn kill_all(&self) {
        for pid in self.pids() {
            let _ = Command::new("kill").args(["-9", &pid]).output();
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        self.kill_all();
    }
}

fn pids(root: &Path) -> std::path::PathBuf {
    root.join("pids")
}
