# Project Rail

**A project manager for VS Code.** Every project you work on, in one list — grouped, searchable, and
one click away.

Repository and issue tracker: [github.com/OneFanki/project-rail](https://github.com/OneFanki/project-rail)

VS Code gives you a file tree, a recent-folders list, and a command palette that knows nothing about
the projects you actually work on. Project Rail adds the missing layer: an explicit, curated list of
projects that you control.

## What it does

- **One list for all your projects.** Not a history of what you happened to open, but a list you
  build deliberately.
- **Groups.** Separate work from side projects in collapsible sections; both projects and groups
  reorder by dragging.
- **Safe switching by default.** An empty window loads the project; a window that already has a
  folder opens it in a new one, so a plain click never discards what you are working on.
- **Git worktrees.** Each project's worktrees fold out under its card and open in one click — no
  need to pin them as separate projects first.
- **Cards, not rows.** Each project gets a colour badge derived from its path, its name, and its
  full path — enough to tell four similar-sounding repos apart at a glance.
- **Search.** Type to filter across names, paths and branch names.

A project is a folder on disk. That is the implementation; the feature is having your projects
organised and reachable.

## Usage

Click the Project Rail icon in the activity bar.

### Adding projects

| Action                                    | Where                                     |
| ----------------------------------------- | ----------------------------------------- |
| Add one or more folders                   | **Add** → _Add folder..._                 |
| Save the folder open in this window       | **Add** → _Save this folder as a project_ |
| Pick a folder and open it here            | **Add** → _Open folder as project..._     |
| Pick a folder and open it in a new window | **Add** → _Open folder in new window..._  |
| Create a group                            | **Add** → _New group..._                  |

### Working with projects

| Action                     | How                                                          |
| -------------------------- | ------------------------------------------------------------ |
| Open in the current window | Click the card, or right-click → _Open in current window_    |
| Open in a new window       | Right-click → _Open in new window_, or middle-click          |
| Move to a group            | Drag it onto the target group, or right-click → _Move to group..._ |
| Reorder projects           | Drag a card; the insertion line shows where it will land     |
| Reorder groups             | Drag a group header above or below another group             |
| Reveal the folder          | Right-click → _Reveal in file explorer_                      |
| Remove from the list       | Right-click → _Remove from list_ (the folder is not deleted) |
| Collapse a group           | Click its header                                             |
| Rename or delete a group   | Right-click the group header                                 |

A drag only starts once the pointer has travelled a few pixels, so a click with a shaky hand is
still a click; and a finished reorder no longer opens the project it moved. Dragging near an edge
scrolls the list, and dropping onto a group header appends to that group.

Newly added projects go to the end of the list, so existing cards never shift down.

Clicking a card replaces the workspace of the current window. Set `projectRail.openInNewWindow` to
`true` if you would rather a plain click always opened a new window; the context menu offers both
actions regardless.

A project's name is always the folder's own name, so it cannot drift from what is on disk. Entries
whose folder has been moved or deleted are dimmed and marked **MISSING**; opening one offers to
remove it from the list.

### Worktrees

When a project is a git repository, hovering its badge swaps the initials for a chevron; click it to
fold the worktrees out under the card. The badge is the button, so the target is the whole 30px tile
rather than a small arrow beside it.

- Click a branch to open it — no need to pin each worktree separately
- The branch is the label; a detached HEAD shows the short commit instead
- Middle-click opens in a new window; the context menu offers both window modes plus Reveal
- Typing a branch name in the search box expands the list and shows only the matches
- A worktree whose directory is gone but which git still records is marked as missing

**What a plain click does:** with no folder open, the project loads into the current window; with a
folder already open, it opens in a new window. A stray click therefore never replaces work in
progress, without going through the context menu every time.

The worktree list is read from git on every render and never written to the settings, so one created
in a terminal shows up after a refresh. A folder that is itself a linked worktree (`.git` is a file,
not a directory) is only marked as one and never expanded: its siblings belong to the same
repository root, and listing them under it would imply the wrong hierarchy.

## Settings

| Setting                       | Default | Description                                                                               |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `projectRail.openInNewWindow` | `false` | Always open in a new window, even from an empty one. See "What a plain click does" above. |

## Localisation

The interface follows the display language of VS Code. English and Simplified Chinese ship with the
extension; other languages fall back to English.

## Requirements

VS Code 1.90 or newer. No runtime dependencies, no telemetry, no network access. The project list
lives in VS Code's global state and is shared by every window.

## Development

```bash
npm install
npm run watch        # bundle on change
npm run typecheck
npm test
npm run icon         # regenerate media/icon.png from media/icon.svg
npm run preview      # render the sidebar UI to PNG files
```

Press `F5` to launch an Extension Development Host.

`npm run preview` loads the webview markup in headless Chromium with fake project data and writes
`.p-*.png` files, so layout changes can be checked without clicking through VS Code. It is a
development aid only and is excluded from the published package.

## License

MIT

## Links

- Repository: [github.com/OneFanki/project-rail](https://github.com/OneFanki/project-rail)
- Issues: [github.com/OneFanki/project-rail/issues](https://github.com/OneFanki/project-rail/issues)
- Changelog: [CHANGELOG.md](https://github.com/OneFanki/project-rail/blob/main/CHANGELOG.md)
