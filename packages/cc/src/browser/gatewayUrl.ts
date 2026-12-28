export const DEFAULT_GATEWAY_URL = "ws://127.0.0.1:7422";

export function gatewayUrl(env: { VITE_GATEWAY_URL?: string } = import.meta.env): string {
  return env.VITE_GATEWAY_URL || DEFAULT_GATEWAY_URL;
}
