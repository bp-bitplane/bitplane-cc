import type { ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from "#components/select";
import { cn } from "#lib/cn";

/** A host's state as its dot shows it: what its gateway reports, or `unreachable` with the gateway. */
export type HostState =
  | "idle"
  | "ready"
  | "connecting"
  | "restarting"
  | "error"
  | "unreachable"
  | "unknown";

/** Host colours, by position in the host list across gateways. */
export const HOST_COLOURS = [1, 2, 3, 4, 5, 6].map((n) => `var(--host-${n})`);

export function hostColour(index: number): string {
  return HOST_COLOURS[index % HOST_COLOURS.length] ?? "var(--faint-foreground)";
}

/** The thin colour bar that ties a plane to its host. */
export function HostMark({ colour, className }: { colour: string; className?: string }) {
  return (
    <span
      aria-hidden
      data-host-mark
      className={cn("h-3 w-0.5 shrink-0 rounded-full opacity-50", className)}
      style={{ background: colour }}
    />
  );
}

export function StatusDot({ state }: { state: HostState }) {
  return (
    <span
      role="img"
      aria-label={state}
      data-state={state}
      className={cn("size-2 shrink-0 rounded-full", DOT[state])}
    />
  );
}

/** A daemon older than its gateway's: an update is on offer. */
export function BehindMark({ version }: { version: string }) {
  return (
    <span
      role="img"
      aria-label="behind"
      title={`Update available: ${version}`}
      className="text-xs text-faint-foreground"
    >
      ↑
    </span>
  );
}

export interface FilterHost {
  id: string;
  label: string;
  /** `<host> · via <gateway>`. */
  title?: string;
  colour: string;
  state: HostState;
  planes?: number;
  behind?: string;
}

export interface FilterGateway {
  name: string;
  url: string;
  status: "connected" | "connecting" | "failed";
  hosts: FilterHost[];
}

/** The host filter under the Sidebar header; `open` shows its list, `errors` sit below it. */
export function HostFilter({
  gateways,
  selected = null,
  open,
  errors,
  onOpenChange,
  onSelect,
}: {
  gateways: FilterGateway[];
  selected?: string | null;
  open?: boolean;
  errors?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  onSelect?: (id: string | null) => void;
}) {
  const hosts = gateways.flatMap((g) => (g.status === "connected" ? g.hosts : []));
  // The filter may name a host whose gateway has since dropped.
  const chosen = gateways.flatMap((g) => g.hosts).find((h) => h.id === selected);
  const unreachable =
    gateways.filter((g) => g.status === "failed").length +
    hosts.filter((h) => h.state === "error").length;
  const overall: HostState =
    unreachable > 0
      ? "error"
      : gateways.some((g) => g.status !== "connected") || hosts.some((h) => h.state !== "ready")
        ? "connecting"
        : "ready";

  return (
    <div className="border-b px-2.5 py-2">
      <Select<string | null>
        value={selected}
        open={open}
        onOpenChange={(next) => onOpenChange?.(next)}
        onValueChange={(id) => onSelect?.(id)}
      >
        <SelectTrigger aria-label="Host filter" className="bg-card">
          {/* Base UI marks a null value as the placeholder; here it is "All hosts", a real choice. */}
          <SelectValue className="data-placeholder:text-foreground">
            {() =>
              chosen ? (
                <>
                  <Swatch colour={chosen.colour} />
                  <StatusDot state={chosen.state} />
                  <span className="min-w-0 flex-1 truncate" title={chosen.title}>
                    {chosen.label}
                  </span>
                </>
              ) : (
                <>
                  <StatusDot state={overall} />
                  <span className="min-w-0 flex-1 truncate">All hosts</span>
                  {unreachable > 0 && (
                    <span className="text-xs text-faint-foreground">{unreachable} unreachable</span>
                  )}
                </>
              )
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent aria-label="Hosts">
          <SelectItem value={null}>
            <StatusDot state={overall} />
            <SelectItemText>All hosts</SelectItemText>
          </SelectItem>
          {gateways.map((gateway) => (
            <SelectGroup key={gateway.url}>
              <SelectGroupLabel>
                {gateway.name}{" "}
                <span className="font-mono font-normal tracking-normal normal-case">
                  {gateway.url}
                </span>
              </SelectGroupLabel>
              {gateway.status !== "connected" ? (
                <SelectItem value={`gateway:${gateway.url}`} disabled>
                  <StatusDot state={gateway.status === "failed" ? "unreachable" : "connecting"} />
                  <SelectItemText>
                    {gateway.status === "failed" ? "gateway unreachable" : "connecting…"}
                  </SelectItemText>
                </SelectItem>
              ) : (
                gateway.hosts.map((host) => (
                  <SelectItem key={host.id} value={host.id} title={host.title}>
                    <Swatch colour={host.colour} />
                    <StatusDot state={host.state} />
                    <SelectItemText>{host.label}</SelectItemText>
                    {host.behind && <BehindMark version={host.behind} />}
                    <span className="text-xs text-faint-foreground">
                      {host.state === "ready" ? (host.planes ?? 0) : host.state}
                    </span>
                  </SelectItem>
                ))
              )}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {errors && <div className="flex flex-col gap-1.5 pt-2">{errors}</div>}
    </div>
  );
}

/** A failing host or unreachable gateway, under the host filter. */
export function HostErrorBox({
  title,
  phase,
  message,
  onRetry,
}: {
  title: string;
  phase: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      aria-label={`${title} failed`}
      className="rounded-md border border-destructive-border bg-destructive-bg px-2 py-1.5 text-sm text-destructive"
    >
      <div className="flex items-center gap-1.5">
        <b className="min-w-0 flex-1 truncate">{title}</b>
        <span className="font-mono text-xs">{phase}</span>
        <button type="button" onClick={onRetry} className="cursor-pointer px-1 underline">
          Retry
        </button>
      </div>
      {message && (
        <code className="mt-0.5 block font-mono text-xs break-all whitespace-pre-wrap select-text">
          {message}
        </code>
      )}
    </div>
  );
}

/** The plane and its host at the end of the tab bar: `<plane> <host> · via <gateway>`. */
export function HostCrumb({
  plane,
  host,
  colour,
}: {
  plane: string;
  host: string;
  colour: string;
}) {
  return (
    <span
      data-tauri-drag-region
      title={host}
      className="ml-auto flex shrink-0 items-center gap-1.5 pr-1 pl-3 text-sm whitespace-nowrap text-muted-foreground"
    >
      <HostMark colour={colour} />
      <b className="font-semibold text-foreground">{plane}</b>
      <span>{host}</span>
    </span>
  );
}

/** Over a session whose host connection dropped or whose daemon restarts; input is dropped meanwhile. */
export function ReconnectingOverlay({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="absolute inset-0 z-[2] flex items-center justify-center bg-background/70 font-mono text-base text-muted-foreground"
    >
      {children}
    </div>
  );
}

function Swatch({ colour }: { colour: string }) {
  return <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: colour }} />;
}

const DOT: Record<HostState, string> = {
  idle: "bg-faint-foreground",
  ready: "bg-success",
  connecting: "bg-warning",
  restarting: "bg-warning",
  error: "bg-destructive",
  unreachable: "bg-destructive",
  unknown: "bg-faint-foreground",
};
