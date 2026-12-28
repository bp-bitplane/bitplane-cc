import { act, screen } from "@testing-library/react";
import { Context, Effect, SubscriptionRef } from "effect";
import {
  type BackendServices,
  CcSettingsState,
  DaemonStates,
  GatewayEndpoint,
  GatewayState,
} from "../backend";
import type { DaemonState } from "../backend/state/DaemonState";
import type { GatewayStateData } from "../backend/state/GatewayState";
import { TEST_CC } from "../test/settingsDialog";
import type { LiveFlag } from "./platform";
import { startFrontend } from "./startFrontend";

afterEach(() => {
  document.documentElement.removeAttribute("style");
  document.body.replaceChildren();
});

it("renders on a backend it's given, with its accent, until it's stopped", async () => {
  const root = document.body.appendChild(document.createElement("div"));
  let stop = () => {};
  await act(async () => {
    stop = startFrontend({ services: fakeBackend() }, { root, openLinkExternally: () => {} });
  });

  expect(await screen.findByText(/disk on fire/)).toBeInTheDocument();
  expect(document.documentElement.style.length).toBeGreaterThan(0);

  act(() => stop());
  expect(root).toBeEmptyDOMElement();
  expect(document.documentElement.style.length).toBe(0);
});

it("makes room for the window's controls while they show", async () => {
  const root = document.body.appendChild(document.createElement("div"));
  const inset = flag(true);
  await act(async () => {
    startFrontend(
      { services: fakeBackend() },
      { root, openLinkExternally: () => {}, titlebarInset: inset.live },
    );
  });
  const header = () => root.querySelector("aside")?.firstElementChild?.className;
  const covered = header();

  act(() => inset.set(false));

  expect(covered).toBeDefined();
  expect(header()).not.toBe(covered);
});

function flag(value: boolean): { live: LiveFlag; set: (next: boolean) => void } {
  const listeners = new Set<() => void>();
  return {
    live: {
      get: () => value,
      subscribe: (onChange) => {
        listeners.add(onChange);
        return () => listeners.delete(onChange);
      },
    },
    set: (next) => {
      value = next;
      for (const listener of listeners) listener();
    },
  };
}

// A backend whose gateway can't be reached.
const fakeBackend = (): Context.Context<BackendServices> =>
  Context.make(GatewayEndpoint, { url: "http://gateway.test", ready: Effect.void }).pipe(
    Context.add(GatewayState, {
      ref: Effect.runSync(
        SubscriptionRef.make<GatewayStateData>({
          hosts: undefined,
          error: "disk on fire",
          hello: undefined,
        }),
      ),
      restartHost: () => Effect.void,
      setIcon: () => Effect.void,
      retryNow: Effect.void,
    }),
    Context.add(DaemonStates, {
      state: Effect.runSync(SubscriptionRef.make<ReadonlyMap<string, DaemonState>>(new Map())),
    }),
    Context.add(CcSettingsState, {
      ref: Effect.runSync(SubscriptionRef.make(TEST_CC)),
      setAccent: () => Effect.void,
      setGatewayName: () => Effect.void,
    }),
  );
