---
title: What signing and updating the Command Center needs
date: 2026-12-24
issue: bp-bitplane/bitplane-cc#102
---

# What signing and updating the Command Center needs

Facts for the 0.1.0 packaging decision; it makes no choices. Read from docs and source: nothing was built, signed, notarized or run. **[Inferred]** marks a conclusion drawn from cited facts but not stated by a source. **[Unverified]** marks what still needs a test or a better source.

Code read at: cc `176d2db`; gateway `1259939` (cc's `src-tauri/gateway.rev`); sessiond `4782085` (what that gateway embeds, `sessiond.rev`) for the pin, `51fd2c1` (what cc's `Cargo.toml` pins) for its build docs; Tauri CLI 2.12.1 / bundler 2.10.1; updater plugin 2.14.1; `tauri-action` 1.0.1.

## 1. The app today

- The bundle holds two executables: `bitplane-cc` and one sidecar, `bpg-server` (`src-tauri/tauri.conf.json:31`). cc runs the `bpg-server` next to its own executable (`src-tauri/src/lib.rs`, `bundled_gateway`), as a detached process in its own session ([`gateway.rs:442-481`][cc-gw]).
- `bpg-server` contains the whole `bitplane-sessiond` as bytes, through `include_bytes!` ([`lib.rs:14`][gw-lib]), copied at build time from the file named by `BPG_DAEMON` ([`build.rs:13-20`][gw-build]).
- On first use the gateway writes those bytes to **`~/.bitplane/bin/<version>/bitplane-sessiond`** ([`config.rs:76-84`][gw-config]), sets mode 0755, renames it into place and runs it ([`local.rs:93-120`][gw-local], [`local.rs:445-452`][gw-unpack]). The path `~/.local/share/bitplane/bin/` still appears in an older sessiond document, but is not what the pinned code uses.
- **If that file exists it is reused without any check of its content** ([`local.rs:99-103`][gw-local]). Only the version in the path matters. All of cc, gateway and sessiond are at `0.1.0` now.
- `pnpm build` passes `--no-sign`; `pnpm dmg` does not, but nothing configures an identity (`package.json:12,24`). `--no-sign` skips Apple signing, notarization ([`app.rs:115-151`][t-app]) *and* updater signatures ([`bundle.rs:266-269`][t-bundle]).
- `bp` is not in the bundle: cc needs it on the login shell's `PATH` (`README.md`, Requirements).

## 2. macOS

### Account, certificate, cost

- Distribution outside the App Store without warnings needs the Apple Developer Program: **99 USD per membership year**, local prices vary, fee waivers only for some nonprofits, schools and governments ([Apple][enroll]). *Price and policy, read 2026-12-24.*
- Individuals enrol with a legal name and two-factor authentication; organizations also need a D-U-N-S number ([Apple][enroll]).
- The certificate is **Developer ID Application**. Only the Account Holder can create one, up to five ([Apple][devid]). A `.dmg` is signed with the same certificate; *Developer ID Installer* is only for `.pkg` ([Apple][issues]).
- A free account cannot notarize ([Tauri][t-macos]).
- Software signed while the certificate was valid keeps running after the certificate or the membership expires, but new versions need a valid one. Revocation stops installed apps from launching ([Apple][devid]).

### What notarization demands

- Every distributed executable: Developer ID signature, hardened runtime, secure timestamp, no `get-task-allow` ([Apple][notarize]). An ad-hoc signature is not accepted.
- `notarytool` accepts ZIP, UDIF disk images and signed flat packages. Apple says most submissions finish within 5 minutes and 98% within 15, and asks for at most 75 a day ([Apple][custom]).
- A ticket can be stapled to an app, disk image or package, **not to a standalone binary** ([Apple][custom]). Without a stapled ticket Gatekeeper looks it up online.

### What Tauri does

