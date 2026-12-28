import {
  CcSettingsFile,
  CcSettingsFileError,
  GatewayEndpoint,
  GatewayUnavailable,
} from "@bitplane/cc/backend";
import { Effect, Layer } from "effect";
import { type Startup, shell } from "./shell";

// What the backend needs, from the Rust shell.
export const backendPlatform = ({ gatewayUrl, settingsPath }: Startup) =>
  Layer.merge(
    Layer.succeed(GatewayEndpoint, {
      url: gatewayUrl,
      ready: Effect.tryPromise({
        try: shell.ensureGateway,
        catch: (error) => new GatewayUnavailable({ message: String(error) }),
      }),
    }),
    Layer.succeed(CcSettingsFile, {
      path: settingsPath,
      format: "TOML",
      read: Effect.promise(shell.readSettings),
      edit: (edit) =>
        Effect.tryPromise({
          try: () => shell.editSettings(edit),
          catch: (error) => new CcSettingsFileError({ message: String(error) }),
        }),
    }),
  );
