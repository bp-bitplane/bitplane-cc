import { Button } from "@bitplane/ui";
import { Banner, EmptyState, MainArea as Main } from "@bitplane/ui/patterns";
import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import { CreateProgress } from "../create-plane/CreateProgress";
import { FileTabView } from "../file-tab/FileTabView";
import type { AppStatus } from "../ipc";
import { labelFor } from "../keymap";
import { daemonOf, findHost, planeName, USER_RUN_HINT } from "../store/hosts";
import {
  activeFileTab,
  activeSession,
  agentOf,
  findPlane,
  shownHostId,
  tabsOf,
} from "../store/selectors";
import { requestDaemonRestart } from "../store/settings";
import {
  dismissCreate,
  dismissNotice,
  openCreateDialog,
  openDialog,
  openLauncher,
  refresh,
  retryDaemon,
  type State,
  useStore,
} from "../store/store";
import { fileTabKey } from "../tabs/fileTabs";
import { TabBar } from "../tabs/TabBar";
import { TerminalStack } from "../terminal/TerminalStack";

/**
 * Tab bar, banners, and the active Tab (a terminal or a File tab) or a screen
 * in its place. Terminals stay mounted behind a File tab.
 */
export function MainArea() {
  const view = useStore(useShallow(mainView));
  const mac = useStore((s) => s.platform === "mac");
  const visibleId = useStore((s) =>
    view.screen === null ? (activeSession(s, s.selectedPlaneId)?.id ?? null) : null,
  );
  const fileTab = useStore((s) =>
    view.screen === null ? activeFileTab(s, s.selectedPlaneId) : undefined,
  );
  return (
    <Main
      tabBar={view.tabs ? <TabBar planeId={view.tabs} /> : undefined}
      dragStrip={mac}
      banners={<Banners />}
    >
      <TerminalStack visibleId={visibleId} />
      {fileTab && (
        <div className={SCREEN}>
          <FileTabView key={`${fileTab.planeId}/${fileTabKey(fileTab)}`} tab={fileTab} />
        </div>
      )}
      {view.screen !== null && (
        <div className={SCREEN}>
          <Screen view={view} />
        </div>
      )}
    </Main>
  );
}

/** Over the terminals, which stay mounted behind it. */
const SCREEN = "absolute inset-0 z-2 flex bg-background";

type Screen = "status" | "noPlanes" | "hint" | "gone" | "creating" | "noSessions";

/** Flat on purpose: every field is a primitive or a store-owned object, so `useShallow` can compare it. */
export interface MainView {
  /** The plane whose tab bar shows. */
  tabs: string | null;
  screen: Screen | null;
  planeId: string | null;
  status: AppStatus;
  planesDir: string | null;
  dirExists: boolean;
}

/** What the main area shows, by priority (spec §2, "Empty and transitional states"). */
export function mainView(state: State): MainView {
  const { status, planesDir, planesDirExists: dirExists } = state.planes;
  const planeId = state.selectedPlaneId;
  const view = (screen: Screen | null, tabs: string | null = null): MainView => ({
    tabs,
    screen,
    planeId,
    status,
    planesDir,
    dirExists,
  });
  if (status.kind !== "ready" && status.kind !== "loading") return view("status");
  if (planeId === null) {
    const empty = status.kind === "ready" && state.planes.planes.length === 0;
    return view(empty ? "noPlanes" : "hint");
  }
  const plane = findPlane(state, planeId);
  if (plane?.kind === "creating" || (!plane && state.creates[planeId])) return view("creating");
  if (tabsOf(state, planeId).length > 0) return view(null, planeId);
  return !plane || plane.kind === "gone" ? view("gone") : view("noSessions", planeId);
}

function Screen({ view }: { view: MainView }) {
  const platform = useStore((s) => s.platform);
  const createButton = (
    <Button variant="primary" onClick={openCreateDialog}>
      Create plane ({labelFor(platform, "createPlane")})
    </Button>
  );
  const planeId = view.planeId ?? "";
  switch (view.screen) {
    case "status":
      return <StatusScreen status={view.status} />;
    case "noPlanes":
      return view.dirExists ? (
        <EmptyState title="No planes yet" actions={createButton}>
          Nothing in {view.planesDir}. Create your first plane, or create one with bp in a terminal;
          it appears here automatically.
        </EmptyState>
      ) : (
        <EmptyState title="Planes directory not found" actions={createButton}>
          {view.planesDir} doesn't exist. Create a plane to create it, or set planes_dir in bitplane
          config.
        </EmptyState>
      );
    case "hint":
      return (
        <EmptyState title="Select a plane">
          Pick a plane in the sidebar, or press {labelFor(platform, "palette")} to switch to one.
        </EmptyState>
      );
    case "gone":
      return (
        <EmptyState title={`${planeName(planeId)} is gone`}>
          Its plane root no longer exists and it has no running sessions.
        </EmptyState>
      );
    case "creating":
      return <CreateProgress planeId={planeId} />;
    case "noSessions":
      return (
        <EmptyState
          title={`No sessions in ${planeName(planeId)}`}
          actions={
            <Button variant="primary" onClick={() => openLauncher(planeId)}>
              New session
            </Button>
          }
        >
          Press {labelFor(platform, "newTab")} to start a terminal or an agent in the plane.
        </EmptyState>
      );
    default:
      return null;
  }
}

