import { DEFAULT_GATEWAY_URL, gatewayUrl } from "./gatewayUrl";

it("defaults to the Docker gateway", () => {
  expect(gatewayUrl({})).toBe(DEFAULT_GATEWAY_URL);
  expect(gatewayUrl({ VITE_GATEWAY_URL: "ws://example:1" })).toBe("ws://example:1");
});
