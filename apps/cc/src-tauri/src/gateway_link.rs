//! One gateway connection (`/ws`), shared by every host connection through
//! that gateway. It follows the gateway's host list and reconnects when it
//! drops; only cc's own local gateway is ever started.

use std::sync::{Arc, Mutex};

use bitplane_protocol::gateway::{
    GatewayHelloResult, GatewayHost, GatewayHosts, GatewayHostsSetIconParams, GatewayMode,
};
use bitplane_protocol::method;
use serde_json::Value;
use tokio::sync::{Notify, watch};
use tokio::task::JoinHandle;

use crate::backoff::Backoff;
use crate::daemon::{GatewayConfig, call, params};
use crate::gateway::{self, Handle};

#[derive(Debug, Clone, PartialEq)]
pub enum GatewayState {
    Connecting,
    /// `generation` counts connections: a host connection opened on an older
    /// one has dropped with it.
    Connected {
        generation: u64,
        hello: GatewayHelloResult,
        hosts: Vec<GatewayHost>,
        /// `None` from a gateway too old to save host settings.
        pending_restart: Option<bool>,
    },
    Failed {
        message: String,
        /// The log of a gateway cc started that never answered.
        log: Option<String>,
    },
}

pub struct GatewayLink {
    config: GatewayConfig,
    state: watch::Sender<GatewayState>,
    retry: Notify,
    handle: Mutex<Option<Handle>>,
    task: Mutex<Option<JoinHandle<()>>>,
}

impl GatewayLink {
    pub fn new(config: GatewayConfig) -> Arc<Self> {
        Arc::new(Self {
            config,
            state: watch::Sender::new(GatewayState::Connecting),
            retry: Notify::new(),
            handle: Mutex::new(None),
            task: Mutex::new(None),
        })
    }

    pub fn config(&self) -> &GatewayConfig {
        &self.config
    }

    pub fn url(&self) -> &str {
        &self.config.url
    }

    /// Connects for the rest of the app's life, or until [`GatewayLink::stop`];
    /// a second call does nothing. Needs a tokio runtime.
    pub fn start(self: &Arc<Self>) {
        let mut task = self.task.lock().unwrap();
        if task.is_none() {
            *task = Some(tokio::spawn(Arc::clone(self).supervise()));
        }
    }

    /// Closes the connection for good; every host connection through it
    /// drops.
    pub fn stop(&self) {
        if let Some(task) = self.task.lock().unwrap().take() {
            task.abort();
        }
        if let Some(handle) = self.handle.lock().unwrap().take() {
            handle.close();
        }
        self.state.send_replace(GatewayState::Failed {
            message: "removed".into(),
            log: None,
        });
    }

    /// The live gateway connection, while there is one.
    pub fn handle(&self) -> Option<Handle> {
        self.handle.lock().unwrap().clone()
    }

    pub fn state(&self) -> GatewayState {
        self.state.borrow().clone()
    }

    pub fn subscribe(&self) -> watch::Receiver<GatewayState> {
        self.state.subscribe()
    }

    /// Tries again at once instead of waiting out the backoff.
    pub fn retry(&self) {
        self.retry.notify_waiters();
    }

    /// Saves host `host`'s icon to the gateway's config file; `None` removes it.
    pub async fn set_host_icon(&self, host: &str, icon: Option<String>) -> Result<(), String> {
        let handle = self.handle().ok_or("the gateway isn't connected")?;
        let params = GatewayHostsSetIconParams {
            id: host.to_string(),
            icon,
        };
        call::<Value>(&handle, method::GATEWAY_HOSTS_SET_ICON, params)
            .await
            .map(drop)
            .map_err(|failure| failure.to_string())
    }

    /// Stops an on-demand gateway cc can start, then starts it again at once.
    pub async fn restart(&self) -> Result<(), String> {
        if self.config.start.is_none() {
            return Err("cc didn't start this gateway; restart bpg-server on its machine".into());
        }
        let handle = self.handle().ok_or("the gateway isn't connected")?;
        gateway::shut_down_gateway(&handle, &self.config.url).await?;
        self.retry();
        Ok(())
    }

    async fn supervise(self: Arc<Self>) {
        let mut generation = 0;
        let mut backoff = Backoff::new();
        let mut instance: Option<String> = None;
        let mut replaced = false;
        loop {
            let opened = gateway::open_or_start_gateway(&self.config).await;
            if let Ok((connection, false)) = &opened
                && !replaced
                && self.differs_from_bundled(&connection.hello).await
            {
                // Once: a gateway that won't go is used as it is.
                replaced = true;
                eprintln!(
                    "bitplane-cc: replacing the on-demand gateway at {} (version {})",
                    self.config.url, connection.hello.gateway.version
                );
                match gateway::shut_down_gateway(&connection.handle, &self.config.url).await {
                    Ok(()) => continue,
                    Err(error) => eprintln!("bitplane-cc: {error}"),
                }
            }
            match opened {
                Ok((mut connection, _)) => {
                    generation += 1;
                    backoff.reset();
                    let current = &connection.hello.gateway.instance;
                    if instance.as_ref().is_some_and(|last| last != current) {
                        eprintln!(
                            "bitplane-cc: the gateway at {} is a new instance ({current})",
                            self.config.url
                        );
                    }
                    instance = Some(current.clone());
                    *self.handle.lock().unwrap() = Some(connection.handle.clone());
                    self.state.send_replace(GatewayState::Connected {
                        generation,
                        hello: connection.hello,
                        hosts: connection.hosts.hosts,
                        pending_restart: connection.hosts.pending_restart,
                    });
                    while let Some(event) = connection.streams.next_event().await {
                        if event.method != method::GATEWAY_HOSTS_CHANGED {
                            continue;
                        }
                        let Some(GatewayHosts {
                            hosts,
                            pending_restart,
                        }) = params(event.params)
                        else {
                            continue;
                        };
                        self.state.send_modify(|state| {
                            if let GatewayState::Connected {
                                hosts: current,
                                pending_restart: pending,
                                ..
                            } = state
                            {
                                *current = hosts;
                                *pending = pending_restart;
                            }
                        });
                    }
                    if let Some(handle) = self.handle.lock().unwrap().take() {
                        handle.close();
                    }
                    self.state.send_replace(GatewayState::Connecting);
                }
                Err((message, log)) => {
                    self.state.send_replace(GatewayState::Failed {
                        message,
                        log: log.map(|log| log.display().to_string()),
                    });
                }
            }
            backoff.wait(&self.retry).await;
        }
    }
}

impl GatewayLink {
    /// An on-demand gateway cc can start itself, of another version than
    /// cc's bundled one (older or newer); an explicit gateway never is.
    async fn differs_from_bundled(&self, hello: &GatewayHelloResult) -> bool {
        let Some(exe) = self.config.start.as_deref() else {
            return false;
        };
        hello.gateway.mode == GatewayMode::OnDemand
            && gateway::bundled_version(exe)
                .await
                .is_some_and(|own| own != hello.gateway.version)
    }
}

impl GatewayState {
    /// The host `id` in the current host list.
    pub fn host(&self, id: &str) -> Option<&GatewayHost> {
        match self {
            GatewayState::Connected { hosts, .. } => hosts.iter().find(|host| host.id == id),
            _ => None,
        }
    }
}
