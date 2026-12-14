import { TabBar as Bar, HostCrumb as Crumb, Tab, TabRenameInput } from "@bitplane/ui/patterns";
import { File } from "lucide-react";
import { useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { SessionInfo } from "../ipc";
import { labelFor } from "../keymap";
import { findHost, hostColour, hostLongLabel, planeName } from "../store/hosts";
import {
  activeTabId,
  fileTabsOf,
  findPlane,
  hostIdOfPlane,
  programTitle,
  sessionsOf,
  sessionTitle,
  tabLabel,
  tabTooltip,
} from "../store/selectors";
import {
  closeFileTab,
  openLauncher,
  pinFileTab,
  renameSession,
  requestCloseSession,
  selectSession,
  selectTab,
  useStore,
} from "../store/store";
import { fileTabKey, fileTabTitle, folderOf, folderSuffixes } from "./fileTabs";
import { SessionSlot, useNumbersShown } from "./SessionSlot";

/**
 * The selected plane's Session tabs, each with its kind's icon, then its File
 * tabs. Holding the tab-switching modifier shows each Session tab's number in
 * place of its icon.
 */
export function TabBar({ planeId }: { planeId: string }) {
  const platform = useStore((s) => s.platform);
  const numbered = useNumbersShown(platform);
  const sessions = useStore(useShallow((s) => sessionsOf(s, planeId)));
  const fileTabs = useStore((s) => fileTabsOf(s, planeId));
  const current = useStore((s) => activeTabId(s, planeId));
  const kind = useStore((s) => findPlane(s, planeId)?.kind);
  const stale = useStore((s) => findPlane(s, planeId)?.stale ?? false);
  const canOpen = kind !== "gone" && kind !== "creating" && !stale;
  const suffixes = folderSuffixes(fileTabs);

  return (
    <Bar
      aria-label={`Tabs in ${planeName(planeId)}`}
      onNewSession={() => openLauncher(planeId)}
      newSessionTitle={`New session (${labelFor(platform, "newTab")})`}
      newSessionDisabled={!canOpen}
      trailing={<HostCrumb planeId={planeId} />}
    >
      {sessions.map((session, index) => (
        <SessionTab
          key={session.id}
          session={session}
          position={index + 1}
          active={session.id === current}
          numbered={numbered}
        />
      ))}
      {fileTabs.map((tab) => {
        const key = fileTabKey(tab);
        const folder = folderOf(tab.path);
        return (
          <Tab
            key={key}
            label={fileTabTitle(tab)}
            suffix={suffixes.get(key)}
            slot={<File className="size-3.25 shrink-0" aria-hidden />}
            active={key === current}
            preview={!tab.pinned}
            title={folder ? `${planeName(planeId)}/${folder}` : planeName(planeId)}
            onSelect={() => selectTab(planeId, key)}
            onDoubleClick={() => pinFileTab(planeId, key)}
            onClose={() => closeFileTab(planeId, key)}
          />
        );
      })}
    </Bar>
  );
}

/** The plane and the long name of its host, `<host> · via <gateway>`. */
function HostCrumb({ planeId }: { planeId: string }) {
  const gateways = useStore((s) => s.gateways);
  const host = useStore((s) => hostIdOfPlane(s, planeId));
  const found = host !== null ? findHost(gateways, host) : undefined;
  if (!found || host === null) return null;
  return (
    <Crumb
      plane={planeName(planeId)}
      host={hostLongLabel(gateways, found.host.key)}
      colour={hostColour(gateways, host)}
    />
  );
}

/** A Session tab and its agent's state; double-clicking its label renames it (`session.rename`). */
function SessionTab({
  session,
  position,
  active,
  numbered,
}: {
  session: SessionInfo;
  position: number;
  active: boolean;
  numbered: boolean;
}) {
  const [editing, setEditing] = useState(false);
  // An input removed while focused may still blur; only the first finish counts.
  const finished = useRef(false);
  const label = tabLabel(session, position);
  const finish = (name: string | null) => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    if (name !== null && name !== (session.name ?? "")) void renameSession(session.id, name);
  };

  return (
    <Tab
      label={sessionTitle(session)}
      ariaLabel={label}
      suffix={programTitle(session) ?? undefined}
      slot={<SessionSlot session={session} position={position} numbered={numbered} />}
      active={active}
      title={tabTooltip(session, position)}
      editor={
        editing && (
          <TabRenameInput
            aria-label={`Rename ${label}`}
            defaultValue={session.name ?? ""}
            placeholder={session.title ?? session.shellName}
            // biome-ignore lint/a11y/noAutofocus: the field appears because the user asked to type in it
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") finish(e.currentTarget.value);
              else if (e.key === "Escape") finish(null);
            }}
            onBlur={(e) => finish(e.currentTarget.value)}
          />
        )
      }
      onSelect={() => selectSession(session.planeId, session.id)}
      onDoubleClick={() => {
        finished.current = false;
        setEditing(true);
      }}
      onClose={() => void requestCloseSession(session.id)}
    />
  );
}