function StatusScreen({ status }: { status: AppStatus }) {
  const retry = <Button onClick={() => void refresh()}>Retry</Button>;
  switch (status.kind) {
    case "unavailable":
      return <EmptyState title="bp isn't available">{status.reason}</EmptyState>;
    case "gitMissing":
      return (
        <EmptyState title="git is missing or too old" actions={retry}>
          <p className="m-0">{status.message}</p>
          <p className="m-0">bp needs git 2.36 or newer.</p>
        </EmptyState>
      );
    case "listFailed":
      return (
        <EmptyState tone="error" title="Couldn't list planes" actions={retry}>
          {status.message}
        </EmptyState>
      );
    default:
      return null;
  }
}

function Banners(): ReactNode[] {
  const planeId = useStore((s) => s.selectedPlaneId);
  const gone = useStore((s) => (planeId ? findPlane(s, planeId)?.kind === "gone" : false));
  const scriptFailed = useStore((s) => (planeId ? Boolean(s.scriptFailed[planeId]) : false));
  const notice = useStore((s) => s.notice);
  const host = useStore(shownHostId);
  const daemon = useStore((s) => daemonOf(s, host));
  const gateways = useStore((s) => s.gateways);
  const found = host !== null ? findHost(gateways, host) : undefined;
  const userRun = found?.host.run === "user";
  const agent = useStore((s) => {
    const session = activeSession(s, planeId);
    return session ? agentOf(s, session) : undefined;
  });
  const banners: ReactNode[] = [];
  if (daemon.kind === "restarting") {
    banners.push(
      <Banner key="daemon" tone="warning">
        Restarting the session daemon…
      </Banner>,
    );
  }
  if (daemon.kind === "failed") {
    banners.push(
      <Banner
        key="daemon"
        tone="destructive"
        actions={[{ label: "Retry", onClick: () => host !== null && void retryDaemon(host) }]}
      >
        {daemon.daemonRestart
          ? "Restart failed: "
          : daemon.gateway
            ? `Couldn't reach ${found?.gateway.own ? "the local gateway" : `the gateway ${found?.gateway.name ?? ""}`}: `
            : "Couldn't reach the session daemon: "}
        {daemon.message}
        {daemon.log && <> Log: {daemon.log}</>}
      </Banner>,
    );
  }
  if (daemon.kind === "connected") {
    for (const module of daemon.modules.filter((m) => !m.available)) {
      banners.push(
        <Banner
          key={`module:${module.module}`}
          tone="warning"
          hint={userRun ? USER_RUN_HINT : undefined}
          actions={
            userRun
              ? []
              : [
                  {
                    label: "Restart daemon",
                    onClick: () => host !== null && void requestDaemonRestart(host),
                  },
                ]
          }
        >
          <strong>{module.module}</strong> unavailable: {module.reason ?? "no reason given"}
        </Banner>,
      );
    }
  }
  if (planeId && gone) {
    banners.push(
      <Banner key="gone" tone="destructive">
        <strong>{planeName(planeId)}</strong>'s plane root no longer exists. Its sessions keep
        running; new sessions are disabled.
      </Banner>,
    );
  }
  if (planeId && scriptFailed) {
    banners.push(
      <Banner
        key="script"
        tone="warning"
        actions={[{ label: "View log", onClick: () => openDialog({ kind: "createLog", planeId }) }]}
        onDismiss={() => void dismissCreate(planeId)}
      >
        Post-create script failed.
      </Banner>,
    );
  }
  if (agent?.polled && agent.state.kind !== "exited") {
    banners.push(
      <Banner key="agentPolled" tone="destructive">
        Claude Code's hooks are blocked by its settings (<code>disableAllHooks</code> or{" "}
        <code>allowManagedHooksOnly</code>), so this agent's state is polled and may lag a few
        seconds.
      </Banner>,
    );
  }
  if (agent?.lastError) {
    const { error, message } = agent.lastError;
    banners.push(
      <Banner key="agentError" tone="destructive">
        The agent's last turn failed ({error}){message && <>: {message}</>}
      </Banner>,
    );
  }
  if (notice) {
    banners.push(
      <Banner key="notice" tone="destructive" onDismiss={dismissNotice}>
        {notice}
      </Banner>,
    );
  }
  return banners;
}
