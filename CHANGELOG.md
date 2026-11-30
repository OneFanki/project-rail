# Changelog

## [0.1.0]

The first release with worktrees, safe switching and reordering.

- **Git worktrees are listed under their project.** Hovering a project's badge swaps its initials for
  a chevron; clicking it folds the worktrees out beneath the card. The badge is the control, so the
  target is the whole tile instead of a small arrow beside it. Click a branch to open it — a worktree
  no longer has to be pinned as a separate project first. Branches are labelled by name, a detached
  HEAD by its short commit.
- **Worktrees are read from git on every render**, never persisted, so one created in a terminal
  appears after a refresh. A folder that is itself a linked worktree is marked but not expanded:
  its siblings belong to the same repository root, and listing them under it would imply the wrong
  hierarchy. A worktree whose directory is gone but which git still records is marked missing.
- **A plain click no longer overwrites the current workspace.** With no folder open the project loads
  into the current window; with one already open it goes to a new window. The
  `projectRail.openInNewWindow` setting now means "always a new window, even from an empty one".
- **Reorder projects and groups by dragging.** An insertion line shows where the card will land;
  dropping onto a group header appends to that group; dragging near an edge scrolls the list. A drag
  starts only after the pointer travels a few pixels, so a click with a shaky hand stays a click, and
  a finished reorder never opens the project it moved.
- **New projects are appended to the end** of the list instead of the front, so adding one no longer
  pushes every existing card down a row.
- Search also matches branch names, expanding and filtering the worktree list as you type.
- Worktree rows hang off a guide line running down from the badge, so they read as children of the
  card rather than as rows starting further left than their parent.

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
