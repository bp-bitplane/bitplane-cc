import { render, screen } from "@testing-library/react";
import { App } from "./App";

it("shows the gateway it will connect to", () => {
  render(<App gatewayUrl="ws://127.0.0.1:7422" />);

  expect(screen.getByRole("heading", { name: "bitplane Command Center" })).toBeInTheDocument();
  expect(screen.getByText("ws://127.0.0.1:7422")).toBeInTheDocument();
});
