import "@wterm/dom/css";
import { applyAccent } from "@bitplane/ui/accent";
import { RegistryProvider } from "@effect/atom-react";
import { Context, Effect, Layer, SubscriptionRef } from "effect";
import { Atom } from "effect/reactivity";
import { createRoot } from "react-dom/client";
import { type Backend, CcSettingsState, GatewayEndpoint } from "../backend";
import { App } from "./App";
import "./app.css";
import { runtime } from "./app/atoms";
import type { FrontendPlatform } from "./platform";
import { BrowserUiState } from "./state/UiState";
import { disposeAllTerminals } from "./terminal/registry";

// Renders cc's UI on a running backend into `root`; returns what takes it down again.
export function startFrontend(
  { services }: Pick<Backend, "services">,
  { root, ...platform }: FrontendPlatform & { readonly root: HTMLElement },
): () => void {
  const { accent, defaultAccent } = Effect.runSync(
    SubscriptionRef.get(Context.get(services, CcSettingsState).ref),
  );
  // Before the first render, so the page never shows the default accent first.
  applyAccent(accent, { defaultAccent });

  const reactRoot = createRoot(root);
  reactRoot.render(
    <RegistryProvider
      initialValues={[
        Atom.initialValue(
          runtime.layer,
          Layer.merge(Layer.succeedContext(services), BrowserUiState),
        ),
      ]}
    >
      <App platform={platform} gatewayUrl={Context.get(services, GatewayEndpoint).url} />
    </RegistryProvider>,
  );
  return () => {
    reactRoot.unmount();
    disposeAllTerminals();
    applyAccent(defaultAccent, { defaultAccent });
  };
}
