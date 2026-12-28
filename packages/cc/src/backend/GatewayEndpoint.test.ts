import { webSocketUrl } from "./GatewayEndpoint";

it.each([
  ["http://127.0.0.1:7420", "ws://127.0.0.1:7420/ws"],
  ["https://lab.example/", "wss://lab.example/ws"],
  ["ws://127.0.0.1:7422", "ws://127.0.0.1:7422/ws"],
])("reaches the gateway at %s over a WebSocket", (url, expected) => {
  expect(webSocketUrl(url, "/ws")).toBe(expected);
});
