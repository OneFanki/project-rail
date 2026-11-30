import * as vscode from "vscode";
import type { HostToWebview, OpenMode, WebviewToHost } from "../protocol";
import { isLinkedWorktree, readWorktrees } from "../worktree";
import { buildState } from "./state";

/**
 * The sidebar as a webview.
 *
 * A webview is the only way to render the multi-line cards this extension is
 * about: the native tree view has a fixed single-line row and no way to put a
 * badge beside two lines of text. Everything risky about webviews (message
 * validation, CSP, string localisation) is handled in this one file so the rest
 * of the codebase stays plain.
 */
export class ProjectsViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "projectRail.projects";

  private view: vscode.WebviewView | undefined;

  /** Serialises message handling; see the comment at the subscription. */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly deps: ProjectsViewDeps,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };
    view.webview.html = this.render(view.webview);

    view.webview.onDidReceiveMessage((message: WebviewToHost) => {
      // Messages are handled one at a time, in the order they arrive. Two drags in
      // quick succession each read the store, write it, then push state; run
      // concurrently, the second read can happen before the first write lands and
      // the earlier move is silently undone — which looks like the reorder being
      // ignored, or a card jumping back.
      this.queue = this.queue
        .then(() => this.handle(message))
        .catch(() => {
          // A failed action must not wedge the queue for every later message.
        });
    });

    // The view is torn down when the sidebar is hidden for long enough, so state
    // is pushed again on show rather than assumed to still be there.
    view.onDidChangeVisibility(() => {
      if (view.visible) {
        void this.pushState();
      }
    });
  }

  /** Re-reads the store and sends the result to the webview. */
  async pushState(): Promise<void> {
    if (!this.view) {
      return;
    }

    const folders = vscode.workspace.workspaceFolders;
    const current = folders?.length === 1 ? folders[0].uri.fsPath : undefined;

    // Git is asked again on every push: worktrees are created and removed by hand
    // while the panel is open, so a list cached from a previous render would show
    // state that no longer exists. `readWorktrees` keeps its own short TTL, which
    // is what stops a burst of refreshes from spawning a process per project.
    const state = await buildState(this.deps.store.list(), this.deps.store.groups(), current, {
      hasWorkspace: current !== undefined,
      readWorktrees: (projectPath) => readWorktrees(projectPath),
      isLinkedWorktree: (folderPath) => isLinkedWorktree(folderPath),
    });

    const message: HostToWebview = { type: "state", state };
    void this.view.webview.postMessage(message);
  }

  private async handle(message: WebviewToHost): Promise<void> {
    switch (message.type) {
      case "ready":
        await this.pushState();
        return;
      case "add":
        await this.deps.addFromFolder();
        break;
      case "addCurrent":
        await this.deps.addCurrentWorkspace();
        break;
      case "open":
        await this.deps.openProject(message.path, message.mode);
        break;
      case "openWorktree":
        await this.deps.openWorktree(message.path, message.mode);
        break;
      case "pickAndOpen":
        await this.deps.pickThenOpen(message.mode);
        break;
      case "remove":
        await this.deps.removeProject(message.path);
        break;
      case "reveal":
        this.deps.revealProject(message.path);
        return;
      case "newGroup":
        await this.deps.createGroup();
        break;
      case "renameGroup":
        await this.deps.renameGroup(message.group);
        break;
      case "deleteGroup":
        await this.deps.deleteGroup(message.group);
        break;
      case "moveToGroup":
        await this.deps.moveProjectToGroup(message.path);
        break;
      case "setGroup":
        // Drag and drop: the destination is already known, so no prompt.
        await this.deps.setProjectGroup(message.path, message.group);
        break;
      case "moveProject":
        await this.deps.moveProject(message.path, message.group, message.index);
        break;
      case "moveGroup":
        await this.deps.moveGroup(message.group, message.index);
        break;
      case "toggleGroup":
        // Purely presentational: the collapse state lives in the webview, so the
        // host has nothing to do and nothing to persist.
        return;
      default: {
        // A message with an unexpected shape means the host and the bundled
        // webview are out of sync; ignore it rather than acting on a guess.
        const unknown: never = message;
        void unknown;
      }
    }

    await this.pushState();
  }

  private render(webview: vscode.Webview): string {
    const nonce = createNonce();
    const csp = [
      "default-src 'none'",
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `img-src ${webview.cspSource} data:`,
    ].join("; ");

    // The webview runs in a browser context and cannot call `vscode.l10n.t`, so
    // every string it shows is resolved here and handed over as data.
    const strings: UiStrings = {
      searchPlaceholder: vscode.l10n.t("Search projects"),
      add: vscode.l10n.t("Add"),
      addFolder: vscode.l10n.t("Add an existing folder..."),
      addCurrent: vscode.l10n.t("Save this folder as a project"),
      pickAndOpenCurrent: vscode.l10n.t("Open a folder as a project..."),
      pickAndOpenNew: vscode.l10n.t("Open a folder in a new window..."),
      newGroup: vscode.l10n.t("New group..."),
      openCurrent: vscode.l10n.t("Open in current window"),
      openNew: vscode.l10n.t("Open in new window"),
      moveToGroup: vscode.l10n.t("Move to group..."),
      reveal: vscode.l10n.t("Reveal in file explorer"),
      remove: vscode.l10n.t("Remove from list"),
      renameGroup: vscode.l10n.t("Rename group..."),
      deleteGroup: vscode.l10n.t("Delete group"),
      moreActions: vscode.l10n.t("More actions"),
      moreActionsFor: vscode.l10n.t("More actions for {0}", "\u0000"),
      projectsLabel: vscode.l10n.t("Projects"),
      dragHint: vscode.l10n.t("Drag a project here to add it to this group"),
      tagOpen: vscode.l10n.t("OPEN"),
      tagMissing: vscode.l10n.t("MISSING"),
      tagWorktree: vscode.l10n.t("WORKTREE"),
      groupUngrouped: vscode.l10n.t("Ungrouped"),
      groupEmpty: vscode.l10n.t("Empty"),
      emptyNoProjects: vscode.l10n.t("No projects yet. Use Add to pin a folder."),
      emptyNoMatch: vscode.l10n.t("No project matches this search."),
      worktreeToggle: vscode.l10n.t("Show or hide worktrees"),
      worktreeDetached: vscode.l10n.t("detached"),
      worktreeMissing: vscode.l10n.t("MISSING"),
      worktreeListLabel: vscode.l10n.t("Worktrees of {0}", "\u0000"),
    };

    return `<!doctype html>
<html lang="${vscode.env.language}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style nonce="${nonce}">${STYLES}</style>
</head>
<body>
  <div class="top">
    <input id="search" type="search" aria-label="${escapeAttr(strings.searchPlaceholder)}" autocomplete="off" spellcheck="false">
    <button id="add-menu" class="primary" aria-haspopup="true" aria-expanded="false">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>
      <span></span>
    </button>
  </div>
  <div id="list" role="list" aria-label="${escapeAttr(strings.projectsLabel)}"></div>
  <p id="empty" class="empty" hidden></p>
  <div id="menu" class="menu" role="menu" hidden></div>
<script nonce="${nonce}">const STRINGS = ${safeJson(strings)};${SCRIPT}</script>
</body>
</html>`;
  }
}

