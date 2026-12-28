import { fireEvent, render, screen } from "@testing-library/react";
import MarkdownView from "./MarkdownView";

vi.mock("./DiffView", () => ({ highlightCode: async () => null }));

const DOC = [
  "# Guide",
  "",
  "See [the readme](../README.md), [my notes](my%20notes.md#top), [api](api/),",
  "[up](../../x.md) and [the site](https://example.com).",
  "",
  "Jump to [installation](#installation) or a note[^1].",
  "",
  "## Installation",
  "",
  "![diagram](./img/flow.png) ![](/assets/x.svg) ![badge](https://img.example/b.svg)",
  "",
  "[^1]: A footnote.",
  "",
].join("\n");

describe("MarkdownView", () => {
  let scrolled: Element[];
  let onOpenLink: ReturnType<typeof vi.fn<(path: string) => void>>;
  let onOpenUrl: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    onOpenLink = vi.fn();
    onOpenUrl = vi.fn();
    scrolled = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
  });

  const renderDoc = () =>
    render(
      <MarkdownView
        path="docs/guide.md"
        source={DOC}
        onOpenLink={onOpenLink}
        onOpenUrl={onOpenUrl}
      />,
    );
  const openPaths = () => onOpenLink.mock.calls.map(([path]) => path);

  it("opens a relative link, resolved against the file's folder", () => {
    renderDoc();
    expect(fireEvent.click(screen.getByRole("link", { name: "the readme" }))).toBe(false);
    expect(openPaths()).toEqual(["README.md"]);
  });

  it("percent-decodes a link and drops its fragment", () => {
    renderDoc();
    fireEvent.click(screen.getByRole("link", { name: "my notes" }));
    expect(openPaths()).toEqual(["docs/my notes.md"]);
  });

  it("does nothing for a folder link with a trailing /, or a link above the plane root", () => {
    renderDoc();
    fireEvent.click(screen.getByRole("link", { name: "api" }));
    expect(fireEvent.click(screen.getByRole("link", { name: "up" }))).toBe(false);
    expect(openPaths()).toEqual([]);
  });

  it("shows an external link's URL and opens it outside cc", () => {
    renderDoc();
    const link = screen.getByRole("link", { name: "the site" });
    expect(link).toHaveAttribute("title", "https://example.com");
    expect(fireEvent.click(link)).toBe(false);
    expect(openPaths()).toEqual([]);
    expect(onOpenUrl.mock.calls).toEqual([["https://example.com"]]);
  });

  it("opens a mail link, and no other scheme", () => {
    renderSource("[mail](mailto:a@example.com) [chat](xmpp:a@example.com)");
    fireEvent.click(screen.getByRole("link", { name: "mail" }));
    fireEvent.click(screen.getByRole("link", { name: "chat" }));
    expect(onOpenUrl.mock.calls).toEqual([["mailto:a@example.com"]]);
    expect(openPaths()).toEqual([]);
  });

  it("gives headings GitHub-style ids and scrolls to an anchor", () => {
    renderDoc();
    const heading = screen.getByRole("heading", { name: "Installation" });
    expect(heading).toHaveAttribute("id", "installation");
    expect(fireEvent.click(screen.getByRole("link", { name: "installation" }))).toBe(false);
    expect(scrolled).toEqual([heading]);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
  });

  it("scrolls between a footnote and its back-reference", () => {
    const { container } = renderDoc();
    const ref = container.querySelector<HTMLElement>("a[data-footnote-ref]");
    const backref = container.querySelector<HTMLElement>("a[data-footnote-backref]");
    if (!ref || !backref) throw new Error("no footnote");
    fireEvent.click(ref);
    fireEvent.click(backref);
    expect(scrolled.map((element) => element.id)).toEqual(["user-content-fn-1", ref.id]);
  });

  it("tries the user-content- prefix and ignores a missing anchor", () => {
    render(
      <MarkdownView
        path="x.md"
        onOpenLink={onOpenLink}
        source={"[a](#fn-1) [b](#nowhere) x[^1]\n\n[^1]: Note."}
      />,
    );
    fireEvent.click(screen.getByRole("link", { name: "a" }));
    fireEvent.click(screen.getByRole("link", { name: "b" }));
    expect(scrolled.map((element) => element.id)).toEqual(["user-content-fn-1"]);
  });

  it("shows a local image as a chip with its alt text and path, and loads a remote one", () => {
    const { container } = renderDoc();
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", "https://img.example/b.svg");
    const diagram = screen.getByRole("img", { name: "diagram" });
    expect(diagram.tagName).toBe("SPAN");
    expect(diagram).toHaveTextContent("diagram./img/flow.png");
    expect(screen.getByRole("img", { name: "/assets/x.svg" })).toHaveTextContent("/assets/x.svg");
  });

  const renderSource = (source: string) =>
    render(
      <MarkdownView path="x.md" source={source} onOpenLink={onOpenLink} onOpenUrl={onOpenUrl} />,
    );

  it("shows front matter above the document, not as part of it", () => {
    renderSource("---\nstatus: approved\n---\n# Plan");
    expect(screen.getByRole("term")).toHaveTextContent("status");
    expect(screen.getByRole("definition")).toHaveTextContent("approved");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("renders GitHub's alerts as callouts and other quotes as quotes", () => {
    const { container } = renderSource(
      "> [!WARNING]\n> Mind the *gap*.\n\n> [!TIP]\n>\n> Second.\n\n> [!OTHER]\n> Quote.",
    );
    expect(screen.getByRole("note", { name: "Warning" })).toHaveTextContent(
      /^Warning\s*Mind the gap\.$/,
    );
    expect(screen.getByRole("note", { name: "Tip" })).toHaveTextContent(/^Tip\s*Second\.$/);
    expect(container.querySelectorAll("blockquote")).toHaveLength(1);
    expect(container.querySelector("blockquote")).toHaveTextContent("[!OTHER] Quote.");
  });

  it("names a task's checkbox by its state", () => {
    renderSource("- [x] one\n- [ ] two");
    expect(screen.getByRole("checkbox", { name: "Done" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "To do" })).not.toBeChecked();
  });

  it("copies a code block's text", () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderSource("```sh\npnpm check\npnpm test\n```");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("pnpm check\npnpm test");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});
