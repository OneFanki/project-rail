# Changelog

## [0.1.2]

- **Reordering was rebuilt on pointer events.** The previous version used the HTML5 drag-and-drop
  API, which could not be made reliable inside a sidebar:
  - A card without worktrees was not wrapped in the block that the drop target measured against, so
    the common case could neither be dragged nor dropped onto. Dragging the second card above the
    first — the ordinary way to move something to the top — did nothing.
  - The drop position was recomputed from the pointer at release time, using an indicator that took
    up layout space. Every move shifted the rows under the pointer, so the target flickered between
    two neighbours and the drop landed wherever the pointer happened to be at that instant.
  - There is no drop event when the pointer leaves the webview or the drag is cancelled, so a gesture
    could end with nothing sent while the card stayed dimmed — indistinguishable from a lost project.

  Dragging now starts only after the pointer travels a few pixels, the insertion line is painted over
  the list instead of pushing it around, the target is recorded as the pointer moves rather than
  guessed at release, and the order is read from what is on screen. The card that follows a finished
  drag no longer counts as a click, so a reorder never opens the project by accident.
- The list scrolls automatically when dragging near the top or bottom edge.
- Worktree listings are read asynchronously. Reading them blocked the extension host, so a reorder
  could be applied but not painted until every repository had answered — the order appeared to change
  a moment after the drop.
- Messages from the sidebar are handled one at a time. Two quick drags used to read and write the
  stored list concurrently, so the second write could silently undo the first.

## [0.1.1]

- **Git worktrees are listed under their project.** Hovering a project's badge swaps its initials for
  a chevron; clicking it folds the worktrees out beneath the card. The badge is the control, so the
  target is the whole tile instead of a small arrow beside it. Branches are labelled by name, a
  detached HEAD by its short commit. Worktrees whose directory is gone are marked missing.
- **Worktrees are read from git on every render**, never persisted, so one created in a terminal
  appears after a refresh. A folder that is itself a linked worktree is marked but not expanded.
- **A plain click no longer overwrites the current workspace.** With no folder open the project loads
  into the current window; with one already open it goes to a new window. The
  `projectRail.openInNewWindow` setting now means "always a new window, even from an empty one".
- Search also matches branch names, expanding and filtering the worktree list as you type.
- **Reorder projects and groups by dragging.** Dropping a card on the upper or lower half of another
  inserts it above or below that one; dropping anywhere in a group moves it there. Dragging a group
  header above or below another reorders the groups. Insert lines show where the item will land.
- **New projects are appended to the end** of the list instead of the front, so adding one no longer
  pushes every existing card down a row.
- Worktree rows hang off a guide line running down from the badge, so they read as children of the
  card rather than as rows starting further left than their parent.

## [0.1.0]

- **Git worktrees are listed under their project.** Each card carries a count in the gutter; click it
  to fold out the worktrees, click a branch to open it. Branches are labelled by name, a detached HEAD
  by its short commit. Worktrees whose directory is gone are marked missing.
- **Worktrees are read from git on every render**, never persisted, so one created in a terminal
  appears after a refresh. A folder that is itself a linked worktree is marked but not expanded.
- **A plain click no longer overwrites the current workspace.** With no folder open the project loads
  into the current window; with one already open it goes to a new window. The
  `projectRail.openInNewWindow` setting now means "always a new window, even from an empty one".
- Search also matches branch names, expanding and filtering the worktree list as you type.

## [0.0.1]

Initial release.

- Sidebar of pinned project folders, rendered as cards with a colour badge, the folder name, and the
  full path. The list lives in global state and is shared by every window.
- Add folders by picking them, by saving the folder already open, or by picking one and opening it
  straight away in the current window or a new one.
- Open a project in the current window or a new window, from the card, the context menu, or a
  middle-click.
- Groups: create, rename, delete, reorder by drag, collapse. Dragging a project onto a group header
  moves it there.
- Entries whose folder no longer exists are dimmed and can be removed from the list.
- Search filters by folder name and path.
