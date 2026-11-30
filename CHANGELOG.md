# Changelog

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
