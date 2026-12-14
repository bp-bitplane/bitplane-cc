import { render, screen } from "@testing-library/react";
import { planeKey } from "../store/hosts";
import {
  connectedDaemon,
  LOCAL,
  LOCAL_ID,
  mockBackend,
  onLocal,
  ownGateway,
  seed,
  session,
  sessionsById,
} from "../test/fixtures";
import { TerminalStack } from "./TerminalStack";

vi.mock("./registry", () => ({
  terminalCore: () => new Promise(() => undefined),
  attachTerminal: vi.fn(),
  disposeTerminal: vi.fn(),
}));

describe("TerminalStack", () => {
  it("dims the terminals while the daemon restarts", () => {
    mockBackend();
    seed({ ...onLocal({ kind: "restarting" }) });
    const { container, rerender } = render(<TerminalStack visibleId={null} />);
    expect(container.firstElementChild).toHaveAttribute("data-dimmed", "true");

    seed({});
    rerender(<TerminalStack visibleId={null} />);
    expect(container.firstElementChild).not.toHaveAttribute("data-dimmed");
  });

  it("says the daemon is restarting over a session, from cc's restart or the gateway's", () => {
    mockBackend();
    const sessions = sessionsById(session(1, planeKey(LOCAL, "a")));
    seed({ ...onLocal({ kind: "restarting" }), sessions });
    const { rerender } = render(<TerminalStack visibleId={1} />);
    expect(screen.getByRole("status")).toHaveTextContent("Restarting daemon…");

    const own = ownGateway();
    own.hosts = own.hosts.map((host) => ({ ...host, status: { state: "restarting" } }));
    seed({ gateways: [own], daemons: { [LOCAL_ID]: connectedDaemon() }, sessions });
    rerender(<TerminalStack visibleId={1} />);
    expect(screen.getByRole("status")).toHaveTextContent("Restarting daemon…");

    seed({ ...onLocal({ kind: "connecting" }), sessions });
    rerender(<TerminalStack visibleId={1} />);
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting to studio…");
  });
});
