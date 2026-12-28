import { openClickedLink } from "./links";

it("opens a terminal's link on a Cmd-click, only over http(s)", () => {
  const openUrl = vi.fn();
  const click = (href: string, metaKey: boolean) => {
    const link = document.createElement("a");
    link.className = "term-link";
    link.href = href;
    const event = { target: link, metaKey, detail: 1, preventDefault: () => {} };
    openClickedLink(event as unknown as React.MouseEvent, null, "mac", openUrl);
  };

  click("https://example.com/a", false);
  click("mailto:a@example.com", true);
  expect(openUrl).not.toHaveBeenCalled();

  click("https://example.com/a", true);
  expect(openUrl.mock.calls).toEqual([["https://example.com/a"]]);
});