- With an identity, Tauri signs inside out: frameworks, then sidecars, then the main binary, then the `.app` ([`app.rs:99-132`][t-app]). `bpg-server` is therefore signed with no extra work. Hardened runtime is on by default ([config][t-config]), and the same entitlements file is applied to every signed target ([`sign.rs:53-71`][t-sign]).
- It notarizes and staples the **`.app`**, only when credentials are in the environment; if they are absent it logs a warning and carries on ([`app.rs:134-150`][t-app]).
- It signs the **`.dmg`** but does not notarize or staple it ([`dmg/mod.rs:193-207`][t-dmg]; open PR [tauri#15824][t-15824]). Apple's advice is to notarize the outermost container ([Apple][packaging]). The app inside is stapled. What a user sees on opening such a `.dmg` is **[Unverified]**.
- **A failed staple is not an error**: Tauri ignores `stapler`'s exit status ([`lib.rs:262-271`][t-staple]). `xcrun stapler validate` is a separate check.
- Tauri calls `codesign` without `--timestamp` ([`keychain.rs:221-241`][t-keychain]). The `codesign` man page says the default is then "system-specific" and may timestamp some but not all signatures. Tauri apps are notarized this way, so it evidently works for Developer ID **[Inferred]**.

### The embedded daemon

**Signing `bpg-server` does not sign the daemon inside it.** To `codesign` the payload is data in another executable. Tauri only signs files it copies into the bundle ([`app.rs:99-111`][t-app]).

**When it could be signed.** Its signature is part of the bytes embedded, so it must be signed before the gateway is compiled: between `scripts/build-sidecar.sh:38` (builds the daemon) and `:39` (compiles the gateway with `BPG_DAEMON`). Neither that script nor the gateway's `build-daemon.sh` has a signing step. Tauri imports `APPLE_CERTIFICATE` into a keychain only while bundling ([`sign.rs:19-27`][t-sign]), which is later, so the certificate would have to be imported separately first. Unpacking copies the bytes exactly, so a signature survives **[Inferred]**.

**Will an unsigned daemon run?**

- On Apple silicon every native executable needs some signature; an ad-hoc one is enough, and the linker adds it. Such a binary "cannot pass through Gatekeeper" ([Apple][bigsur]). Intel has no such rule.
- Gatekeeper enforces signing and notarization on **quarantined** software, however it is launched ([WWDC19 701][ww701]).
- Quarantine is **opt-in for the app that writes the file**, unless that app is sandboxed ([WWDC19 701][ww701]). The key is `LSFileQuarantineEnabled`, off by default ([Apple][lsq]). cc has no entitlements or `Info.plist` that set either, and Tauri does not add the key.
- So the unpacked daemon should carry no quarantine attribute and should run with only its linker signature **[Inferred, needs a test on a clean Mac]**. Apple also says Gatekeeper "tracks the provenance of files written by downloaded software" ([Platform Security][platsec]), without documenting the effect.
- Known malware is blocked with or without quarantine ([WWDC19 701][ww701]).

**Will notarization reject or cover it?**

- **[Unverified]** whether the notary service finds a Mach-O embedded in another Mach-O's data. Apple documents nested *containers* only ([Apple][custom]). If it does, an ad-hoc daemon could fail the submission; if it does not, the daemon gets no ticket. A submission's `notarytool log` shows which.
- Apple's closest written guidance is for custom installers: notarize the payload first, then the installer that carries it ([Apple][custom]). WWDC19 says to sign and notarize everything you distribute, "even if it doesn't get quarantined today" ([701][ww701]).
- As a standalone binary the daemon could be notarized (in a ZIP) but never stapled.

**Hardened runtime** is a property of each signature, so signing `bpg-server` with it does not give it to the daemon **[Inferred]**. Nothing in the code read suggests cc, the gateway or the daemon needs an exception entitlement; **[Unverified]** until a hardened build runs.

**Privacy prompts** (files, microphone, automation). macOS remembers a permission by the code's designated requirement. Unsigned and ad-hoc code has none that survives an update, so users are asked again after each one ([TN3127][tn3127]). A Developer ID signature fixes that, and ties identity to the bundle identifier (`io.bitplane.cc`). Which process macOS holds responsible for commands run in a session, and so whether cc needs the [Apple Events entitlement][appleevents], is **[Unverified]**.

### If the app is not signed

| Build | On a downloaded copy |
|---|---|
| Developer ID + notarized | One "downloaded from the Internet" confirmation ([Apple][safely]) |
| Ad-hoc (`signingIdentity: "-"`) | Blocked. The user tries to open it, then goes to System Settings > Privacy & Security > **Open Anyway** ([Apple][safely]). Tauri says the same ([Tauri][t-macos]) |
| `--no-sign`, as today | On Apple silicon it may be reported as *damaged*; Tauri recommends ad-hoc signing to avoid that ([Tauri][t-github]) |

- Since macOS 15, Control-click no longer bypasses the block ([Apple][sequoia]).
- `curl` does not set quarantine (Apple staff, via forum search excerpts), so an app installed by a `curl` script would not meet Gatekeeper's first-launch check **[Inferred]**.
- An app opened straight from the `.dmg` can be run from a randomized read-only path ([Apple][packaging]); cc would then start `bpg-server` from there.

## 3. Linux

### Formats

`"targets": "all"` gives `.deb`, `.rpm` and `.AppImage` on Linux ([`bundle.rs:195-200`][t-bundler]). Tauri also has guides for Flatpak, Snap and AUR, which `tauri build` does not produce ([Tauri docs][t-dist]).

| | deb | rpm | AppImage |
|---|---|---|---|
| WebKitGTK | From the system: `libwebkit2gtk-4.1-0`, `libgtk-3-0` | From the system: `libwebkit2gtk-4.1.so.0`, `libgtk-3.so.0` | Bundled |
| Size (Tauri's figures) | 2-6 MB range | 2-6 MB range | 70+ MB |
| Cross-build to ARM | Possible | Possible | No: needs an ARM machine |

Sources: [`rust.rs:1422-1434`][t-rust], [Tauri AppImage guide][t-appimage]. cc will be larger than Tauri's figures, since it carries the gateway and daemon.

### Version floors

- **WebKitGTK.** Tauri v2 needs the 4.1 API; its runtime is compiled against 2.40 or later (`tauri-runtime-wry/Cargo.toml:43`, feature `v2_40`).
- **glibc.** The build machine sets the floor. Tauri says to build on the oldest system to be supported, and names Ubuntu 22.04 and Debian 12 ([Tauri][t-appimage]). This applies to AppImage too, which does not bundle glibc.

| Distro | glibc | WebKitGTK 4.1 |
|---|---|---|
| Ubuntu 22.04 | 2.35 | 2.50.4 |
| Debian 12 | 2.36 | 2.50.6 |
| Ubuntu 24.04 | 2.39 | 2.52.6 |
| Debian 13 | 2.41 | 2.54.5 |
| Ubuntu 26.04 | 2.43 | 2.52.6 |

(From [packages.ubuntu.com](https://packages.ubuntu.com/) and [packages.debian.org](https://packages.debian.org/), 2026-12-24.) Fedora also packages [`webkit2gtk4.1`](https://packages.fedoraproject.org/pkgs/webkitgtk/webkit2gtk4.1/).

- Ubuntu 24.04+ and Debian 13 renamed `libgtk-3-0` to `libgtk-3-0t64`. The `.deb` depends on the old name; that the new package provides it is expected but **[Unverified]**.
- **The embedded daemon loses its own low floor.** sessiond's release script targets glibc 2.27 or static musl ([`docs/build.md`][sd-build]), but the gateway embeds a plain `cargo build` ([`build-daemon.sh:31`][gw-daemon]), which takes the build machine's glibc.

### AppImage specifics

- AppImages need FUSE; the AppImage docs say recent Ubuntu needs `libfuse2` installed ([AppImage][fuse]). Whether the runtime Tauri's tooling embeds today still does is **[Unverified]**.
- `bpg-server` would run from the AppImage's temporary mount and outlive cc: it exits 5 minutes after the last client, and later while an agent is busy ([`server.rs:26-30`][gw-server]). The mount should stay up while any child process lives, because children inherit the pipe that keeps it alive ([`runtime.c`][runtime]) **[Inferred]**.
- Tauri's launcher script exports `GTK_*`, `GDK_PIXBUF_MODULE_FILE`, `XDG_DATA_DIRS` and others ([gtk plugin][t-gtk]). cc and the daemon pass their own environment on to the shells they capture (`src-tauri/src/env.rs:3-6,38-48`), so these could leak into users' sessions **[Inferred, needs a test]**.

### Signing

Not required to install a downloaded package. An AppImage can hold a GPG signature, but nothing checks it automatically ([Tauri][t-linuxsign]). RPM signing uses `TAURI_SIGNING_RPM_KEY` ([Tauri][t-rpm]).

## 4. Updates

### What the updater needs

- The plugin (`tauri-plugin-updater`), its permission in `src-tauri/capabilities/`, `bundle.createUpdaterArtifacts: true`, and `plugins.updater` with `pubkey` and `endpoints` ([Tauri][t-updater]).
- **Its own key pair**, unrelated to Apple's, free, made by `tauri signer generate`. Signatures cannot be turned off. **Losing the private key means installed apps can no longer be updated** ([Tauri][t-updater]).
- HTTPS hosting for either a static JSON file or a dynamic server. The JSON holds `version` and, per platform, `url` and the *content* of the `.sig` file ([Tauri][t-updater]).
- `requireSignedVersion` (off by default) stops a tampered JSON from passing off an older signed build as new ([`config.rs:117-135`][u-config]).

### Per format

| Installed as | Update file | How it installs |
|---|---|---|
| macOS `.app` | `.app.tar.gz` | Swaps the bundle; asks for an admin password if the folder isn't writable ([`updater.rs:1496-1641`][u-mac]) |
| AppImage | the `.AppImage` | Replaces the file, no root ([`updater.rs:1231-1327`][u-linux]) |
| deb / rpm | the `.deb` / `.rpm` | `dpkg -i` / `rpm -U` as root through `pkexec`, then a password dialog, then `sudo` ([`updater.rs:1339-1425`][u-linux]) |

- The app knows its format from a marker the bundler patches in, and looks up `{os}-{arch}-{format}`, then `{os}-{arch}` ([`updater.rs:743-773`][u-urls]).
- The macOS update file is only made when the `app` target is built, so `--bundles dmg` alone gives none ([`bundle.rs:245-251`][t-bundler]).
- Updating does not itself require Apple signing: the plugin checks only its own signature. Files written by a self-update "generally never get quarantined" ([WWDC19 701][ww701]), so updates should not meet Gatekeeper again **[Inferred]**.

### GitHub Releases as the host

- `https://github.com/<owner>/<repo>/releases/latest/download/latest.json` is a working static endpoint ([Tauri][t-updater], [GitHub][gh-latest]). "Latest" **excludes drafts and prereleases** ([GitHub][gh-rest]), so a 0.1.0 marked *prerelease* is invisible to it.
- Limits: 2 GiB per file, 1000 files per release, no bandwidth limit ([GitHub][gh-releases]).
- `tauri-action` creates `latest.json` and merges each platform's entry into it ([source][a-json]). **Its download URLs point at `api.github.com`** ([`upload-version-json.ts:145`][a-json]), where unauthenticated requests are limited to 60 an hour per IP address ([GitHub][gh-rate]). Whether asset downloads count towards that is **[Unverified]**.
- The files are public because the repo is public.

### Running processes during an update

- The updater replaces files only. The old `bpg-server` and daemon keep running.
- On restart, cc compares the running on-demand gateway's version with its bundled one and replaces it if they **differ** ([`gateway_link.rs:137-152,212-223`][cc-link]). The new gateway then unpacks its daemon under a new version directory.
- **Both checks use version numbers only.** A release that changes the gateway or daemon without raising *its own* version leaves the old one in use. This also affects anyone who ran a development `0.1.0`: the released 0.1.0 would reuse their daemon file.
- Old version directories are not removed by the code read.

## 5. CI

### Runners

- Standard GitHub-hosted runners are **free and unlimited for public repos**, and cc, gateway and sessiond are public ([GitHub][gh-runners]). *Policy, read 2026-12-24.*

| Target | Runner labels |
|---|---|
| macOS arm64 | `macos-26` (= `macos-latest`), `macos-15` |
| macOS Intel | `macos-26-intel`, `macos-15-intel` |
| Linux x64 | `ubuntu-22.04`, `ubuntu-24.04`, `ubuntu-26.04` (= `ubuntu-latest`) |
| Linux arm64 | the same with `-arm` |

- **`ubuntu-latest` is now 26.04** ([runner-images][ri]), so building there would set the floor at glibc 2.43.
- `ubuntu-22.04` still exists, but GitHub supports at most two GA versions and starts retiring the oldest once a newer one is GA ([policy][ri]); 26.04 went GA in September 2026 ([#14747][ri-2604]). No retirement date for 22.04 was found. A 22.04 or Debian 12 container is the other way to keep the floor.
- macOS 15 runners retire on 2027-11-29 ([#15456][ri-15456]).

### Building cc

- Needs Node 26, pnpm 12, Rust 1.98.1, **Zig exactly 0.15.2**, and on Linux `libwebkit2gtk-4.1-dev` and related packages.
- **Zig 0.15.2 needs a macOS SDK older than 26.4** ([`docs/build.md`][sd-build]). The macOS 15 and 26 images include 26.2; `xcode-27` has only 27.x ([images][ri]). sessiond's Build workflow passed on `macos-latest` on 2026-12-23.
- **One architecture per job.** `build-sidecar.sh:9` builds for the host only, so an Intel app needs an Intel runner or script changes. A universal app also needs a universal `bpg-server`: Tauri runs `lipo` on the main binary only ([`desktop.rs:168-198`][t-desktop]).
- By default `tauri-action` runs `pnpm tauri build` ([`runner.ts:63`][a-runner]), skipping the sidecar and `build-env.sh` steps in cc's own scripts. The sidecar must be built first, and `tauriScript` can change the command.
- AppImage bundling downloads tools from GitHub during the build, one from a moving `continuous` release ([`linuxdeploy.rs:208-264`][t-linuxdeploy]).
- `.dmg` icon positions are not applied in CI ([tauri#1731](https://github.com/tauri-apps/tauri/issues/1731)).

### Secrets

| For | Variables |
|---|---|
| Signing | `APPLE_CERTIFICATE` (base64 `.p12`), `APPLE_CERTIFICATE_PASSWORD`, optionally `APPLE_SIGNING_IDENTITY` |
| Notarizing, by API key | `APPLE_API_ISSUER`, `APPLE_API_KEY`, `APPLE_API_KEY_PATH` (a file, so the workflow writes it out) |
| Notarizing, by Apple ID | `APPLE_ID`, `APPLE_PASSWORD` (app-specific), `APPLE_TEAM_ID` |
| Updates | `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` |
| Publishing | the built-in `GITHUB_TOKEN` with `contents: write` |

Sources: [`sign.rs:19-160`][t-sign], [Tauri signing][t-macos], [Tauri updater][t-updater], [Tauri GitHub guide][t-github].

- Signing the embedded daemon needs the certificate in a keychain before the sidecar build. GitHub documents the steps ([GitHub][gh-xcode]).
- Environment secrets with required reviewers are available to public repos on the free plan ([GitHub][gh-env]).

## 6. What constrains the packaging decision

1. Avoiding the *Open Anyway* detour on macOS costs 99 USD a year and an enrolment. There is no free way to notarize.
2. Signing the daemon means changing the sidecar build, not Tauri's configuration.
3. Losing the updater key strands installed apps, and an app shipped without the updater can only be updated by hand.
4. Every release that changes the gateway or daemon must raise that component's version.
5. `--no-sign` has to go for any build that should produce update signatures.
6. The Linux build machine fixes the oldest supported distro, with Ubuntu 22.04 the lowest practical one.
7. A GitHub *prerelease* does not work with the `releases/latest` update URL.
8. Each architecture needs its own runner as the scripts stand.
9. The bundle identifier is part of the app's identity to macOS, so changing it later resets permissions.

## 7. Not verified

Needs a test:

- A quarantined, notarized cc on a clean Mac: does the unpacked daemon start, signed and unsigned?
- What `notarytool log` says about the daemon embedded in `bpg-server`.
- cc, the gateway and sessions under the hardened runtime, including `osascript` run in a session.
- What macOS shows for a signed but un-notarized `.dmg`.
- AppImage: FUSE needs, leaked environment, and the gateway outliving cc.
- `.deb` installation on Ubuntu 24.04+ and Debian 13.
- The daemon's and gateway's real minimum macOS version. Tauri writes 10.13 into the app by default, but the sidecar is built separately.

Source not readable:

- Apple Developer Forums threads block automated reading, so the `curl` point rests on search excerpts. Relevant threads to read by hand: [706442](https://developer.apple.com/forums/thread/706442) (trusted execution), [812323](https://developer.apple.com/forums/thread/812323) (embedded binary and quarantine).
- Apple's Platform Security page was read through a summarizing tool, not in full.

Will change: Apple's fee and notarization rules, GitHub's free runners and image labels, distro package versions.

[enroll]: https://developer.apple.com/programs/enroll/
[devid]: https://developer.apple.com/help/account/certificates/create-developer-id-certificates
[notarize]: https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution
[custom]: https://developer.apple.com/documentation/security/customizing-the-notarization-workflow
[issues]: https://developer.apple.com/documentation/security/resolving-common-notarization-issues
[packaging]: https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution
[bigsur]: https://developer.apple.com/documentation/macos-release-notes/macos-big-sur-11_0_1-universal-apps-release-notes
[ww701]: https://developer.apple.com/videos/play/wwdc2019/701/
[lsq]: https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/LaunchServicesKeys.html
[platsec]: https://support.apple.com/guide/security/gatekeeper-and-runtime-protection-sec5599b66df/web
[tn3127]: https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements
[appleevents]: https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.automation.apple-events
[safely]: https://support.apple.com/en-us/102445
[sequoia]: https://developer.apple.com/news/?id=saqachfa
[t-macos]: https://v2.tauri.app/distribute/sign/macos/
[t-linuxsign]: https://v2.tauri.app/distribute/sign/linux/
[t-rpm]: https://v2.tauri.app/distribute/rpm/
[t-github]: https://v2.tauri.app/distribute/pipelines/github/
[t-dist]: https://v2.tauri.app/distribute/
[t-appimage]: https://v2.tauri.app/distribute/appimage/
[t-updater]: https://v2.tauri.app/plugin/updater/
[t-app]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle/macos/app.rs#L99-L151
[t-sign]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle/macos/sign.rs#L19-L160
[t-dmg]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle/macos/dmg/mod.rs#L193-L207
[t-staple]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-macos-sign/src/lib.rs#L252-L272
[t-keychain]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-macos-sign/src/keychain.rs#L207-L249
[t-config]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-utils/src/config.rs#L657-L659
[t-bundle]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-cli/src/bundle.rs#L237-L325
[t-bundler]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle.rs#L172-L260
[t-rust]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-cli/src/interface/rust.rs#L1422-L1434
[t-desktop]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-cli/src/interface/rust/desktop.rs#L168-L198
[t-linuxdeploy]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle/linux/appimage/linuxdeploy.rs#L208-L264
[t-gtk]: https://github.com/tauri-apps/tauri/blob/30da1fd6e17de6107ecc850c95dfb16b5729f2dd/crates/tauri-bundler/src/bundle/linux/appimage/linuxdeploy-plugin-gtk.sh#L227-L338
[t-15824]: https://github.com/tauri-apps/tauri/pull/15824
[u-config]: https://github.com/tauri-apps/plugins-workspace/blob/dc658b145bc5a38fd5f24db6df12818e87de638b/plugins/updater/src/config.rs#L117-L135
[u-urls]: https://github.com/tauri-apps/plugins-workspace/blob/dc658b145bc5a38fd5f24db6df12818e87de638b/plugins/updater/src/updater.rs#L743-L773
[u-linux]: https://github.com/tauri-apps/plugins-workspace/blob/dc658b145bc5a38fd5f24db6df12818e87de638b/plugins/updater/src/updater.rs#L1214-L1425
[u-mac]: https://github.com/tauri-apps/plugins-workspace/blob/dc658b145bc5a38fd5f24db6df12818e87de638b/plugins/updater/src/updater.rs#L1488-L1642
[a-json]: https://github.com/tauri-apps/tauri-action/blob/2bdb93444bec41549fade7826d20ae1631b599eb/src/upload-version-json.ts#L108-L147
[a-runner]: https://github.com/tauri-apps/tauri-action/blob/2bdb93444bec41549fade7826d20ae1631b599eb/src/runner.ts#L48-L63
[fuse]: https://docs.appimage.org/user-guide/troubleshooting/fuse.html
[runtime]: https://github.com/AppImage/type2-runtime/blob/fedfad51acc2860b2916a1eef32ba4a500ff31ef/src/runtime/runtime.c#L1726-L1850
[gh-latest]: https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases
[gh-rest]: https://docs.github.com/en/rest/releases/releases#get-the-latest-release
[gh-releases]: https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases#storage-and-bandwidth-quotas
[gh-rate]: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
[gh-runners]: https://docs.github.com/en/actions/reference/runners/github-hosted-runners
[gh-xcode]: https://docs.github.com/en/actions/how-tos/deploy/deploy-to-third-party-platforms/sign-xcode-applications
[gh-env]: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
[ri]: https://github.com/actions/runner-images/blob/1802dcc9b837519f9d0a5fe6a5876ed4fc41e5ad/README.md
[ri-2604]: https://github.com/actions/runner-images/issues/14747
[ri-15456]: https://github.com/actions/runner-images/issues/15456
[gw-lib]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/src/lib.rs#L12-L14
[gw-build]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/build.rs#L9-L44
[gw-config]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/src/config.rs#L65-L84
[gw-local]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/src/local.rs#L93-L120
[gw-unpack]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/src/local.rs#L443-L452
[gw-server]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/crates/bitplane-gateway/src/server.rs#L26-L30
[gw-daemon]: https://github.com/bp-bitplane/bitplane-gateway/blob/1259939604bf1e24795eba29437c4c07fcc151fb/scripts/build-daemon.sh#L30-L34
[sd-build]: https://github.com/bp-bitplane/bitplane-sessiond/blob/51fd2c1ed4711e25eeb31121ce36db6a8ccd1f7b/docs/build.md
[cc-gw]: https://github.com/bp-bitplane/bitplane-cc/blob/176d2db4cdb13eef40ea612dd5aac51b2adbd8a5/src-tauri/src/gateway.rs#L442-L481
[cc-link]: https://github.com/bp-bitplane/bitplane-cc/blob/176d2db4cdb13eef40ea612dd5aac51b2adbd8a5/src-tauri/src/gateway_link.rs#L131-L223
