---
status: superseded by bitplane-gateway ADR 0038 and ADR 0040
date: 2026-12-12
---

# cc hands its sessions to the daemon it ships when it updates

Amends ADR 0028.

cc ships a daemon as a sidecar (ADR 0028), but a daemon outlives cc: after cc updates, the daemon still running is the old build. Left alone, a cc update with the same protocol version keeps talking to that old build, and one with a new protocol version starts a second daemon next to the one holding the sessions. So on connect **cc hands the sessions to the daemon it ships**.

**A different build is the trigger.** `hello.daemon.version` is the crate version, which doesn't change between builds, so the daemon reports `hello.daemon.build`, a hash of its own executable, and cc compares it with the same hash of its sidecar. cc also dials the older protocol versions' sockets (sessiond ADR 0022): one that answers is a daemon an update left behind. Either one starts the handover.

**The handover is a restart, not a hot upgrade.** cc sends the old daemon `daemon.shutdown { restore: true }` and waits for it to exit. Only then does it start its sidecar: the new instance adopts another version's state only once that version's lock is free (sessiond ADR 0022), and with the same version it reads the state the old one saved. The sessions come back as Restore brings them back after any daemon restart (sessiond ADR 0027): fresh shells, agents resumed on their agent link.

**Busy sessions are asked about first.** A restart ends whatever runs in a busy session. When any is busy, cc asks "Update restarts N sessions" with **Restart now** and **Later**. Later keeps the old daemon for this run, and cc asks again on the next launch. With nothing busy the handover runs without asking. A daemon of an older protocol version is the exception: cc can't speak its protocol to count its busy sessions, nor keep using it, so cc stops it with `SIGTERM` through its pidfile, which saves the sessions for restore like a shutdown does, without asking. cc hands over at most once per run, so a daemon it can't replace never restarts in a loop.

**The first-launch import is gone.** ADR 0028 had the first cc on the daemon import its old `sessions.json` and remove its hooks from `~/.claude/settings.json`. Nobody runs the pre-daemon cc any more, so cc drops the import.

## Considered Options

- **Compare `hello.daemon.version`.** Rejected: it is `CARGO_PKG_VERSION`, the same for every build, so an update would never be seen.
- **Bake the git rev into the version** with a `build.rs`. Rejected: it depends on git being reachable in cargo's git checkout and in the sidecar build, and misses an uncommitted local build.
- **Bump the version on every release.** Rejected: manual, and a forgotten bump means a silent stale daemon.
- **Start the new daemon first and let it take over.** Rejected: it can't adopt state while the old instance holds its lock, and two daemons would run the same sessions' agents.
- **Hand over without asking.** Rejected: a restart ends an agent turn or a build mid-way, which only the user can weigh.

## Consequences

- Every cc update with a new daemon build restarts the sessions; an agent mid-turn loses that turn, and scrollback goes, as on any daemon restart.
- An agent terminal that was never prompted comes back as a fresh `claude` (sessiond ADR 0031).
- The protocol gains an optional `build` in `hello.daemon`; a daemon without it is treated as a different build.
- Spec: [M1 — bitplane-sessiond locally, with bitplane-cc moved onto it](https://github.com/bp-bitplane/bitplane-protocol/issues/8); implementation: cc#59.
