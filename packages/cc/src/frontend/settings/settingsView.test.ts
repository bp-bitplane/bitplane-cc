// @vitest-environment node
import type { HelloResult } from "@bitplane/protocol/schema";
import { EMPTY_PAGE, type HostSettingsPage } from "../../backend/state/hostSettings";
import { daemonData, session } from "../../test/daemonData";
import { GATEWAY_HELLO } from "../../test/fakeWebSocket";
import { settingsReply } from "../../test/settingsData";
import {
  CC_PAGE,
  compareVersions,
  daemonCardView,
  GATEWAY_PAGE,
  hostOfPage,
  hostPage,
  hostTone,
  settingsPage,
  USER_RUN_HINT,
} from "./settingsView";

const DOC = { terminal: { shell: "/bin/zsh" } };

describe("pages", () => {
  it("names a host's page after the host, and reads the host back", () => {
    expect(hostOfPage(hostPage("box"))).toBe("box");
    expect(hostOfPage(GATEWAY_PAGE)).toBeNull();
    expect(hostOfPage(CC_PAGE)).toBeNull();
  });

  it("opens cc's own page for a nav id that isn't a page", () => {
    expect(settingsPage("gateway")).toBe(GATEWAY_PAGE);
    expect(settingsPage("host:box")).toBe("host:box");
    expect(settingsPage("add-gateway")).toBe(CC_PAGE);
  });
});

describe("a host's tone in the nav", () => {
  it("is destructive when hello says the file doesn't load or the capture failed", () => {
    expect(hostTone(hello({ error: "bad TOML" }), undefined)).toBe("destructive");
    expect(hostTone(hello({ captureError: "timed out" }), undefined)).toBe("destructive");
  });

  it("is destructive when the page read a file that loads nothing", () => {
    const invalid = { invalid: { line: 1, col: 1, message: "bad" } };
    expect(
      hostTone(hello(), page(settingsReply(null, { file: { status: invalid, document: null } }))),
    ).toBe("destructive");
    expect(
      hostTone(
        hello(),
        page(settingsReply(DOC, { loaded: { revision: "r0", status: invalid, warnings: [] } })),
      ),
    ).toBe("destructive");
  });

  it("is destructive when the page shows a failed capture", () => {
    const reply = settingsReply(DOC);
    const effective = {
      ...reply.effective,
      capture: { ...reply.effective.capture, status: { failed: "timed out" } },
    };
    expect(hostTone(hello(), page({ ...reply, effective }))).toBe("destructive");
  });

  it("is pending for saved changes not in effect, and quiet otherwise", () => {
    expect(hostTone(hello(), page(settingsReply(DOC, { pendingRestart: true })))).toBe("pending");
    expect(hostTone(hello(), page(settingsReply(DOC)))).toBeUndefined();
    expect(hostTone(undefined, undefined)).toBeUndefined();
  });
});

describe("the daemon card", () => {
  it("sums up a connected daemon by its version and where it runs", () => {
    expect(card({ local: true }).summary).toBe("v1.0.0 · local");
    expect(card({ local: false }).summary).toBe("v1.0.0 · remote");
    expect(card({ run: "user" }).summary).toBe("v1.0.0 · run on the host");
  });

  it("sums up a daemon that isn't connected by its state", () => {
    expect(card({ state: "restarting" }).summary).toBe("Restarting…");
    expect(card({ state: "connecting" }).summary).toBe("Connecting…");
    expect(card({ state: "unreachable" }).summary).toBe("Not reachable");
    expect(card({ state: "idle" }).summary).toBe("Not running");
  });

  it("shows the error and disables restart only while it isn't connected", () => {
    expect(card({ state: "error", error: "ssh: timed out" })).toMatchObject({
      status: "failed",
      error: "ssh: timed out",
      restartDisabled: true,
    });
    expect(card({ error: "stale" })).toMatchObject({ error: undefined, restartDisabled: false });
  });

  it("offers the gateway's newer daemon to a gateway-run host only", () => {
    const newer = { ...GATEWAY_HELLO, daemonVersion: "1.10.0" };
    expect(card({ gatewayHello: newer }).update).toBe("1.10.0");
    expect(card({ gatewayHello: newer, run: "user" }).update).toBeUndefined();
    expect(
      card({ gatewayHello: { ...GATEWAY_HELLO, daemonVersion: "1.0.0" } }).update,
    ).toBeUndefined();
  });

  it("tells a user-run host's daemon is restarted on the host", () => {
    expect(card({ run: "user" }).userRun).toBe(USER_RUN_HINT);
    expect(card({}).userRun).toBeUndefined();
  });

  it("counts the running sessions", () => {
    const exited = { ...session("s3", 3, null), status: { state: "exited", code: 0 } } as const;
    const data = daemonData({ sessions: [session("s1", 1, null), session("s2", 2, null), exited] });
    expect(card({ data }).facts[0]).toEqual({ label: "Sessions", value: "2 running" });
  });

  it("says whether the saved settings are in effect, and where the file is", () => {
    expect(card({ page: page(settingsReply(DOC)) }).facts.slice(1)).toEqual([
      { label: "Settings", value: "in effect" },
      { label: "File", value: "/home/me/.config/bitplane/settings.toml", mono: true },
    ]);
    expect(card({ page: page(settingsReply(DOC, { pendingRestart: true })) })).toMatchObject({
      facts: [
        expect.anything(),
        { label: "Settings", value: "saved changes not in effect", tone: "pending" },
        expect.anything(),
      ],
      restartAttention: true,
    });
    expect(card({}).facts).toHaveLength(1);
  });

  it("puts a file that doesn't load, then a failed capture, before a pending restart", () => {
    const reply = settingsReply(DOC, {
      loaded: { revision: "r0", status: { unreadable: { message: "denied" } }, warnings: [] },
      pendingRestart: true,
    });
    const effective = {
      ...reply.effective,
      capture: { ...reply.effective.capture, status: { failed: "timed out" } },
    };
    expect(card({ page: page({ ...reply, effective }) }).facts[1]).toEqual({
      label: "Settings",
      value: "file doesn't load — running with none",
      tone: "destructive",
    });
    const pending = settingsReply(DOC, { pendingRestart: true });
    expect(card({ page: page({ ...pending, effective }) }).facts[1]).toEqual({
      label: "Settings",
      value: "login-shell capture failed",
      tone: "warning",
    });
  });
});

it("orders versions numerically, ignoring pre-release and build parts", () => {
  expect(compareVersions("0.9.0", "0.10.0")).toBeLessThan(0);
  expect(compareVersions("1.2", "1.2.0")).toBe(0);
  expect(compareVersions("1.2.1-rc.1", "1.2.0")).toBeGreaterThan(0);
  expect(compareVersions("1.2.0+abc", "1.2.0")).toBe(0);
});

function hello(settings: Partial<HelloResult["settings"]> = {}): HelloResult {
  return {
    protocolVersion: 1,
    daemon: { name: "bitplane-sessiond", version: "1.0.0", instance: "d-1", build: null },
    capabilities: [],
    settings: { error: null, captureError: null, warnings: 0, ...settings },
  };
}

function page(settings: HostSettingsPage["settings"]): HostSettingsPage {
  return { ...EMPTY_PAGE, settings };
}

function card(extra: Partial<Parameters<typeof daemonCardView>[0]>) {
  return daemonCardView({
    state: "ready",
    run: "gateway",
    local: true,
    data: daemonData(),
    gatewayHello: GATEWAY_HELLO,
    page: undefined,
    ...extra,
  });
}
