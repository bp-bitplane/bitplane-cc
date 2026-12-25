import { fireEvent, render, screen } from "@testing-library/react";
import { Shell } from "./Shell";

const url = "ws://127.0.0.1:7422";

it("shows the gateway it is connecting to", () => {
  render(<Shell gateway={{ kind: "connecting" }} gatewayUrl={url} />);

  expect(screen.getByRole("status")).toHaveTextContent("Connecting to the gateway");
  expect(screen.getByText(url)).toBeInTheDocument();
});

it("shows why the gateway can't be reached", () => {
  render(<Shell gateway={{ kind: "failed", message: "ConnectionLost" }} gatewayUrl={url} />);

  expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the gateway");
  expect(screen.getByText("ConnectionLost")).toBeInTheDocument();
});

it("lists the gateway's hosts in the Sidebar", () => {
  render(
    <Shell
      gateway={{
        kind: "connected",
        hosts: [
          { id: "local", icon: "laptop", state: "ready" },
          {
            id: "lab",
            icon: "server",
            state: "error",
            error: { phase: "ssh", message: "timed out" },
          },
        ],
      }}
      gatewayUrl={url}
    />,
  );

  const planes = screen.getByRole("navigation", { name: "Planes" });
  expect(planes).toHaveTextContent("local");
  expect(screen.getByRole("region", { name: "lab" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "lab unreachable" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "bitplane Command Center" })).toBeInTheDocument();
  expect(screen.getByText(/2 hosts/)).toBeInTheDocument();
});

it("collapses a host section on click", () => {
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [{ id: "local", icon: "laptop", state: "ready" }] }}
      gatewayUrl={url}
    />,
  );

  const header = screen.getByRole("button", { expanded: true });
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-expanded", "false");
});
