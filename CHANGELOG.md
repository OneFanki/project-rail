# Changelog

## [0.1.1]

- **Git worktrees are listed under their project.** Each card carries a count in the gutter; click it
  to fold out the worktrees, click a branch to open it. Branches are labelled by name, a detached HEAD
  by its short commit. Worktrees whose directory is gone are marked missing.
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
- **Cards line up whether or not they have worktrees.** The gutter that holds the worktree count is
  reserved on every card, and counts right-align with "99+" as a ceiling so a two-digit count cannot
  shift the badges. Worktree rows hang off a guide line under the badge column, so they read as
  children of the card rather than as rows starting further left than their parent.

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
