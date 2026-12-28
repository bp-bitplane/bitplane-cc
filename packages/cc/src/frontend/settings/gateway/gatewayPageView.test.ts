import { GatewayHosts } from "@bitplane/protocol/schema";
import { Schema } from "effect";
import type { GatewayStateData } from "../../../backend/state/GatewayState";
import { daemonData, listed, row } from "../../../test/daemonData";
import { GATEWAY_HELLO } from "../../../test/fakeWebSocket";
import { gatewayPageView } from "./gatewayPageView";

describe("the gateway's Settings page", () => {
  const URL = "ws://lab:7422";
  const hosts = Schema.decodeUnknownSync(GatewayHosts)({
    hosts: [
      { id: "local", run: "gateway", transport: "local", status: { state: "ready" } },
      {
        id: "box",
        run: "user",
        transport: "system",
        icon: "cloud",
        savedIcon: "rocket",
        status: { state: "ready" },
      },
      {
        id: "old",
        run: "user",
        transport: "system",
        icon: "cloud",
        savedIcon: "",
        status: { state: "ready" },
      },
    ],
  }).hosts;
  const gateway = (pendingRestart?: boolean): GatewayStateData => ({
    hosts,
    error: undefined,
    hello: GATEWAY_HELLO,
    pendingRestart,
  });
  const view = (data: GatewayStateData, names: { url: string; name: string | null }[] = []) =>
    gatewayPageView({
      url: URL,
      gateway: data,
      gatewayNames: names,
      daemons: new Map([["local", daemonData({ planes: listed([row("a"), row("b")]) })]]),
    });

  it("is named from cc's settings, else by its URL's host", () => {
    expect(view(gateway(false)).name).toBe("lab:7422");
    expect(view(gateway(false), [{ url: `${URL}/`, name: "Lab" }]).name).toBe("Lab");
  });

  it("is too old to change icons when it doesn't say whether it waits for a restart", () => {
    expect(view(gateway()).tooOld).toBe(true);
    expect(view(gateway(false)).tooOld).toBe(false);
  });

  it("shows each host's saved icon, pending until the gateway restarts", () => {
    expect(view(gateway(true)).hosts).toMatchObject([
      { id: "local", pickedIcon: null, defaultIcon: "laptop", pendingIcon: false, planes: 2 },
      { id: "box", pickedIcon: "rocket", defaultIcon: "server", pendingIcon: true, planes: 0 },
      { id: "old", pickedIcon: null, defaultIcon: "server", pendingIcon: true, planes: 0 },
    ]);
  });
});