interface UiStrings {
  searchPlaceholder: string;
  add: string;
  addFolder: string;
  addCurrent: string;
  pickAndOpenCurrent: string;
  pickAndOpenNew: string;
  newGroup: string;
  openCurrent: string;
  openNew: string;
  moveToGroup: string;
  reveal: string;
  remove: string;
  renameGroup: string;
  deleteGroup: string;
  moreActions: string;
  moreActionsFor: string;
  projectsLabel: string;
  dragHint: string;
  tagOpen: string;
  tagMissing: string;
  tagWorktree: string;
  groupUngrouped: string;
  groupEmpty: string;
  emptyNoProjects: string;
  emptyNoMatch: string;
  worktreeToggle: string;
  worktreeDetached: string;
  worktreeMissing: string;
  worktreeListLabel: string;
}

export interface ProjectsViewDeps {
  store: { list(): { path: string; group: string }[]; groups(): string[] };
  addFromFolder(): Promise<void>;
  addCurrentWorkspace(): Promise<void>;
  pickThenOpen(mode: OpenMode): Promise<void>;
  openProject(path: string, mode: OpenMode): Promise<void>;
  openWorktree(path: string, mode: OpenMode): Promise<void>;
  removeProject(path: string): Promise<void>;
  revealProject(path: string): void;
  createGroup(): Promise<void>;
  renameGroup(group: string): Promise<void>;
  deleteGroup(group: string): Promise<void>;
  moveProjectToGroup(path: string): Promise<void>;
  setProjectGroup(path: string, group: string): Promise<void>;
  moveProject(path: string, group: string, index: number): Promise<void>;
  moveGroup(group: string, index: number): Promise<void>;
}

