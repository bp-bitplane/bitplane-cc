import { useEffect, useState } from "react";
import { cn, PortalContainer } from "../src";
import { ACCENT_SWATCHES, applyAccent, DEFAULT_ACCENT, type Theme } from "../src/accent";
import { SCREENS } from "./screens";
import type { Screen } from "./screens/screen";

export function App() {
  const [id, setId] = useState(currentId);
  const [theme, setTheme] = useState<Theme>("dark");
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [size, setSize] = useState(SIZES[0] ?? { label: "", width: 1280, height: 800 });

  useEffect(() => {
    const onHash = () => setId(currentId());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => applyAccent(accent), [accent]);

  const screen = SCREENS.find((s) => s.id === id) ?? SCREENS[0];

  return (
    <div className="flex h-screen bg-sidebar text-foreground">
      <Index active={screen?.id} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-10 shrink-0 items-center gap-4 border-b px-4 text-sm">
          <b className="truncate">{screen ? `${screen.group} · ${screen.title}` : "No screens"}</b>
          <div className="ml-auto flex items-center gap-1">
            {(["dark", "light"] as const).map((t) => (
              <Toggle key={t} pressed={theme === t} onClick={() => setTheme(t)}>
                {t}
              </Toggle>
            ))}
          </div>
          <div className="flex items-center gap-1">
            {[DEFAULT_ACCENT, ...ACCENT_SWATCHES].map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Accent ${hex}`}
                aria-pressed={accent === hex}
                onClick={() => setAccent(hex)}
                className="size-4 cursor-pointer rounded-full outline-offset-2 aria-pressed:outline-2 aria-pressed:outline-foreground"
                style={{ background: hex }}
              />
            ))}
          </div>
          <div className="flex items-center gap-1">
            {SIZES.map((s) => (
              <Toggle key={s.label} pressed={size.label === s.label} onClick={() => setSize(s)}>
                {s.label}
              </Toggle>
            ))}
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto p-6">
          {screen && <Frame key={`${screen.id}-${size.label}`} screen={screen} size={size} />}
        </main>
      </div>
    </div>
  );
}

function Index({ active }: { active?: string }) {
  const groups = new Map<string, Screen[]>();
  for (const s of SCREENS) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
  return (
    <nav className="w-60 shrink-0 overflow-auto border-r py-2 text-sm" aria-label="Screens">
      <div className="px-4 pb-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
        cc mockups · {SCREENS.length}
      </div>
      {[...groups].map(([group, screens]) => (
        <div key={group} className="mb-2">
          <div className="px-4 py-1 font-semibold">{group}</div>
          {screens.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              aria-current={s.id === active ? "page" : undefined}
              className="block truncate px-6 py-0.5 text-muted-foreground hover:text-foreground aria-[current=page]:bg-primary-soft aria-[current=page]:text-foreground"
            >
              {s.title}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** The cc window: resizable from its corner, macOS traffic lights inside the 80px inset. */
function Frame({ screen, size }: { screen: Screen; size: { width: number; height: number } }) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  return (
    // The transform makes the frame the containing block for fixed-position dialogs.
    <div
      ref={setFrame}
      className="relative transform-gpu resize overflow-hidden rounded-lg border border-input bg-background shadow-lg"
      style={{ width: size.width, height: size.height }}
    >
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-40 flex gap-2" aria-hidden>
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
      </div>
      <PortalContainer.Provider value={frame}>
        <div className="flex size-full">{frame && screen.render()}</div>
      </PortalContainer.Provider>
    </div>
  );
}

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "h-6 cursor-pointer rounded-md px-2 capitalize text-muted-foreground hover:text-foreground",
        pressed && "bg-accent text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function currentId(): string {
  return decodeURIComponent(window.location.hash.slice(1));
}

const SIZES = [
  { label: "1280×800", width: 1280, height: 800 },
  { label: "1024×700", width: 1024, height: 700 },
  { label: "1600×1000", width: 1600, height: 1000 },
];
