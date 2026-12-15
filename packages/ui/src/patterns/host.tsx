import {
  Bot,
  Boxes,
  Bug,
  BuildingComplex,
  CircleAlert,
  Cloud,
  Container,
  Cpu,
  Database,
  FolderNetwork,
  Ghost,
  House,
  Laptop,
  Layers,
  ListFilter,
  type LucideIcon,
  Monitor,
  PiggyBank,
  Server,
  Terminal,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectItemText,
  SelectTrigger,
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

/** The icons a host's `icon` setting can name, besides `letter-a` … `letter-z`. */
export const HOST_ICONS: Record<string, LucideIcon> = {
  laptop: Laptop,
  monitor: Monitor,
  server: Server,
  boxes: Boxes,
  container: Container,
  cloud: Cloud,
  cpu: Cpu,
  database: Database,
  house: House,
  terminal: Terminal,
  bug: Bug,
  "building-complex": BuildingComplex,
  bot: Bot,
  "folder-network": FolderNetwork,
  "piggy-bank": PiggyBank,
  ghost: Ghost,
  layers: Layers,
};

/** An unknown name, from a newer config, falls back to a server. */
export function hostIconFor(name: string): LucideIcon {
  return HOST_ICONS[name] ?? Server;
}

/** A host's icon on a tint of its colour; it stands for the host wherever one is named. */
export function HostChip({
  icon,
  colour,
  title,
  className,
}: {
  icon: string;
  colour: string;
  title?: string;
  className?: string;
}) {
  const letter = /^letter-([a-z])$/.exec(icon)?.[1];
  const Icon = hostIconFor(icon);
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={cn("grid h-4 w-5 shrink-0 place-items-center rounded-sm border", className)}
      style={{
        color: colour,
        background: `color-mix(in oklab, ${colour} 14%, transparent)`,
        borderColor: `color-mix(in oklab, ${colour} 45%, transparent)`,
      }}
    >
      {letter ? (
        <span className="font-mono text-[11px] leading-none font-bold uppercase">{letter}</span>
      ) : (
        <Icon className="size-3" strokeWidth={2} />
      )}
    </span>
  );
}

export interface HostError {
  phase: string;
  message: string;
}

/**
 * A failing host or unreachable gateway: a red mark with the error in its tooltip. With `onRetry`
 * a click retries; it may sit inside another button, so it is a span.
 */
export function HostAlert({
  host,
  error,
  onRetry,
  className,
}: {
  host: string;
  error: HostError;
  onRetry?: () => void;
  className?: string;
}) {
  const tip = `${host} unreachable\n${error.phase}: ${error.message}${onRetry ? "\nClick to retry" : ""}`;
  const mark = <CircleAlert className="size-3.5" strokeWidth={2.25} />;
  const classes = cn(
    "grid size-4 shrink-0 place-items-center rounded-sm text-destructive",
    onRetry && "cursor-pointer hover:bg-destructive-bg",
    className,
  );
  if (!onRetry) {
    return (
      <span role="img" aria-label={`${host} unreachable`} title={tip} className={classes}>
        {mark}
      </span>
    );
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: it sits inside the host header's button
    <span
      role="button"
      tabIndex={-1}
      aria-label={`Retry ${host}`}
      title={tip}
      onClick={(e) => {
        e.stopPropagation();
        onRetry();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.stopPropagation();
        onRetry();
      }}
      className={classes}
    >
      {mark}
    </span>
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
  icon: string;
  state: HostState;
  planes?: number;
  behind?: string;
  /** Set while the host, or its gateway, fails. */
  error?: HostError;
}

export interface FilterGateway {
  name: string;
  url: string;
  status: "connected" | "connecting" | "failed";
  hosts: FilterHost[];
}

/**
 * The host filter at the end of the Sidebar's tab row: the chosen host's chip (a click clears it)
 * and a button listing every host. `alert` marks the button's corner while a failing host has no
 * header of its own on screen.
 */
export function HostFilter({
  gateways,
  selected = null,
  open,
  alert,
  onOpenChange,
  onSelect,
}: {
  gateways: FilterGateway[];
  selected?: string | null;
  open?: boolean;
  alert?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  onSelect?: (id: string | null) => void;
}) {
  // The filter may name a host whose gateway has since dropped.
  const chosen = gateways.flatMap((g) => g.hosts).find((h) => h.id === selected);
  return (
    <span className="flex items-center gap-1">
      {chosen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Show all hosts, not only ${chosen.label}`}
          onClick={() => onSelect?.(null)}
          className="cursor-pointer"
        >
          <HostChip icon={chosen.icon} colour={chosen.colour} title={chosen.title} />
        </button>
      )}
      <Select<string | null>
        value={selected}
        open={open}
        onOpenChange={(next) => onOpenChange?.(next)}
        onValueChange={(id) => onSelect?.(id)}
      >
        <span className="relative">
          <SelectTrigger
            aria-label="Filter by host"
            title="Filter by host"
            data-filtered={chosen ? "" : undefined}
            tabIndex={-1}
            className="size-6 justify-center border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground data-filtered:text-foreground [&>span:last-child]:hidden"
          >
            <ListFilter className="size-3.5" />
          </SelectTrigger>
          {alert && <span className="absolute -top-1 -right-1 rounded-sm bg-panel">{alert}</span>}
        </span>
        <SelectContent aria-label="Hosts" className="min-w-56">
          <SelectItem value={null}>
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
              {gateway.hosts.length === 0 && gateway.status !== "connected" ? (
                <SelectItem value={`gateway:${gateway.url}`} disabled>
                  <StatusDot state={gateway.status === "failed" ? "unreachable" : "connecting"} />
                  <SelectItemText>
                    {gateway.status === "failed" ? "gateway unreachable" : "connecting…"}
                  </SelectItemText>
                </SelectItem>
              ) : (
                gateway.hosts.map((host) => (
                  <SelectItem key={host.id} value={host.id} title={host.title}>
                    <HostChip icon={host.icon} colour={host.colour} />
                    <SelectItemText>{host.label}</SelectItemText>
                    {host.error ? (
                      <HostAlert host={host.label} error={host.error} />
                    ) : (
                      <StatusDot state={host.state} />
                    )}
                    {host.behind && <BehindMark version={host.behind} />}
                    <span className="ml-auto pl-3 text-xs text-faint-foreground">
                      {host.error
                        ? "unreachable"
                        : host.state === "ready"
                          ? (host.planes ?? 0)
                          : host.state}
                    </span>
                  </SelectItem>
                ))
              )}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </span>
  );
}

/** The selected plane's host at the end of the tab bar: its chip, `<plane> · <host> · via <gateway>` on hover. */
export function HostCrumb({
  plane,
  host,
  icon,
  colour,
}: {
  plane: string;
  host: string;
  icon: string;
  colour: string;
}) {
  return (
    <span data-tauri-drag-region className="ml-auto flex shrink-0 items-center pr-1.5 pl-3">
      <HostChip icon={icon} colour={colour} title={`${plane} · ${host}`} />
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

const DOT: Record<HostState, string> = {
  idle: "bg-faint-foreground",
  ready: "bg-success",
  connecting: "bg-warning",
  restarting: "bg-warning",
  error: "bg-destructive",
  unreachable: "bg-destructive",
  unknown: "bg-faint-foreground",
};
