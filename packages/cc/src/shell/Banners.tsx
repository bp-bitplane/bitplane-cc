import { Banner } from "@bitplane/ui/patterns";
import type { BannerView } from "./bannersView";

export interface BannerActions {
  onRestartHost?: (hostId: string) => void;
  /** Ends the wait before the next reconnect to the gateway. */
  onRetryGateway?: () => void;
  /** Ends the wait before the next reconnect to the host's daemon. */
  onRetryDaemon?: (hostId: string) => void;
  onViewLog?: (hostId: string, job: string) => void;
  onDismissJob?: (hostId: string, job: string) => void;
  onDismissNotice?: () => void;
}

/** The banner stack over the main area. */
export function Banners({
  banners,
  gatewayUrl,
  actions = {},
}: {
  banners: readonly BannerView[];
  gatewayUrl: string;
  actions?: BannerActions;
}) {
  return banners.map((banner) => bannerOf(banner, gatewayUrl, actions));
}

function bannerOf(banner: BannerView, gatewayUrl: string, actions: BannerActions) {
  switch (banner.kind) {
    case "gatewayUnreachable":
      return (
        <Banner
          key={banner.kind}
          tone="destructive"
          actions={
            actions.onRetryGateway ? [{ label: "Retry now", onClick: actions.onRetryGateway }] : []
          }
        >
          Couldn't reach the gateway {gatewayUrl}: {banner.message}
        </Banner>
      );
    case "daemonRestarting":
      return (
        <Banner key={banner.kind} tone="warning">
          Restarting the session daemon…
        </Banner>
      );
    case "daemonRestartFailed": {
      const { hostId } = banner;
      return (
        <Banner
          key={banner.kind}
          tone="destructive"
          actions={
            banner.restartable && actions.onRestartHost
              ? [{ label: "Retry", onClick: () => actions.onRestartHost?.(hostId) }]
              : []
          }
        >
          Restart failed: {banner.message}
        </Banner>
      );
    }
    case "daemonUnreachable": {
      const { hostId } = banner;
      return (
        <Banner
          key={banner.kind}
          tone="destructive"
          actions={
            actions.onRetryDaemon
              ? [{ label: "Retry now", onClick: () => actions.onRetryDaemon?.(hostId) }]
              : []
          }
        >
          Couldn't reach the session daemon: {banner.message}
        </Banner>
      );
    }
    case "moduleUnavailable": {
      const { hostId } = banner;
      return (
        <Banner
          key={`${banner.kind}:${banner.module}`}
          tone="warning"
          hint={banner.restartable ? undefined : USER_RUN_HINT}
          actions={
            banner.restartable && actions.onRestartHost
              ? [{ label: "Restart daemon", onClick: () => actions.onRestartHost?.(hostId) }]
              : []
          }
        >
          <strong>{banner.module}</strong> unavailable: {banner.reason}
        </Banner>
      );
    }
    case "planeRootMissing":
      return (
        <Banner key={banner.kind} tone="destructive">
          <strong>{banner.planeId}</strong>'s plane root no longer exists. Its sessions keep
          running; new sessions are disabled.
        </Banner>
      );
    case "postCreateFailed": {
      const { hostId, job } = banner;
      return (
        <Banner
          key={banner.kind}
          tone="warning"
          actions={
            actions.onViewLog
              ? [{ label: "View log", onClick: () => actions.onViewLog?.(hostId, job) }]
              : []
          }
          onDismiss={() => actions.onDismissJob?.(hostId, job)}
        >
          Post-create script failed.
        </Banner>
      );
    }
    case "hooksBlocked":
      return (
        <Banner key={banner.kind} tone="destructive">
          Claude Code's hooks are blocked by its settings (<code>disableAllHooks</code> or{" "}
          <code>allowManagedHooksOnly</code>), so this agent's state is polled and may lag a few
          seconds.
        </Banner>
      );
    case "agentTurnFailed":
      return (
        <Banner key={banner.kind} tone="destructive">
          The agent's last turn failed ({banner.error}){banner.message && <>: {banner.message}</>}
        </Banner>
      );
    case "notice":
      return (
        <Banner key={banner.kind} tone="destructive" onDismiss={actions.onDismissNotice}>
          {banner.message}
        </Banner>
      );
  }
}

const USER_RUN_HINT = "This daemon is run on the host; restart it there";
