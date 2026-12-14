//! The bundled gateway, run per test: its `local` host bridges to whatever
//! daemon the test serves in [`daemon_dirs`], behind a stand-in for the
//! daemon the gateway would start.
#![allow(dead_code)]

use std::io::BufRead;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use bitplane_cc_lib::daemon::GatewayConfig;
use bitplane_sessiond::paths::{Dirs, Layout};

pub const BUNDLED_GATEWAY: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/binaries/bpg-server-",
    env!("CC_TARGET_TRIPLE")
);
/// The daemon the bundled gateway embeds, left by `scripts/build-sidecar.sh`.
pub const DAEMON: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/target/sidecar/bitplane-sessiond"
);

pub struct TestGateway {
    pub child: Child,
    pub url: String,
    pub state_dir: PathBuf,
    pub log: PathBuf,
}

impl TestGateway {
    /// A gateway whose home and runtime dir are under `root`; its `local`
    /// host finds the daemon in [`daemon_dirs`].
    pub fn start(root: &Path) -> Self {
        Self::start_with(root, None, "127.0.0.1:0")
    }

    /// With `config` as its `config.toml` (the default when `None`) on
    /// `listen`; a stub `ssh` that runs the remote command here is first on
    /// its `PATH`.
    pub fn start_with(root: &Path, config: Option<&str>, listen: &str) -> Self {
        Self::spawn(root, config, listen, &[])
    }

    fn spawn(root: &Path, config: Option<&str>, listen: &str, args: &[&str]) -> Self {
        let env = env(root);
        install_stand_in(root);
        install_ssh_stub(root);
        if let Some(config) = config {
            let path = root.join("home/.bitplane/gateway/config.toml");
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, config).unwrap();
        }
        let log = root.join("bpg-server.log");
        let mut child = Command::new(BUNDLED_GATEWAY)
            .args(["--listen", listen])
            .args(args)
            .env_clear()
            .envs(env)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut lines = std::io::BufReader::new(child.stderr.take().unwrap()).lines();
        let mut file = std::fs::File::create(&log).unwrap();
        let address = loop {
            let line = lines
                .next()
                .unwrap_or_else(|| panic!("bpg-server exited; see {}", log.display()))
                .unwrap();
            use std::io::Write;
            writeln!(file, "{line}").unwrap();
            if let Some(rest) = line.split("listening on ").nth(1) {
                break rest.split_whitespace().next().unwrap().to_string();
            }
        };
        std::thread::spawn(move || {
            use std::io::Write;
            for line in lines.map_while(Result::ok) {
                let _ = writeln!(file, "{line}");
            }
        });
        Self {
            child,
            url: format!("http://{address}"),
            state_dir: root.join("home/.bitplane/gateway/state"),
            log,
        }
    }

    /// An on-demand gateway, as cc starts it, on `listen`.
    pub fn start_on_demand(root: &Path, listen: &str) -> Self {
        Self::spawn(root, None, listen, &["--on-demand"])
    }

    pub fn config(&self) -> GatewayConfig {
        GatewayConfig {
            url: self.url.clone(),
            start: None,
            state_dir: self.state_dir.clone(),
            start_env: Vec::new(),
        }
    }

    pub fn stop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for TestGateway {
    fn drop(&mut self) {
        self.stop();
    }
}

/// What the gateway and any daemon it starts see: every path under `root`,
/// so nothing reaches the user's own daemons.
pub fn env(root: &Path) -> Vec<(String, String)> {
    let path = |relative: &str| root.join(relative).display().to_string();
    vec![
        ("HOME".into(), path("home")),
        ("BITPLANE_HOME_DIR".into(), path("home")),
        ("XDG_RUNTIME_DIR".into(), path("run")),
        ("TMPDIR".into(), path("run")),
        ("XDG_STATE_HOME".into(), path("state")),
        ("PATH".into(), format!("{}:/usr/bin:/bin", path("stub-bin"))),
        ("SHELL".into(), "/bin/sh".into()),
    ]
}

/// An `ssh` that runs its last argument, the remote command, here.
fn install_ssh_stub(root: &Path) {
    let dir = root.join("stub-bin");
    std::fs::create_dir_all(&dir).unwrap();
    let ssh = dir.join("ssh");
    std::fs::write(
        &ssh,
        "#!/bin/sh
eval \"command=\\${$#}\"
exec /bin/sh -c \"$command\"
",
    )
    .unwrap();
    std::fs::set_permissions(&ssh, std::fs::Permissions::from_mode(0o755)).unwrap();
}

/// The `local` instance's dirs as every sessiond process run with [`env`]
/// finds them.
pub fn daemon_dirs(root: &Path) -> Dirs {
    Layout {
        home: root.join("home"),
        runtime_base: root.join("run"),
    }
    .dirs("local", &daemon_version())
}

/// The embedded daemon's version, as `version` reports it.
pub fn daemon_version() -> String {
    let output = Command::new(DAEMON).arg("version").output().unwrap();
    let line: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
    line["version"].as_str().unwrap().to_string()
}

/// Until a gateway restart's `shutdown` is done: only then may the test serve
/// the next daemon, which would otherwise hold the lock it waits for.
pub async fn restart_shut_down(root: &Path) {
    let marker = root.join("stand-in.restarting");
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(15);
    while !marker.exists() {
        assert!(
            std::time::Instant::now() < deadline,
            "the restart never shut down"
        );
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
}

/// Installs a stand-in for the daemon the gateway starts: its `serve` says
/// ready and holds the lifeline, and its `status` answers while it does, so the
/// gateway never finds the test's own daemon `owned`; `stdio` and `shutdown`
/// are the real ones, reaching that daemon. After a `shutdown`, as in a
/// restart, the stand-in exits and the next `serve` says ready only once the
/// test serves a daemon again.
fn install_stand_in(root: &Path) {
    let dir = root.join("home/.bitplane/bin").join(daemon_version());
    std::fs::create_dir_all(&dir).unwrap();
    let binary = dir.join("bitplane-sessiond");
    let serving = root.join("stand-in.serving");
    let restarting = root.join("stand-in.restarting");
    let socket = daemon_dirs(root).socket();
    std::fs::write(
        &binary,
        format!(
            r#"#!/bin/sh
case " $* " in
*" serve "*)
  if [ -e '{restarting}' ]; then
    while [ ! -S '{socket}' ]; do sleep 0.05; done
    rm -f '{restarting}'
  fi
  echo $$ > '{serving}'; printf r >&4; exec 4>&-; cat <&3 >/dev/null; rm -f '{serving}'; exit 0 ;;
*" status "*) [ -e '{serving}' ] || exit 3; echo '{{"sessions":0,"busyAgents":0}}'; exit 0 ;;
*" shutdown "*)
  '{DAEMON}' "$@" || exit $?
  touch '{restarting}'
  pid=$(cat '{serving}'); rm -f '{serving}'
  pkill -P "$pid"; kill "$pid"
  exit 0 ;;
esac
exec '{DAEMON}' "$@"
"#,
            serving = serving.display(),
            restarting = restarting.display(),
            socket = socket.display(),
        ),
    )
    .unwrap();
    std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(0o755)).unwrap();
}
