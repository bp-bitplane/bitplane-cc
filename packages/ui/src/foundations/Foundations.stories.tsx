import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { ACCENT_SWATCHES, accentVars, DEFAULT_ACCENT, type Theme } from "../accent";

const meta: Meta = {
  title: "Foundations",
  parameters: { layout: "fullscreen" },
};
export default meta;

const SURFACES = ["background", "sidebar", "card", "accent", "border", "input"];
const TEXT = ["foreground", "muted-foreground", "faint-foreground"];
const PRIMARY = ["primary", "primary-hover", "primary-soft", "primary-foreground", "primary-text"];
const STATUS = ["destructive", "warning", "success", "info"];
const MISC = ["overlay", "shadow", "brand-claude", "ring"];
const HOSTS = ["host-1", "host-2", "host-3", "host-4", "host-5", "host-6"];

export const Colors: StoryObj = {
  render: () => (
    <BothThemes>
      {() => (
        <div className="flex flex-col gap-4">
          <Group title="Surfaces and lines" names={SURFACES} />
          <Group title="Text" names={TEXT} />
          <Group title="Primary (follows the accent setting)" names={PRIMARY} />
          <Group title="Other" names={MISC} />
          <Group title="Hosts" names={HOSTS} />
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-muted-foreground">Status</h3>
            {STATUS.map((status) => (
              <div
                key={status}
                className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                style={{
                  background: `var(--${status}-bg)`,
                  borderColor: `var(--${status}-border)`,
                  color: `var(--${status})`,
                }}
              >
                <b className="capitalize">{status}</b> text on {status}-bg with {status}-border
              </div>
            ))}
          </section>
        </div>
      )}
    </BothThemes>
  ),
};

export const Typography: StoryObj = {
  render: () => (
    <BothThemes>
      {() => (
        <div className="flex flex-col gap-3">
          {(
            [
              ["text-2xl", "24px · document titles"],
              ["text-xl", "18px · document headings"],
              ["text-lg", "15px · titles and prose"],
              ["text-base", "13px · body"],
              ["text-sm", "12px · controls and lists"],
              ["text-xs", "11px · meta and badges"],
            ] as const
          ).map(([cls, label]) => (
            <div key={cls} className="flex items-baseline gap-4">
              <code className="w-20 font-mono text-xs text-muted-foreground">{cls}</code>
              <span className={cls}>Plane bitplane-cc · {label}</span>
            </div>
          ))}
          <div className="flex items-baseline gap-4">
            <code className="w-20 font-mono text-xs text-muted-foreground">font-mono</code>
            <span className="font-mono text-sm">alfonz/bitplane-cc-refactor ↑2 ↓0</span>
          </div>
        </div>
      )}
    </BothThemes>
  ),
};

export const RadiusSpacingHeights: StoryObj = {
  name: "Radius, spacing, heights",
  render: () => (
    <BothThemes>
      {() => (
        <div className="flex flex-col gap-5 text-sm">
          <Row label="Radius">
            {(["rounded-sm", "rounded-md", "rounded-lg", "rounded-full"] as const).map((cls) => (
              <Labelled key={cls} label={cls}>
                <div className={`size-10 border border-input bg-card ${cls}`} />
              </Labelled>
            ))}
          </Row>
          <Row label="Spacing">
            {(
              [
                ["0.5", "w-0.5"],
                ["1", "w-1"],
                ["1.5", "w-1.5"],
                ["2", "w-2"],
                ["3", "w-3"],
                ["4", "w-4"],
              ] as const
            ).map(([step, cls]) => (
              <Labelled key={step} label={`${step} · ${Number(step) * 4}px`}>
                <div className={`h-4 bg-primary ${cls}`} />
              </Labelled>
            ))}
          </Row>
          <Row label="Control heights">
            <Labelled label="h-6 · 24px">
              <div className="flex h-6 items-center rounded-md border border-input px-2">Small</div>
            </Labelled>
            <Labelled label="h-7 · 28px">
              <div className="flex h-7 items-center rounded-md border border-input px-2.5">
                Default
              </div>
            </Labelled>
          </Row>
        </div>
      )}
    </BothThemes>
  ),
};

export const TerminalPalette: StoryObj = {
  render: () => (
    <BothThemes>
      {() => (
        <div className="rounded-md border bg-terminal-background p-3 font-mono text-sm text-terminal-foreground">
          <div className="mb-2">
            ~/planes/bitplane-cc ${" "}
            <span style={{ background: "var(--terminal-selection)" }}>git</span>
            <span style={{ background: "var(--terminal-cursor)" }}>&nbsp;</span>
          </div>
          {[0, 8].map((offset) => (
            <div key={offset} className="flex gap-1">
              {Array.from({ length: 8 }, (_, i) => i + offset).map((n) => (
                <span
                  key={n}
                  className="w-12 text-center"
                  style={{ color: `var(--terminal-ansi-${n})` }}
                >
                  ■ {n}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </BothThemes>
  ),
};

export const AccentSwatches: StoryObj = {
  render: () => (
    <BothThemes>
      {(theme) => (
        <div className="flex flex-col gap-2">
          {[DEFAULT_ACCENT, ...ACCENT_SWATCHES].map((hex) => {
            const vars = accentVars(hex);
            const token = (name: string) => vars[`--custom-${name}-${theme}`];
            return (
              <div key={hex} className="flex items-center gap-3 text-sm">
                <code className="w-16 font-mono text-xs text-muted-foreground">{hex}</code>
                <span
                  className="rounded-md px-3 py-1 font-semibold"
                  style={{ background: token("primary"), color: token("primary-foreground") }}
                >
                  Create plane
                </span>
                <span style={{ color: token("primary-text") }}>Selected plane</span>
                <span
                  className="rounded-md px-2 py-0.5"
                  style={{ background: token("primary-soft") }}
                >
                  soft
                </span>
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            Derived values; the default accent uses the hand-tuned tokens in Colors.
          </p>
        </div>
      )}
    </BothThemes>
  ),
};

function BothThemes({ children }: { children: (theme: Theme) => ReactNode }) {
  return (
    <div className="grid min-h-screen grid-cols-2">
      {(["dark", "light"] as const).map((theme) => (
        <div key={theme} data-theme={theme} className="bg-background p-6 text-foreground">
          <h2 className="mb-4 text-lg font-semibold capitalize">{theme}</h2>
          {children(theme)}
        </div>
      ))}
    </div>
  );
}

function Group({ title, names }: { title: string; names: string[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-muted-foreground">{title}</h3>
      <div className="grid grid-cols-3 gap-2">
        {names.map((name) => (
          <Swatch key={name} name={name} />
        ))}
      </div>
    </section>
  );
}

function Swatch({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  useLayoutEffect(() => {
    if (ref.current) setValue(getComputedStyle(ref.current).getPropertyValue(`--${name}`).trim());
  });
  return (
    <div ref={ref} className="flex items-center gap-2">
      <div className="size-8 shrink-0 rounded-md border" style={{ background: `var(--${name})` }} />
      <div className="min-w-0">
        <div className="truncate text-sm">{name}</div>
        <div className="truncate font-mono text-xs text-muted-foreground">{value}</div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-muted-foreground">{label}</h3>
      <div className="flex items-end gap-4">{children}</div>
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      {children}
      <span className="font-mono text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
