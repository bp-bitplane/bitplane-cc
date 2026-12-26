import type { Agent } from "@bitplane/protocol/schema";
import type { DaemonView, PlaneView } from "../shell/daemonView";
import { hostsView } from "../shell/sidebarView";
import { daemonData, host } from "../test/daemonData";
import { type PaletteGroup, paletteView } from "./paletteView";

it("lists the planes with their badges, the sessions to resume, then the commands", () => {
  const groups = palette({ selected: { hostId: "local", planeId: "feat" } });

  expect(groups.find((g) => g.id === "planes")?.items).toEqual([
    {
      id: "plane:local/feat",
      label: "feat",
      badges: { kind: "ready", findings: [], sessionCount: 1 },
      action: { kind: "selectPlane", plane: { hostId: "local", planeId: "feat" } },
    },
    {
      id: "plane:local/old",
      label: "old",
      badges: { kind: "gone", findings: [], sessionCount: 0 },
      action: { kind: "selectPlane", plane: { hostId: "local", planeId: "old" } },
    },
  ]);
  expect(groups.find((g) => g.id === "resume")?.items).toEqual([
    {
      id: "resume:local/a1",
      label: "Resume agent session Refactor in feat",
      kind: "claude",
      action: {
        kind: "resume",
        hostId: "local",
        plane: feat,
        agent: { kind: "claude", resume: "a1", cwd: "/planes/feat" },
      },
    },
  ]);
  expect(labels(groups, "commands")).toEqual([
    "Create plane ⌘⇧N",
    "Duplicate feat",
    "New session in feat ⌘T",
    "Refresh planes ⌘⇧R",
    "Show Recent ⌘⇧H",
    "Session daemon info",
  ]);
});

it("offers to close the session on screen", () => {
  const groups = palette({
    selected: { hostId: "local", planeId: "feat" },
    activeSession: { hostId: "local", session: "s1", label: "vim" },
  });

  expect(labels(groups, "commands")).toContain("Close vim ⌘W");
});

it("starts and duplicates nothing in a gone plane, nor without one selected", () => {
  for (const selected of [{ hostId: "local", planeId: "old" }, null]) {
    const commands = labels(palette({ selected }), "commands");
    expect(commands.filter((c) => /New session|Duplicate/.test(c))).toEqual([]);
  }
});

it("names the host of each plane, and filters the hosts, while there are several", () => {
  const groups = palette({ hosts: ["local", "build"], filter: "local", sidebarView: "recent" });

  expect(labels(groups, "planes")).toEqual(["feat on local", "old on local"]);
  expect(labels(groups, "commands")).toEqual([
    "Create plane ⌘⇧N",
    "Refresh planes ⌘⇧R",
    "Show planes ⌘⇧H",
    "Show all hosts",
    "Show only build",
    "Session daemon info for local",
    "Session daemon info for build",
  ]);
});

const feat: PlaneView = {
  id: "feat",
  root: "/planes/feat",
  plane: "feat",
  kind: "ready",
  findings: [],
  members: [],
  tabs: [
    { id: "s1", label: "vim", name: null, program: "vim", kind: null, seq: 1, lastActiveAt: 0 },
  ],
};

const old: PlaneView = {
  ...feat,
  id: "old",
  root: "/planes/old",
  plane: "old",
  kind: "gone",
  tabs: [],
};

const exited: Agent = {
  kind: "claude",
  agentSession: "a1",
  session: null,
  cwd: "/planes/feat",
  state: { kind: "exited" },
  tracking: "hooks",
  name: "Refactor",
  lastError: null,
  runBy: null,
};

const daemon: DaemonView = {
  planes: [feat, old],
  kinds: [],
  agents: [exited],
  adjutant: { on: false },
};

function palette({
  hosts = ["local"],
  filter = null,
  selected = null,
  activeSession = null,
  sidebarView = "planes",
}: Partial<Omit<Parameters<typeof paletteView>[0], "hosts">> & {
  hosts?: string[];
  filter?: string | null;
}): PaletteGroup[] {
  return paletteView({
    hosts: hostsView({
      gateway: { hosts: hosts.map((id) => host(id)), error: undefined, hello: undefined },
      daemons: new Map(hosts.map((id) => [id, daemonData()])),
      filter,
    }),
    daemons: new Map([["local", daemon]]),
    selected,
    activeSession,
    sidebarView,
    platform: "mac",
  });
}

function labels(groups: PaletteGroup[], id: PaletteGroup["id"]): string[] {
  return (groups.find((g) => g.id === id)?.items ?? []).map((item) =>
    item.shortcut ? `${item.label} ${item.shortcut}` : item.label,
  );
}
