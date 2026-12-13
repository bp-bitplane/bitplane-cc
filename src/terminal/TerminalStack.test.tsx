import { render } from "@testing-library/react";
import { mockBackend, seed } from "../test/fixtures";
import { TerminalStack } from "./TerminalStack";

describe("TerminalStack", () => {
  it("dims the terminals while the daemon restarts", () => {
    mockBackend();
    seed({ daemon: { kind: "restarting" } });
    const { container, rerender } = render(<TerminalStack visibleId={null} />);
    expect(container.firstElementChild).toHaveAttribute("data-dimmed", "true");

    seed({});
    rerender(<TerminalStack visibleId={null} />);
    expect(container.firstElementChild).not.toHaveAttribute("data-dimmed");
  });
});
