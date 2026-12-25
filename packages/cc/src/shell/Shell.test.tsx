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

const local = { id: "local", icon: "laptop", state: "ready" as const };
const feat = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready" as const,
  findings: [],
  tabs: [{ id: "s1", label: "vim", kind: null }],
};
const daemons = new Map([
  [
    "local",
    { planes: [feat], kinds: [{ kind: "claude", available: true, error: null }], agents: [] },
  ],
]);

it("lists a host's planes with their sessions", () => {
  render(
    <Shell gateway={{ kind: "connected", hosts: [local] }} daemons={daemons} gatewayUrl={url} />,
  );

  const region = screen.getByRole("region", { name: "local" });
  expect(region).toHaveTextContent("feat");
  fireEvent.click(screen.getByRole("button", { name: "Expand feat" }));
  expect(region).toHaveTextContent("vim");
});

it("starts a session in the selected plane from the Launcher", async () => {
  const onStart = vi.fn();
  render(
    <Shell
      gateway={{ kind: "connected", hosts: [local] }}
      daemons={daemons}
      gatewayUrl={url}
      onStart={onStart}
    />,
  );

  fireEvent.click(screen.getByText("feat"));
  fireEvent.click(screen.getByRole("button", { name: "New session" }));
  fireEvent.click(await screen.findByRole("option", { name: /Claude/ }));

  expect(onStart).toHaveBeenCalledWith(
    "local",
    feat,
    expect.objectContaining({ agent: { kind: "claude", resume: null, cwd: null } }),
  );
});

it("shows why a session didn't start", () => {
  render(<Shell gateway={{ kind: "connecting" }} gatewayUrl={url} notice="no such directory" />);

  expect(screen.getByText("no such directory")).toBeInTheDocument();
});
