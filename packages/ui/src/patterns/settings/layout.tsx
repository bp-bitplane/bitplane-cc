import { ChevronRight, Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { IconButton } from "#components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "#components/collapsible";
import { cn } from "#lib/cn";
import { type HostState, StatusDot } from "../host";
import type { Tone } from "../tone";

export interface SettingsHost {
  id: string;
  label: string;
  /** `<host> · via <gateway>`. */
  title?: string;
  tone?: Extract<Tone, "pending" | "destructive">;
}

export interface SettingsGateway {
  id: string;
  name: string;
  status: "connected" | "connecting" | "failed";
  hosts: SettingsHost[];
  defaultCollapsed?: boolean;
}

export const ADD_GATEWAY_PAGE = "add-gateway";

/**
 * The Settings dialog body: the page nav (cc, each gateway with its hosts, Add gateway) beside the
 * open page. Without `addGateway` the nav offers no Add gateway.
 */
export function SettingsLayout({
  gateways,
  current,
  addGateway = true,
  onSelect,
  onClose,
  children,
  className,
}: {
  gateways: SettingsGateway[];
  current: string;
  addGateway?: boolean;
  onSelect?: (page: string) => void;
  onClose?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative flex h-[82vh] min-h-0 w-230 max-w-[92vw]", className)}>
      <nav
        aria-label="Settings pages"
        className="flex w-52 flex-none flex-col gap-0.5 border-r px-1.5 py-3"
      >
        <div className="px-3 pt-1 pb-3 font-bold">Settings</div>
        <NavItem current={current === "cc"} onClick={() => onSelect?.("cc")}>
          cc
        </NavItem>
        <div className="px-3 pt-3 pb-1 text-xs tracking-wider text-faint-foreground uppercase">
          Gateways
        </div>
        <div className="-mx-1.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto px-1.5">
          {gateways.map((gateway) => (
            <GatewayGroup
              key={gateway.id}
              gateway={gateway}
              current={current}
              onSelect={onSelect}
            />
          ))}
        </div>
        {addGateway && (
          <div className="-mx-1.5 flex flex-col border-t px-1.5 pt-1.5">
            <NavItem
              current={current === ADD_GATEWAY_PAGE}
              onClick={() => onSelect?.(ADD_GATEWAY_PAGE)}
              className={current === ADD_GATEWAY_PAGE ? undefined : "text-muted-foreground"}
            >
              <Plus className="size-3.5" aria-hidden />
              Add gateway
            </NavItem>
          </div>
        )}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col overflow-auto px-6 pt-4 select-text">
        {children}
      </div>
      <IconButton label="Close settings" onClick={onClose} className="absolute top-3 right-3">
        <X />
      </IconButton>
    </div>
  );
}

/** A gateway's nav row and its hosts; the group holding the open page stays expanded. */
function GatewayGroup({
  gateway,
  current,
  onSelect,
}: {
  gateway: SettingsGateway;
  current: string;
  onSelect?: (page: string) => void;
}) {
  const [expanded, setExpanded] = useState(!gateway.defaultCollapsed);
  const pinned = gateway.hosts.some((host) => host.id === current);
  return (
    <Collapsible open={expanded || pinned} onOpenChange={setExpanded}>
      <div className="flex items-center">
        {gateway.hosts.length > 0 ? (
          <CollapsibleTrigger
            aria-label={`Hosts of ${gateway.name}`}
            disabled={pinned}
            className="group flex size-5 flex-none cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:not-disabled:text-foreground disabled:cursor-default disabled:opacity-45"
          >
            <ChevronRight
              className="size-3.5 transition-transform group-data-panel-open:rotate-90"
              aria-hidden
            />
          </CollapsibleTrigger>
        ) : (
          <span className="size-5 flex-none" />
        )}
        <NavItem
          title={gateway.name}
          current={current === gateway.id}
          onClick={() => onSelect?.(gateway.id)}
          className="min-w-0 flex-1 pl-1.5"
        >
          <StatusDot state={GATEWAY_STATE[gateway.status]} />
          <span className="truncate">{gateway.name}</span>
        </NavItem>
      </div>
      <CollapsibleContent className="flex flex-col gap-0.5 pt-0.5 pl-5">
        {gateway.hosts.map((host) => (
          <NavItem
            key={host.id}
            title={host.title}
            current={current === host.id}
            onClick={() => onSelect?.(host.id)}
            className="pl-5"
          >
            <span className="truncate">{host.label}</span>
            {host.tone && (
              <span
                role="img"
                aria-label={
                  host.tone === "destructive" ? "settings problem" : "saved settings not in effect"
                }
                className={cn(
                  "ml-auto size-1.75 flex-none rounded-full",
                  host.tone === "destructive" ? "bg-destructive" : "bg-warning",
                )}
              />
            )}
          </NavItem>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

const GATEWAY_STATE: Record<SettingsGateway["status"], HostState> = {
  connected: "ready",
  connecting: "connecting",
  failed: "unreachable",
};

function NavItem({
  title,
  current,
  onClick,
  className,
  children,
}: {
  title?: string;
  current: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-current={current ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-left hover:bg-accent",
        current && "bg-primary-soft text-primary-text hover:bg-primary-soft",
        className,
      )}
    >
      {children}
    </button>
  );
}
