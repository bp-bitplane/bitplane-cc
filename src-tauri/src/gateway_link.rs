//! One gateway connection (`/ws`), shared by every host connection through
//! that gateway. It follows the gateway's host list and reconnects when it
//! drops; only cc's own local gateway is ever started.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use bitplane_protocol::gateway::{GatewayHelloResult, GatewayHost, GatewayHosts};
use bitplane_protocol::method;
use tokio::sync::{Notify, watch};
use tokio::task::JoinHandle;

use crate::daemon::{GatewayConfig, params};
use crate::gateway::{self, Handle};

const RETRY_MIN: Duration = Duration::from_millis(250);
const RETRY_MAX: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, PartialEq)]
pub enum GatewayState {
    Connecting,
    /// `generation` counts connections: a host connection opened on an older
    /// one has dropped with it.
    Connected {
        generation: u64,
        hello: GatewayHelloResult,
        hosts: Vec<GatewayHost>,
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

    pub fn state(&self) -> GatewayState {
        self.state.borrow().clone()
    }

    pub fn subscribe(&self) -> watch::Receiver<GatewayState> {
        self.state.subscribe()
    }

    /// Tries again at once instead of waiting out the backoff.
    pub fn retry(&self) {
        self.retry.notify_one();
    }

    async fn supervise(self: Arc<Self>) {
        let mut generation = 0;
        let mut delay = RETRY_MIN;
        loop {
            match gateway::open_or_start_gateway(&self.config).await {
                Ok(mut connection) => {
                    generation += 1;
                    delay = RETRY_MIN;
                    *self.handle.lock().unwrap() = Some(connection.handle.clone());
                    self.state.send_replace(GatewayState::Connected {
                        generation,
                        hello: connection.hello,
                        hosts: connection.hosts.hosts,
                    });
                    while let Some(event) = connection.streams.next_event().await {
                        if event.method != method::GATEWAY_HOSTS_CHANGED {
                            continue;
                        }
                        let Some(GatewayHosts { hosts }) = params(event.params) else {
                            continue;
                        };
                        self.state.send_modify(|state| {
                            if let GatewayState::Connected { hosts: current, .. } = state {
                                *current = hosts;
                            }
                        });
                    }
                    self.handle.lock().unwrap().take();
                    self.state.send_replace(GatewayState::Connecting);
                }
                Err((message, log)) => {
                    self.state.send_replace(GatewayState::Failed {
                        message,
                        log: log.map(|log| log.display().to_string()),
                    });
                    tokio::select! {
                        () = tokio::time::sleep(delay) => {}
                        () = self.retry.notified() => {}
                    }
                    delay = (delay * 2).min(RETRY_MAX);
                }
            }
        }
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
