//! The host's sessiond settings, read and patched through the daemon
//! connection (`settings.get` / `settings.set`).

use crate::gateway::ClientError;
use bitplane_protocol::settings::{Settings, SettingsSetParams};
use bitplane_protocol::{ErrorCode, method};
use serde::{Deserialize, Serialize};
use specta::Type;

use std::collections::BTreeMap;

use bitplane_sessiond::agent::claude;
use bitplane_sessiond::config_file;

use crate::daemon::DaemonLink;
use crate::env::EnvMap;

/// Why reading or writing the host's settings failed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "code", rename_all = "camelCase")]
pub enum SettingsError {
    /// The file changed since the revision the write was based on.
    Changed {
        message: String,
    },
    /// The write would leave the file unloadable, or the file already is;
    /// `op` is the index of the op at fault, when one is.
    Invalid {
        message: String,
        op: Option<u32>,
    },
    Other {
        message: String,
    },
}

impl SettingsError {
    pub fn other(message: String) -> Self {
        SettingsError::Other { message }
    }
}

pub async fn get(daemon: &DaemonLink) -> Result<Settings, SettingsError> {
    call(daemon, method::SETTINGS_GET, None).await
}

/// `params.ops` apply all or none.
pub async fn set(
    daemon: &DaemonLink,
    params: SettingsSetParams,
) -> Result<Settings, SettingsError> {
    let params = serde_json::to_value(params).expect("protocol types serialize");
    call(daemon, method::SETTINGS_SET, Some(params)).await
}

async fn call(
    daemon: &DaemonLink,
    method: &str,
    params: Option<serde_json::Value>,
) -> Result<Settings, SettingsError> {
    let other = |message: String| SettingsError::Other { message };
    let handle = daemon
        .handle()
        .ok_or_else(|| other("the session daemon isn't connected".into()))?;
    match handle.call(method, params).await {
        Ok(value) => serde_json::from_value(value)
            .map_err(|error| other(format!("unexpected reply to {method}: {error}"))),
        Err(ClientError::Rpc(error)) => {
            let message = error.message.clone();
            Err(match error.data {
                Some(data) if data.code == ErrorCode::SettingsChanged => {
                    SettingsError::Changed { message }
                }
                Some(data) if data.code == ErrorCode::SettingsInvalid => SettingsError::Invalid {
                    message,
                    op: data
                        .detail
                        .and_then(|detail| detail.get("op")?.as_u64())
                        .and_then(|op| u32::try_from(op).ok()),
                },
                _ => other(message),
            })
        }
        Err(ClientError::Closed) => Err(other("the session daemon isn't connected".into())),
        Err(error) => Err(other(error.to_string())),
    }
}

/// Where `claude` resolves on the Claude-terminal `PATH` that `env` and
/// `agent_env` (`None` unsets) would give over `base`, the login env.
pub fn claude_on_path(
    base: &EnvMap,
    env: &BTreeMap<String, Option<String>>,
    agent_env: &BTreeMap<String, Option<String>>,
) -> Option<String> {
    let after_env = layer(base, env);
    let path = layer(&after_env, agent_env).remove("PATH")?;
    claude::find(path.as_ref()).map(|found| found.display().to_string())
}

/// `table` over `below`; `${VAR}` reads `below`, and a malformed one drops
/// its entry, as sessiond resolves it.
fn layer(below: &EnvMap, table: &BTreeMap<String, Option<String>>) -> EnvMap {
    let mut out = below.clone();
    for (name, value) in table {
        match value {
            None => {
                out.remove(name);
            }
            Some(template) => {
                if let Ok((value, _)) =
                    config_file::expand(template, |name| below.get(name).cloned())
                {
                    out.insert(name.clone(), value);
                }
            }
        }
    }
    out
}
