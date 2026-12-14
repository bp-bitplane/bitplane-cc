import { File, Plus, X } from "lucide-react";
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
import styles from "./TabBar.module.css";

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
    <div
      className={styles.tabbar}
      role="tablist"
      aria-label={`Tabs in ${planeName(planeId)}`}
      data-tauri-drag-region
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
        const title = fileTabTitle(tab);
        const suffix = suffixes.get(key);
        const folder = folderOf(tab.path);
        const active = key === current;
        return (
          <div
            key={key}
            className={`${styles.tab} ${active ? styles.active : ""} ${tab.pinned ? "" : styles.preview}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className={styles.label}
              title={folder ? `${planeName(planeId)}/${folder}` : planeName(planeId)}
              tabIndex={-1}
              onClick={() => selectTab(planeId, key)}
              onDoubleClick={() => pinFileTab(planeId, key)}
            >
              <File size={13} className={styles.icon} aria-hidden />
              <span className={styles.name}>{title}</span>
              {suffix && <span className={styles.suffix}>{suffix}</span>}
            </button>
            <button
              type="button"
              className={styles.close}
              aria-label={`Close ${title}`}
              tabIndex={-1}
              onClick={() => closeFileTab(planeId, key)}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className={styles.new}
        disabled={!canOpen}
        title={`New session (${labelFor(platform, "newTab")})`}
        aria-label="New session"
        tabIndex={-1}
        onClick={() => openLauncher(planeId)}
      >
        <Plus size={15} />
      </button>
      <HostCrumb planeId={planeId} />
    </div>
  );
}

/** The plane and the long name of its host, `<host> · via <gateway>`. */
function HostCrumb({ planeId }: { planeId: string }) {
  const gateways = useStore((s) => s.gateways);
  const host = useStore((s) => hostIdOfPlane(s, planeId));
  const found = host !== null ? findHost(gateways, host) : undefined;
  if (!found || host === null) return null;
  const long = hostLongLabel(gateways, found.host.key);
  return (
    <span className={styles.crumb} title={long} data-tauri-drag-region>
      <span className={styles.mark} style={{ background: hostColour(gateways, host) }} />
      <b>{planeName(planeId)}</b>
      <span>{long}</span>
    </span>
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
  const title = programTitle(session);
  const finish = (name: string | null) => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    if (name !== null && name !== (session.name ?? "")) void renameSession(session.id, name);
  };

  return (
    <div className={`${styles.tab} ${active ? styles.active : ""}`}>
      <SessionSlot
        session={session}
        position={position}
        numbered={numbered}
        className={styles.slot}
      />
      {editing ? (
        <input
          className={styles.rename}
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
      ) : (
        <button
          type="button"
          role="tab"
          aria-selected={active}
          aria-label={label}
          className={styles.label}
          title={tabTooltip(session, position)}
          tabIndex={-1}
          onClick={() => selectSession(session.planeId, session.id)}
          onDoubleClick={() => {
            finished.current = false;
            setEditing(true);
          }}
        >
          {sessionTitle(session)}
          {title && <span className={styles.suffix}>{title}</span>}
        </button>
      )}
      <button
        type="button"
        className={styles.close}
        aria-label={`Close ${label}`}
        tabIndex={-1}
        onClick={() => void requestCloseSession(session.id)}
      >
        <X size={13} />
      </button>
    </div>
  );
}
