import { render } from "@testing-library/react";
import { mockBackend, onLocal, seed } from "../test/fixtures";
import { TerminalStack } from "./TerminalStack";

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
});