function createNonce(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < 32; i++) {
    result += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return result;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

/**
 * Embeds a JSON payload in a <script> tag.
 *
 * `<` is escaped so a translated string containing `</script>` cannot close the
 * tag early. Everything else is safe inside a JSON string literal.
 */
function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

const STYLES = `
* { box-sizing: border-box; }

body {
  margin: 0;
  padding: 0;
  color: var(--vscode-foreground);
  font-family: var(--vscode-font-family);
  font-size: var(--vscode-font-size);
  overflow-x: hidden;
}

button { font-family: inherit; font-size: inherit; }

.top {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 6px;
  padding: 8px;
  background: var(--vscode-sideBar-background);
  border-bottom: 1px solid var(--vscode-sideBarSectionHeader-border, transparent);
}

#search {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  color: var(--vscode-input-foreground);
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border, transparent);
  border-radius: 4px;
  font-family: inherit;
  font-size: inherit;
  outline: none;
}

#search:focus { border-color: var(--vscode-focusBorder); }
#search::placeholder { color: var(--vscode-input-placeholderForeground); }

.primary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  color: var(--vscode-button-foreground);
  background: var(--vscode-button-background);
  border: none;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.primary:hover { background: var(--vscode-button-hoverBackground); }
.primary svg { width: 14px; height: 14px; stroke: currentColor; stroke-width: 1.8; fill: none; stroke-linecap: round; }

#list { padding: 6px; }

.group { margin-bottom: 2px; }

.group-head {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 6px;
  border-radius: 4px;
  cursor: pointer;
  user-select: none;
  color: var(--vscode-descriptionForeground);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.group-head:hover { background: var(--vscode-list-hoverBackground); }
.group-head .chevron { flex: 0 0 auto; transition: transform 0.12s ease; }
.group-head.collapsed .chevron { transform: rotate(-90deg); }
.group-head .count { margin-left: auto; font-weight: 500; opacity: 0.8; }
.group-head .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* The implicit bucket is labelled but not interactive: it cannot be renamed or
   deleted, so it gets no hover affordance beyond the collapse behaviour. */
.group-head.default .name { font-style: italic; }

/* Reordering feedback.

   The insertion line is painted over the list instead of inserted into it. An
   element that occupies space pushes the rows below it down on every pointermove,
   which changes what the pointer is over and with it the slot — the indicator ends
   up chasing itself between two positions. Overlaying keeps every row exactly
   where the press found it, so one pointer position always resolves to one slot. */
.card-block { position: relative; }
.drop-line {
  position: fixed;
  height: 2px;
  border-radius: 1px;
  background: var(--vscode-focusBorder);
  pointer-events: none;
  z-index: 10;
}

/* The dragged card is dimmed but stays in place: it is the reference the other
   cards are measured against, and hiding it would let the list jump under the
   pointer. */
.dragging {
  opacity: 0.45;
  transition: opacity 90ms ease;
}

/* A collapsed group cannot show a line between rows, so its header takes a ring
   instead — the drop appends to that group. */
.group.drop-into > .group-head {
  background: var(--vscode-list-dropBackground, var(--vscode-list-hoverBackground));
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px var(--vscode-focusBorder);
}

/* While a card is being dragged, text selection would fight the pointer. */
body.reordering { cursor: grabbing; user-select: none; }
body.reordering .card { cursor: grabbing; }
body.reordering .group-head { cursor: grabbing; }

.group-body { padding-left: 2px; }
.group.collapsed .group-body { display: none; }

/* An empty group still needs a visible body: it is the drop target that makes a
   freshly created group usable. */
.group-empty {
  padding: 4px 7px 6px 14px;
  color: var(--vscode-descriptionForeground);
  font-size: 11px;
  font-style: italic;
  opacity: 0.75;
}

.card {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 7px;
  margin-bottom: 1px;
  border-radius: 5px;
  cursor: pointer;
  user-select: none;
  outline: none;
}

.card:hover { background: var(--vscode-list-hoverBackground); }
.card:focus-visible { box-shadow: inset 0 0 0 1px var(--vscode-focusBorder); }
.card.current { background: var(--vscode-list-inactiveSelectionBackground); }
.card.missing { opacity: 0.6; }

/* An expanded card keeps its own surface while the worktrees below are visibly
   subordinate: without this the child rows sit on the same background as the
   card and the two read as one block. */
.card-block.expanded > .card { background: var(--vscode-list-hoverBackground); }

/* The badge doubles as the expand control for cards that have worktrees.
   Swapping the initials for a chevron alone was too subtle: nothing said the
   badge could be clicked until the pointer was already on it, and then the only
   change was the glyph. Three cues now cooperate:
     - a small corner wedge, always visible, marks the badge as expandable;
     - hover lifts the tile (scale + shadow + ring), so the whole block reads as
       a button rather than a label;
     - the glyph swaps to a chevron.
   The click target is the whole 30px tile, which is also why no extra column is
   needed and every badge lines up. */
.badge .badge-chevron { display: none; }

.badge.toggle {
  position: relative;
  overflow: hidden;
  cursor: pointer;
  transition: transform 100ms ease, box-shadow 100ms ease;
}

/* Corner wedge: the always-on hint that this tile opens something. White rather
   than currentColor because the badge's text colour is white already and the
   wedge sits on the project's own colour, which can be light. */
.badge.toggle::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  width: 0;
  height: 0;
  border-style: solid;
  border-width: 0 0 9px 9px;
  border-color: transparent transparent rgba(255, 255, 255, 0.9) transparent;
}

.card-block:hover .badge.toggle,
.badge.toggle:focus-visible {
  transform: scale(1.1);
  box-shadow: 0 2px 7px rgba(0, 0, 0, 0.55);
  outline: 2px solid var(--vscode-foreground);
  outline-offset: 1px;
}

.card-block:hover .badge.toggle::after,
.badge.toggle:focus-visible::after,
.card-block.expanded .badge.toggle::after { display: none; }

/* Expanded cards keep the ring, so an open list says so without hovering. */
.card-block.expanded .badge.toggle {
  outline: 2px solid var(--vscode-descriptionForeground);
  outline-offset: 1px;
}

/* While open the chevron stays put instead of falling back to the initials:
   an open card should look open even when the pointer leaves it. */
.card-block.expanded .badge.toggle .badge-text { display: none; }
.card-block.expanded .badge.toggle .badge-chevron { display: block; }

.card-block:hover .badge.toggle .badge-text,
.badge.toggle:focus-visible .badge-text { display: none; }

.card-block:hover .badge.toggle .badge-chevron,
.badge.toggle:focus-visible .badge-chevron { display: block; }

.badge-chevron { transition: transform 90ms ease; }
.card-block.expanded .badge-chevron { transform: rotate(90deg); }
/* The guide line sits under the middle of the badge (card padding 7 + half of
   the 30px badge), so the worktrees read as children of the card above rather
   than as rows that start further left than their parent. */
.wt-list {
  display: none;
  margin: -1px 0 4px 22px;
  padding-left: 10px;
  border-left: 1px solid var(--vscode-tree-indentGuidesStroke, rgba(128, 128, 128, 0.35));
}

.card-block.expanded .wt-list { display: block; }

.wt-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px 4px 6px;
  margin-bottom: 1px;
  border-radius: 4px;
  cursor: pointer;
  user-select: none;
  outline: none;
  font-size: 12px;
}

.wt-row:hover { background: var(--vscode-list-hoverBackground); }
.wt-row:focus-visible { box-shadow: inset 0 0 0 1px var(--vscode-focusBorder); }
.wt-row.current { background: var(--vscode-list-inactiveSelectionBackground); }
.wt-row.missing { opacity: 0.55; }

/* The label keeps its natural width so its tags sit directly after it, the way a
   card's do. Letting it fill the row pushed a lone DETACHED badge to the far edge,
   where it read as a separate column rather than as a note about this row. */
.wt-branch {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11.5px;
  color: var(--vscode-foreground);
}

.wt-branch.detached { color: var(--vscode-descriptionForeground); }

.tag.wt { color: var(--vscode-charts-blue, var(--vscode-terminal-ansiBlue, #3794ff)); }
.tag.muted { color: var(--vscode-descriptionForeground); }

.badge {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.2px;
  line-height: 1;
}

.card.missing .badge { background: var(--vscode-disabledForeground) !important; }

.text { flex: 1 1 auto; min-width: 0; }

.name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Tags carry no background of their own. A filled tag has to pick a foreground
   that works on the fill, and the theme only guarantees one pair of colours, so
   the safe shape is coloured text plus a matching hairline border. */
.tag {
  flex: 0 0 auto;
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid currentColor;
  font-size: 9px;
  font-weight: 700;
  line-height: 12px;
  letter-spacing: 0.4px;
  text-transform: uppercase;
}

.tag.open { color: var(--vscode-charts-green, var(--vscode-terminal-ansiGreen, #73c991)); }
.tag.warn { color: var(--vscode-editorWarning-foreground, #cca700); }

.path {
  margin-top: 2px;
  color: var(--vscode-descriptionForeground);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.more {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  color: var(--vscode-icon-foreground);
  background: transparent;
  border: none;
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  font-size: 14px;
  line-height: 1;
}

.card:hover .more { opacity: 1; }
.card:focus-within .more { opacity: 1; }
.more:hover { background: var(--vscode-toolbar-hoverBackground); }

.menu {
  position: fixed;
  z-index: 30;
  min-width: 200px;
  max-width: calc(100vw - 8px);
  padding: 4px;
  background: var(--vscode-menu-background, var(--vscode-sideBar-background));
  border: 1px solid var(--vscode-menu-border, var(--vscode-panel-border));
  border-radius: 5px;
  box-shadow: 0 4px 12px var(--vscode-widget-shadow);
}

.menu button {
  display: block;
  width: 100%;
  padding: 5px 9px;
  color: var(--vscode-menu-foreground, var(--vscode-foreground));
  background: transparent;
  border: none;
  border-radius: 3px;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.menu button:hover { background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground)); color: var(--vscode-menu-selectionForeground, inherit); }
.menu button.danger { color: var(--vscode-errorForeground, #f48771); }
.menu hr { height: 0; margin: 4px 2px; border: 0; border-top: 1px solid var(--vscode-menu-separatorBackground, var(--vscode-panel-border)); }
.menu .label { padding: 5px 9px 3px; color: var(--vscode-descriptionForeground); font-size: 10px; letter-spacing: 0.5px; }

.empty {
  margin: 24px 16px;
  color: var(--vscode-descriptionForeground);
  text-align: center;
  line-height: 1.6;
}
`;

// Runs inside the webview. Kept free of interpolation so a project name
// containing `</script>` or a template marker cannot break out of the tag.
const SCRIPT = `
const vscode = acquireVsCodeApi();

const list = document.getElementById("list");
const search = document.getElementById("search");
const empty = document.getElementById("empty");
const menu = document.getElementById("menu");
const addButton = document.getElementById("add-menu");
addButton.querySelector("span").textContent = STRINGS.add;
search.placeholder = STRINGS.searchPlaceholder;

let state = { groups: [], total: 0, hasWorkspace: false, worktreeCount: 0 };
const collapsed = new Set();

// Which projects have their worktree list open. Kept in the webview rather than
// in globalState: it is a view preference, and persisting it across windows would
// mean every window fights over one value.
const expandedWorktrees = new Set();

// Whether the open menu was opened by the add button. Clicking that button again
// has to close the menu rather than reposition it.
let menuOwner = null;

addButton.addEventListener("click", (event) => {
  event.stopPropagation();
  if (!menu.hidden && menuOwner === "add") {
    closeMenu();
    return;
  }
  const rect = addButton.getBoundingClientRect();
  showAddMenu(rect.right, rect.bottom + 2);
  menuOwner = "add";
});

search.addEventListener("input", render);

// Any click outside the menu closes it, including a click on empty sidebar space,
// on another card, or on the add button (handled above). Listening on the document
// in the capture phase means a handler that stops propagation elsewhere cannot
// keep a stale menu open.
document.addEventListener(
  "click",
  (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target)) return;
    if (addButton.contains(event.target)) return;
    closeMenu();
  },
  true,
);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!menu.hidden) {
      closeMenu();
      return;
    }
  }

  const cards = [...list.querySelectorAll(".card")];
  if (cards.length === 0) return;
  const index = cards.indexOf(document.activeElement);

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const next =
      event.key === "ArrowDown"
        ? Math.min(index + 1, cards.length - 1)
        : Math.max(index - 1, 0);
    cards[next]?.focus();
  } else if (event.key === "Enter" && index >= 0) {
    event.preventDefault();
    open(cards[index].dataset.path, "default");
  }
});

// A viewport resize (sidebar dragged wider, window resized) can leave a fixed
// menu mispositioned; closing is cheaper than recomputing the anchor.
window.addEventListener("resize", closeMenu);

window.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "state") {
    state = message.state;
    render();
  }
});

function open(path, mode, kind) {
  // "default" means the plain click. The host decides where it lands: an empty
  // window can take the project, a window with work in it gets a new one. The
  // webview does not second-guess that, because only the host sees the workspace.
  if (mode === "default") mode = "auto";
  vscode.postMessage({ type: kind === "worktree" ? "openWorktree" : "open", path, mode });
}

function render() {
  const query = search.value.trim().toLowerCase();

  // A project matches by its own name or path, or by any of its worktrees: typing
  // a branch name is the fastest way to reach a worktree, and a project that only
  // matched through one would otherwise be filtered out entirely.
  const matches = (project) =>
    query === "" ||
    project.name.toLowerCase().includes(query) ||
    project.path.toLowerCase().includes(query) ||
    (project.worktrees || []).some(
      (worktree) =>
        worktree.label.toLowerCase().includes(query) ||
        worktree.path.toLowerCase().includes(query),
    );

  // While searching, only the worktrees that matched are shown, and their list is
  // forced open: hiding the matched row behind a collapsed toggle would make the
  // search look broken.
  const visibleWorktrees = (project) => {
    const all = project.worktrees || [];
    if (query === "") return all;
    return all.filter(
      (worktree) =>
        worktree.label.toLowerCase().includes(query) ||
        worktree.path.toLowerCase().includes(query),
    );
  };

  list.textContent = "";

  let shown = 0;
  for (const group of state.groups) {
    const projects = group.projects.filter(matches);
    // A search hides groups with no matches, but an empty group is still shown
    // when not searching: it is a drop target.
    if (query !== "" && projects.length === 0) continue;
    shown += projects.length;

    const section = document.createElement("div");
    section.className = "group";
    const isCollapsed = collapsed.has(group.name) && query === "";
    if (isCollapsed) section.classList.add("collapsed");

    // Every group gets a header, including the ungrouped bucket: without one its
    // cards run straight on from the group above and read as members of it.
    section.appendChild(buildGroupHead(group, projects.length, isCollapsed));
    section.dataset.group = group.name;

    const body = document.createElement("div");
    body.className = "group-body";
    for (const project of projects) {
      body.appendChild(buildCard(project, visibleWorktrees(project), query !== ""));
    }
    if (projects.length === 0 && query === "") {
      const hint = document.createElement("div");
      hint.className = "group-empty";
      hint.textContent = STRINGS.groupEmpty;
      body.appendChild(hint);
    }
    section.appendChild(body);
    list.appendChild(section);
  }

  list.dataset.filtering = query === "" ? "0" : "1";

  if (shown === 0 && state.total > 0) {
    empty.hidden = false;
    empty.textContent = STRINGS.emptyNoMatch;
    return;
  }
  if (state.total === 0) {
    empty.hidden = false;
    empty.textContent = STRINGS.emptyNoProjects;
    return;
  }
  empty.hidden = true;
}

/**
 * Pointer-driven reordering.
 *
 * The HTML5 drag-and-drop API was tried first and replaced wholesale, because it
 * fails in ways that tuning cannot fix:
 *
 * - dragover fires a handful of times per second at best, so the indicator and
 *   the pointer drift apart and the drop lands somewhere the user did not aim at.
 * - There is no drop event when the pointer leaves the webview, when the gesture
 *   is cancelled, or when dragstart fired but nothing followed — the list then
 *   keeps its dragged styling, and a faded card reads as a missing one.
 * - The drag image is a static screenshot taken before any indicator exists, so
 *   nothing on screen shows where the card will land.
 *
 * A pointer gesture is explicit: a press becomes a drag only after the pointer
 * travels a few pixels, every move recomputes the insertion slot, and release
 * reads the slot recorded during the last move instead of recomputing it. What is
 * drawn and what is saved therefore cannot disagree.
 *
 * The dragged element never moves during the gesture. Nothing but the insertion
 * line changes, so the boxes the slot is computed from stay put and one pointer
 * position always maps to one slot — no oscillation between two neighbours, which
 * is what made the drag-and-drop version feel like it fought the pointer.
 */
function installDragController() {
  /** The press in progress, before it has travelled far enough to be a drag. */
  let press = null;
  /** The drag in progress, once the threshold has been passed. */
  let drag = null;
  let indicator = null;
  /** Set for the one click that follows a drag; see onPointerUp. */
  let swallowClick = false;

  const THRESHOLD = 4;

  const dropLine = () => {
    if (!indicator) {
      indicator = document.createElement("div");
      indicator.className = "drop-line";
      indicator.setAttribute("aria-hidden", "true");
    }
    return indicator;
  };

  const removeLine = () => {
    if (indicator) {
      indicator.remove();
      indicator = null;
    }
  };

  const clearHighlights = () => {
    for (const element of list.querySelectorAll(".dragging, .drop-into")) {
      element.classList.remove("dragging", "drop-into");
    }
  };

  const end = () => {
    press = null;
    drag = null;
    removeLine();
    document.body.classList.remove("reordering");
    clearHighlights();
  };

  /** The rows a dragged card is ordered against, in document order. */
  const rowsOf = (section) =>
    [...section.querySelectorAll(":scope > .group-body > .card-block")].filter(
      (entry) => entry !== drag.node,
    );

  const sectionsOf = () =>
    [...list.querySelectorAll(":scope > .group")].filter(
      (entry) => entry !== drag.node && entry.dataset.group !== "",
    );

  const slotFor = (siblings, y) => {
    for (const [index, entry] of siblings.entries()) {
      const box = entry.getBoundingClientRect();
      if (y < box.top + box.height / 2) return index;
    }
    return siblings.length;
  };

  /**
   * Draws the insertion line at the boundary the slot describes.
   *
   * The line is positioned from the neighbouring rows' boxes rather than inserted
   * among them, so it never changes the layout it is describing.
   */
  const showLine = (container, siblings, slot) => {
    const line = dropLine();
    if (!line.isConnected) document.body.appendChild(line);

    const before = siblings[slot];
    const after = siblings[slot - 1];
    const reference = before || after;
    if (!reference) {
      line.style.display = "none";
      return;
    }
    line.style.display = "";

    // Placed on the boundary: the top edge of the row the card would land above,
    // or the bottom edge of the last row when appending.
    const box = reference.getBoundingClientRect();
    const y = before ? box.top : box.bottom;
    const horizontal = container.getBoundingClientRect();
    line.style.left = horizontal.left + 4 + "px";
    line.style.width = Math.max(0, horizontal.width - 8) + "px";
    line.style.top = y - 1 + "px";
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    // Search results are a filtered view of the list: an index taken from it
    // would not mean the same thing to the host, so reordering waits until the
    // filter is cleared.
    if (search.value.trim() !== "") return;

    const card = event.target.closest(".card");
    const head = event.target.closest(".group-head");
    const source = card || head;
    if (!source) return;
    // The badge folds the worktrees out and the menu button opens a menu; a
    // press on either is a click, never the start of a reorder.
    if (event.target.closest(".badge.toggle, .more")) return;
    // The ungrouped bucket always renders last, so it has no order to change.
    if (head && head.closest(".group").classList.contains("default")) return;

    press = {
      source,
      kind: card ? "project" : "group",
      value: card ? card.dataset.path : head.closest(".group").dataset.group,
      x: event.clientX,
      y: event.clientY,
    };

    // Attached on the press, not once the drag starts: the move that passes the
    // threshold is the same move that has to start the drag, so the listener must
    // already be there to see it.
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  };

  const start = () => {
    const node =
      press.kind === "project"
        ? press.source.closest(".card-block")
        : press.source.closest(".group");
    drag = { ...press, node, slot: null, container: null };
    node.classList.add("dragging");
    document.body.classList.add("reordering");
    closeMenu();
  };

  const onPointerMove = (event) => {
    if (!drag) {
      if (!press) return;
      // A button released outside the webview never delivers its pointerup, so a
      // move with no buttons pressed has to disarm the pending press.
      if (event.buttons === 0) {
        press = null;
        return;
      }
      if (Math.abs(event.clientX - press.x) + Math.abs(event.clientY - press.y) < THRESHOLD) {
        return;
      }
      start();
    }

    // Autoscroll near either edge: the sidebar is often taller than the window,
    // and reaching a card out of view must not require letting go first.
    const margin = 24;
    if (event.clientY < margin) window.scrollBy(0, -14);
    else if (event.clientY > window.innerHeight - margin) window.scrollBy(0, 14);

    const under = document.elementFromPoint(event.clientX, event.clientY);
    const section = under && under.closest(".group");
    if (!section) {
      // Outside any group: no slot, so releasing here is a no-op instead of a
      // move to some fallback position the user never aimed at.
      drag.slot = null;
      drag.container = null;
      removeLine();
      for (const element of list.querySelectorAll(".drop-into")) {
        element.classList.remove("drop-into");
      }
      return;
    }

    if (drag.kind === "group") {
      const siblings = sectionsOf();
      drag.container = list;
      drag.slot = slotFor(siblings, event.clientY);
      showLine(list, siblings, drag.slot);
      return;
    }

    for (const element of list.querySelectorAll(".drop-into")) {
      element.classList.remove("drop-into");
    }

    if (section.classList.contains("collapsed")) {
      // A collapsed group has no rows to aim between, so the header itself is the
      // target and the card goes to the end of that group.
      drag.container = section;
      drag.slot = rowsOf(section).length;
      removeLine();
      section.classList.add("drop-into");
      return;
    }

    const siblings = rowsOf(section);
    drag.container = section;
    drag.slot = slotFor(siblings, event.clientY);
    showLine(section, siblings, drag.slot);
  };

  const onPointerUp = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);

    const finished = drag;
    const wasDrag = finished !== null;
    const dropped = Boolean(finished && finished.container && finished.slot !== null);
    end();

    if (wasDrag) {
      // A drag that starts and ends on the same card still produces a click once
      // the button comes up. Without this the card would open the project the
      // moment the user finished nudging it, which is the opposite of what a
      // reorder means. The flag is consumed by the next click, whenever it comes.
      swallowClick = true;
      setTimeout(() => {
        swallowClick = false;
      }, 0);
    }

    if (!dropped) return;

    if (finished.kind === "group") {
      vscode.postMessage({ type: "moveGroup", group: finished.value, index: finished.slot });
      return;
    }

    // The slot counts only that group's rows with the dragged card excluded, which
    // is exactly the index it should occupy once removed and reinserted.
    vscode.postMessage({
      type: "moveProject",
      path: finished.value,
      group: finished.container.dataset.group,
      index: finished.slot,
    });
  };

  list.addEventListener("pointerdown", onPointerDown);
  // Capture phase so the card's own click handler — which opens the project —
  // never sees the click that a finished drag leaves behind.
  list.addEventListener(
    "click",
    (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    },
    true,
  );
  // A blur (window switched away, devtools opened) delivers no pointerup, so the
  // gesture is abandoned here rather than left half-finished on screen.
  window.addEventListener("blur", end);
}

function buildGroupHead(group, count, isCollapsed) {
  const head = document.createElement("div");
  head.className = "group-head";
  if (isCollapsed) head.classList.add("collapsed");
  if (group.isDefault) head.classList.add("default");
  head.dataset.reorder = group.isDefault ? "none" : "group";

  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("class", "chevron");
  chevron.setAttribute("viewBox", "0 0 16 16");
  chevron.setAttribute("width", "11");
  chevron.setAttribute("height", "11");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
  arrow.setAttribute("d", "M4 6l4 4 4-4");
  arrow.setAttribute("stroke", "currentColor");
  arrow.setAttribute("stroke-width", "1.6");
  arrow.setAttribute("fill", "none");
  arrow.setAttribute("stroke-linecap", "round");
  chevron.appendChild(arrow);

  const label = document.createElement("span");
  label.className = "name";
  label.textContent = group.isDefault ? STRINGS.groupUngrouped : group.name;

  const counter = document.createElement("span");
  counter.className = "count";
  counter.textContent = String(count);

  head.append(chevron, label, counter);

  head.addEventListener("click", () => {
    if (collapsed.has(group.name)) collapsed.delete(group.name);
    else collapsed.add(group.name);
    render();
  });

  head.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    // The ungrouped bucket is implicit; there is nothing to rename or delete.
    if (group.isDefault) return;
    showGroupMenu(group.name, event.clientX, event.clientY);
  });

  // The ungrouped bucket always renders last, so it is not draggable; the others
  // reorder by dragging the header. The gesture itself is handled by the one
  // pointer controller bound to the list.
  if (!group.isDefault) {
    head.dataset.reorder = "group";
  }

  return head;
}

function buildCard(project, worktrees, forceExpanded) {
  const card = document.createElement("div");
  card.className = "card";
  card.dataset.path = project.path;
  card.dataset.reorder = "project";
  card.tabIndex = 0;
  card.setAttribute("role", "option");
  card.setAttribute("aria-selected", project.current ? "true" : "false");
  if (project.current) card.classList.add("current");
  if (!project.exists) card.classList.add("missing");
  card.title = project.path;

  const hasWorktrees = worktrees.length > 0;

  const badge = document.createElement("div");
  badge.className = "badge";
  badge.style.background = project.color;

  const initials = document.createElement("span");
  initials.className = "badge-text";
  initials.textContent = project.initials;
  badge.appendChild(initials);

  if (hasWorktrees) {
    // The badge is the control: hover swaps the initials for a chevron and a
    // click folds the worktree list. Clicking elsewhere on the card still opens
    // the project, so the two actions stay separate without an extra row.
    badge.classList.add("toggle");
    badge.tabIndex = 0;
    badge.setAttribute("role", "button");
    badge.title = STRINGS.worktreeToggle;
    badge.setAttribute("aria-label", STRINGS.worktreeToggle);
    badge.appendChild(buildBadgeChevron());

    badge.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleWorktrees(project.path);
    });
    badge.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        toggleWorktrees(project.path);
      }
    });
    // The card's own menu is for the project; suppressing it here keeps a
    // right-click on the toggle from offering to remove the parent project.
    badge.addEventListener("contextmenu", (event) => event.stopPropagation());
  }

  const text = document.createElement("div");
  text.className = "text";

  const name = document.createElement("div");
  name.className = "name";
  name.appendChild(document.createTextNode(project.name));
  if (project.current) name.appendChild(tag(STRINGS.tagOpen, "open"));
  if (!project.exists) name.appendChild(tag(STRINGS.tagMissing, "warn"));
  if (project.isWorktree) name.appendChild(tag(STRINGS.tagWorktree, "wt"));

  const path = document.createElement("div");
  path.className = "path";
  path.textContent = project.path;

  text.append(name, path);

  const more = document.createElement("button");
  more.className = "more";
  more.type = "button";
  more.textContent = "⋯";
  more.title = STRINGS.moreActions;
  more.setAttribute("aria-label", STRINGS.moreActionsFor.replace("\\u0000", project.name));
  more.addEventListener("click", (event) => {
    event.stopPropagation();
    const rect = more.getBoundingClientRect();
    showProjectMenu(project, rect.right, rect.bottom + 2);
    menuOwner = "card";
  });

  card.addEventListener("click", () => open(project.path, "default"));

  // Middle click opens a new window, matching the editor tab convention.
  card.addEventListener("auxclick", (event) => {
    if (event.button === 1) {
      event.preventDefault();
      open(project.path, "new");
    }
  });

  card.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    showProjectMenu(project, event.clientX, event.clientY);
    menuOwner = "card";
  });

  card.append(badge, text, more);

  // Every project gets the wrapper, with or without worktrees. Returning the
  // bare card for the common case made the block a shape that only half the
  // list had, and every hit test written against it silently skipped the rest.
  const wrapper = document.createElement("div");
  wrapper.className = "card-block";
  wrapper.dataset.path = project.path;
  wrapper.appendChild(card);

  if (hasWorktrees) {
    wrapper.appendChild(buildWorktreeList(project, worktrees));
  }
  if (forceExpanded || expandedWorktrees.has(project.path)) {
    wrapper.classList.add("expanded");
    card.setAttribute("aria-expanded", "true");
  }
  return wrapper;
}

/** The chevron shown inside a badge that doubles as the expand control. */
function buildBadgeChevron() {
  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("class", "badge-chevron");
  chevron.setAttribute("viewBox", "0 0 16 16");
  chevron.setAttribute("width", "13");
  chevron.setAttribute("height", "13");
  chevron.setAttribute("aria-hidden", "true");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
  arrow.setAttribute("d", "M6 3.5l4.5 4.5L6 12.5");
  arrow.setAttribute("stroke", "currentColor");
  arrow.setAttribute("stroke-width", "2");
  arrow.setAttribute("fill", "none");
  arrow.setAttribute("stroke-linecap", "round");
  arrow.setAttribute("stroke-linejoin", "round");
  chevron.appendChild(arrow);
  return chevron;
}

/** Opens or closes one project's worktree list, in place. */
function toggleWorktrees(path) {
  const block = [...document.querySelectorAll(".card-block")]
    .find((entry) => entry.dataset.path === path);
  if (!block) return;

  const nowExpanded = !expandedWorktrees.has(path);
  if (nowExpanded) expandedWorktrees.add(path);
  else expandedWorktrees.delete(path);

  block.classList.toggle("expanded", nowExpanded);
  block.querySelector(".card")?.setAttribute("aria-expanded", nowExpanded ? "true" : "false");
}

function buildWorktreeList(project, worktrees) {
  const list = document.createElement("div");
  list.className = "wt-list";
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", STRINGS.worktreeListLabel.replace("\\u0000", project.name));

  for (const worktree of worktrees) {
    list.appendChild(buildWorktreeRow(worktree));
  }
  return list;
}

function buildWorktreeRow(worktree) {
  const row = document.createElement("div");
  row.className = "wt-row";
  row.tabIndex = 0;
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", worktree.current ? "true" : "false");
  row.dataset.path = worktree.path;
  row.title = worktree.path;
  if (worktree.current) row.classList.add("current");
  if (!worktree.exists) row.classList.add("missing");

  const branch = document.createElement("span");
  branch.className = "wt-branch";
  branch.textContent = worktree.label;
  if (worktree.detached) branch.classList.add("detached");

  row.appendChild(branch);

  if (worktree.detached) {
    row.appendChild(tag(STRINGS.worktreeDetached, "muted"));
  }
  if (worktree.current) row.appendChild(tag(STRINGS.tagOpen, "open"));
  if (!worktree.exists) row.appendChild(tag(STRINGS.worktreeMissing, "warn"));

  row.addEventListener("click", () => open(worktree.path, "default", "worktree"));
  row.addEventListener("auxclick", (event) => {
    if (event.button === 1) {
      event.preventDefault();
      open(worktree.path, "new", "worktree");
    }
  });
  row.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    showWorktreeMenu(worktree, event.clientX, event.clientY);
    menuOwner = "card";
  });
  row.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open(worktree.path, "default", "worktree");
    }
  });

  return row;
}

function tag(label, extra) {
  const element = document.createElement("span");
  element.className = "tag " + extra;
  element.textContent = label;
  return element;
}

function menuItem(host, label, action, className) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (className) button.className = className;
  button.addEventListener("click", () => {
    closeMenu();
    action();
  });
  host.appendChild(button);
}

function separator(host) {
  host.appendChild(document.createElement("hr"));
}

function caption(host, text) {
  const element = document.createElement("div");
  element.className = "label";
  element.textContent = text;
  host.appendChild(element);
}

function showProjectMenu(project, x, y) {
  menu.textContent = "";

  if (!project.exists) {
    menuItem(menu, STRINGS.remove, () =>
      vscode.postMessage({ type: "remove", path: project.path }), "danger");
    revealMenu(x, y);
    return;
  }

  menuItem(menu, STRINGS.openCurrent, () => open(project.path, "current"));
  menuItem(menu, STRINGS.openNew, () => open(project.path, "new"));
  separator(menu);
  menuItem(menu, STRINGS.moveToGroup, () =>
    vscode.postMessage({ type: "moveToGroup", path: project.path }));
  menuItem(menu, STRINGS.reveal, () =>
    vscode.postMessage({ type: "reveal", path: project.path }));
  separator(menu);
  menuItem(menu, STRINGS.remove, () =>
    vscode.postMessage({ type: "remove", path: project.path }), "danger");

  revealMenu(x, y);
}

function showWorktreeMenu(worktree, x, y) {
  menu.textContent = "";
  caption(menu, worktree.label);

  if (worktree.exists) {
    menuItem(menu, STRINGS.openCurrent, () => open(worktree.path, "current", "worktree"));
    menuItem(menu, STRINGS.openNew, () => open(worktree.path, "new", "worktree"));
    separator(menu);
    menuItem(menu, STRINGS.reveal, () =>
      vscode.postMessage({ type: "reveal", path: worktree.path }));
  }

  // No "remove" entry: a worktree is not a pinned project, so the list holds
  // nothing to remove. Deleting it is git's job (worktree remove).
  revealMenu(x, y);
}

function showGroupMenu(group, x, y) {
  menu.textContent = "";
  caption(menu, group);
  menuItem(menu, STRINGS.renameGroup, () =>
    vscode.postMessage({ type: "renameGroup", group }));
  menuItem(menu, STRINGS.deleteGroup, () =>
    vscode.postMessage({ type: "deleteGroup", group }), "danger");
  revealMenu(x, y);
}

function showAddMenu(x, y) {
  menu.textContent = "";
  menuItem(menu, STRINGS.addFolder, () => vscode.postMessage({ type: "add" }));
  menuItem(menu, STRINGS.addCurrent, () => vscode.postMessage({ type: "addCurrent" }));
  separator(menu);
  menuItem(menu, STRINGS.pickAndOpenCurrent, () =>
    vscode.postMessage({ type: "pickAndOpen", mode: "current" }));
  menuItem(menu, STRINGS.pickAndOpenNew, () =>
    vscode.postMessage({ type: "pickAndOpen", mode: "new" }));
  separator(menu);
  menuItem(menu, STRINGS.newGroup, () => vscode.postMessage({ type: "newGroup" }));
  revealMenu(x, y);
}

function revealMenu(x, y) {
  menu.hidden = false;

  // x/y is the anchor point. A menu opened from a right-edge control (the add
  // button, the \\u22ef button on a wide card) grows leftwards from it; one opened
  // by a right-click at the cursor grows rightwards. Either way the result is
  // clamped into the viewport so it is never cut off.
  const box = menu.getBoundingClientRect();
  const left = x + box.width > window.innerWidth - 4 ? x - box.width : x;
  const top = Math.min(y, window.innerHeight - box.height - 4);

  menu.style.left = Math.max(4, Math.min(left, window.innerWidth - box.width - 4)) + "px";
  menu.style.top = Math.max(4, top) + "px";

  menu.querySelector("button")?.focus();
}

function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  menuOwner = null;
}

installDragController();
render();
vscode.postMessage({ type: "ready" });
`;
