import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToolBar } from "./ToolBar";
import { pickTool } from "./tools";

it("lists the tools with their shortcuts, the open one pressed", () => {
  render(<ToolBar active="files" platform="mac" onSelect={() => {}} />);

  expect(screen.getByRole("button", { name: "Source control" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.getByRole("button", { name: "Files" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Files" })).toHaveAttribute("title", "Files (⌘⇧E)");
  expect(screen.queryByRole("button", { name: "Open in VS Code" })).toBeNull();
});

it("picks a tool", async () => {
  const onSelect = vi.fn();
  render(<ToolBar active={undefined} platform="mac" onSelect={onSelect} />);

  await userEvent.click(screen.getByRole("button", { name: "Source control" }));
  expect(onSelect).toHaveBeenCalledWith("sourceControl");
});

it("opens the panel on a picked tool, and closes it when the tool is already open", () => {
  expect(pickTool({ open: false, tool: "files" }, "files")).toEqual({ open: true, tool: "files" });
  expect(pickTool({ open: true, tool: "files" }, "sourceControl")).toEqual({
    open: true,
    tool: "sourceControl",
  });
  expect(pickTool({ open: true, tool: "files" }, "files")).toEqual({ open: false, tool: "files" });
});
