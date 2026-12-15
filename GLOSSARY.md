# bitplane-cc (bitplane Command Center)

A desktop workspace for bitplane: pick a plane, work in terminal sessions rooted in it.

## Language

**Plane**:
A bitplane plane, used exactly as bitplane defines it: a named set of git worktrees sharing one lifecycle, living in its own plane directory.
_Avoid_: Workspace, project

**Member**:
A bitplane member, used exactly as bitplane defines it: one git worktree belonging to a plane.
_Avoid_: Worktree (on its own), project, repo (when meaning a plane's member)

**Plane root**:
The plane's directory; every new session starts here.
_Avoid_: Plane path, plane folder

**Session**:
One process with its own terminal, belonging to exactly one plane: a shell, or the agent itself in an agent terminal; the host's session daemon owns it, so it outlives cc.
_Avoid_: Terminal, shell, tab

**Tab**:
One entry in a plane's tab bar: a session tab or a file tab.
_Avoid_: Session (when meaning the UI element)

**Session tab**:
The UI handle of one session; there is always exactly one session tab per session, including sessions another client opened.
_Avoid_: Terminal tab

**Launcher**:
The palette that starts something in a plane: a terminal, an agent terminal of a kind the daemon can launch, or one of the plane's agent sessions resumed; "+", ⌘T and an empty plane open it.
_Avoid_: New-session dialog

**Tab name**:
The user's name for a session tab, kept apart from the title the program in it sets.
_Avoid_: Title (that is the program's)

**File tab**:
A tab showing one file of a plane, as a diff or its plain contents; it exists only in the UI, is never restored, and opens as the plane's single preview until pinned.
_Avoid_: Editor, diff tab, file view

**Gone plane**:
A plane that disappeared or was renamed while it still has open sessions; its sessions keep running.
_Avoid_: Dead plane, orphan

**Draft plane**:
A folder in the planes directory that has no plane file yet; the app shows it and opens sessions in it like a plane, until `bp create --here` turns it into one.
_Avoid_: Empty plane, pending plane

**Recent sessions**:
The sidebar tab listing every open session ungrouped, the one whose agent last finished a turn first.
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

**Agent session**:
One conversation of a coding agent such as Claude Code, run inside a session and resumable by its own id.
_Avoid_: Session (when meaning the agent's conversation), chat

**Agent link**:
The record of which agent session a session last ran; restoring the session resumes that agent session.
_Avoid_: Agent binding, resume token

**Agent**:
The daemon's live record of one agent session: its kind, state, cwd, last error, tracking and the session it runs in.

**Agent state**:
Whether an agent is working or its conversation ended: resuming, idle, busy, waiting or exited.
_Avoid_: Busy session, Exited session (those are about a session's terminal, not the agent's turn or conversation)

**Agent terminal**:
A session whose PTY child is the agent itself, such as `claude`, with no shell.
_Avoid_: Claude terminal (except for the agent terminal of the claude kind)

**Restore**:
Bringing the sessions back after the session daemon itself restarted, each with a fresh shell in its plane, or its agent relaunched on its agent session.
_Avoid_: Reattach (relaunching cc or reloading reattaches to the running sessions, with a snapshot), persist

**Daemon restart**:
Stopping the session daemon on request so a new daemon instance starts and restores every session; it is how saved settings and newly installed tools take effect.
_Avoid_: Restart (alone; that is restarting an exited session), reload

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
