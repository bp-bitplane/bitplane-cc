# bitplane-cc (bitplane Command Center)

A desktop workspace for bitplane: pick a plane, work in terminal sessions rooted in it.

Terms the whole stack shares, such as plane, member, session, agent and daemon restart, are defined in the [protocol's glossary](https://protocol.bitplane.cloud/reference/glossary) (`GLOSSARY.md` in `bitplane-protocol`). This file defines only cc's own terms.

cc narrows one of them: every session it shows belongs to exactly one plane, and a session it creates starts in the plane root.

## Language

**Tab**:
One entry in a plane's tab bar: a session tab, an Adjutant tab or a file tab.
_Avoid_: Session (when meaning the UI element)

**Session tab**:
The UI handle of one session; there is always exactly one session tab per session, including sessions another client opened.
_Avoid_: Terminal tab

**Adjutant session**:
A conversation with an agent that the session daemon runs without a terminal, through its `adjutant` module; it goes on without a client, and every client shows it. The daemon counts it apart from its sessions, but gives both their place in one order.
_Avoid_: Session (that has a terminal), chat

**Adjutant tab**:
The UI handle of one Adjutant session, with its conversation in place of a terminal; there is always exactly one per open Adjutant session, also one that another client opened. Closing it closes the session, which can then be resumed in a terminal. Only the browser cc has it.
_Avoid_: Chat tab, session tab

**Launcher**:
The palette that starts something in a plane: a terminal, an agent of a kind the daemon can launch, in a terminal or in an Adjutant tab, or one of the plane's agent sessions resumed; "+", ⌘T and an empty plane open it.
_Avoid_: New-session dialog

**Tab name**:
The user's name for a session tab, kept apart from the title the program in it sets.
_Avoid_: Title (that is the program's)

**File tab**:
A tab showing one file of a plane, as a diff or its plain contents; the daemon knows nothing of it, unlike a session, and it opens as the plane's single preview until pinned. The desktop cc never restores one; the browser cc keeps them across a reload.
_Avoid_: Editor, diff tab, file view

**Recent sessions**:
The sidebar tab listing every open session and Adjutant session ungrouped, the one whose agent last finished a turn first.
_Avoid_: History, activity feed

**Host icon**:
The icon a host is shown by, on a chip in its host colour; its `[hosts.<id>]` config names it, else its transport picks one. Picked on its gateway's Settings page, it is saved to that config and shows once the gateway restarts.
_Avoid_: Host mark, host badge

**Busy session**:
A session whose terminal is running something other than its idle shell (e.g. Claude Code, an editor, a build); closing it asks first.
_Avoid_: Active session, running session

**Exited session**:
A session whose shell ended with an error or never started; its tab stays open showing why, and can be restarted.
_Avoid_: Dead session, crashed tab

**Restore**:
Bringing the sessions back after the session daemon itself restarted, each with a fresh shell in its plane, or its agent relaunched on its agent session.
_Avoid_: Reattach (relaunching cc or reloading reattaches to the running sessions, with a snapshot), persist

**Sidebar**:
The resizable plane list on the left edge, where planes and their tabs are picked.
_Avoid_: Plane list, navigator

**Tool bar**:
The vertical strip of icons on the right edge; always visible, it switches the tool panel between tools and holds plane actions such as opening the plane in VS Code.
_Avoid_: Sidebar (that is the plane list on the left), activity bar

**Tool**:
One view of the active plane that the tool bar can show in the tool panel, such as Source control or Files.
_Avoid_: Panel, view, extension

**Tool panel**:
The resizable area next to the tool bar that shows the active tool for the plane of the active tab; collapsed when no tool is active.
_Avoid_: Right sidebar, drawer

**Theme**:
Whether cc is dark or light; the Appearance setting picks one or follows the system.
_Avoid_: Mode, skin, colour scheme

**Accent**:
The one colour the user picks for cc's highlights (the selected plane, primary buttons, the active tab underline); it is tuned separately for each theme.
_Avoid_: Brand colour, primary (that is the token name)
