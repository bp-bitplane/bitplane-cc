//! The wait before reconnecting after a failure or drop: 1 s doubling to
//! 30 s, with jitter so hosts that dropped together don't retry together.

use std::time::Duration;

use tokio::sync::Notify;

const FIRST: Duration = Duration::from_secs(1);
const MAX: Duration = Duration::from_secs(30);

#[derive(Debug, Clone)]
pub struct Backoff {
    base: Duration,
}

impl Backoff {
    pub fn new() -> Self {
        Self { base: FIRST }
    }

    pub fn next_delay(&mut self) -> Duration {
        let delay = self.base.mul_f64(fastrand::f64().mul_add(0.2, 0.8));
        self.base = (self.base * 2).min(MAX);
        delay
    }

    /// After a success, or when the user asks to retry.
    pub fn reset(&mut self) {
        self.base = FIRST;
    }

    /// Waits out the next delay, or until `retry` fires, which resets it.
    pub async fn wait(&mut self, retry: &Notify) {
        tokio::select! {
            () = tokio::time::sleep(self.next_delay()) => {}
            () = retry.notified() => self.reset(),
        }
    }
}

impl Default for Backoff {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOMINAL: [u64; 8] = [1, 2, 4, 8, 16, 30, 30, 30];

    fn within_jitter(delay: Duration, nominal_secs: u64) -> bool {
        let nominal = Duration::from_secs(nominal_secs);
        delay <= nominal && delay >= nominal.mul_f64(0.8)
    }

    #[test]
    fn waits_double_from_one_second_up_to_thirty() {
        let mut backoff = Backoff::new();
        for nominal in NOMINAL {
            let delay = backoff.next_delay();
            assert!(within_jitter(delay, nominal), "{delay:?} for {nominal}s");
        }
    }

    #[test]
    fn waits_are_jittered() {
        let delays: std::collections::HashSet<Duration> =
            (0..20).map(|_| Backoff::new().next_delay()).collect();
        assert!(delays.len() > 1, "{delays:?}");
    }

    #[test]
    fn a_reset_starts_again_from_one_second() {
        let mut backoff = Backoff::new();
        for _ in 0..4 {
            backoff.next_delay();
        }

        backoff.reset();

        let delay = backoff.next_delay();
        assert!(within_jitter(delay, 1), "{delay:?}");
    }
}
