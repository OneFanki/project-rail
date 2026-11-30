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
      void this.handle(message);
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
        await this.deps.moveProject(message.path, message.group, message.before);
        break;
      case "moveGroup":
        await this.deps.moveGroup(message.group, message.before);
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
      worktreeExpand: vscode.l10n.t("Show worktrees"),
      worktreeCollapse: vscode.l10n.t("Hide worktrees"),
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
  worktreeExpand: string;
  worktreeCollapse: string;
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
  moveProject(path: string, group: string, before: string): Promise<void>;
  moveGroup(group: string, before: string): Promise<void>;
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

/* Drop feedback. A group being dragged over gets a line above or below it when
   the drop would reorder, and a left bar when the pointer is over its body (which
   means "put the project at the end of this group"). */
.group.drag-over[data-drop-position="before"]::before,
.group.drag-over[data-drop-position="after"]::after {
  content: "";
  position: absolute;
  left: 6px;
  right: 6px;
  height: 2px;
  border-radius: 1px;
  background: var(--vscode-focusBorder);
  pointer-events: none;
  z-index: 2;
}
.group { position: relative; }
.group.drag-over[data-drop-position="before"]::before { top: 0; }
.group.drag-over[data-drop-position="after"]::after { bottom: 0; }
.group.drag-over[data-drop-position="end"] { box-shadow: inset 2px 0 0 var(--vscode-focusBorder); }

/* Insert line between two cards, drawn on the card the pointer is over. */
.card-block { position: relative; }
.card-block.dragging { opacity: 0.4; }
.group-head.dragging { opacity: 0.4; }

.card-block::before,
.card-block::after {
  content: "";
  position: absolute;
  left: 4px;
  right: 4px;
  height: 2px;
  border-radius: 1px;
  background: var(--vscode-focusBorder);
  opacity: 0;
  pointer-events: none;
  z-index: 2;
}
.card-block.drop-above::before { opacity: 1; top: -1px; }
.card-block.drop-below::after { opacity: 1; bottom: -1px; }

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
.card.dragging { opacity: 0.4; }

/* An expanded card keeps its own surface while the worktrees below are visibly
   subordinate: without this the child rows sit on the same background as the
   card and the two read as one block. */
.card-block.expanded > .card { background: var(--vscode-list-hoverBackground); }

/* The expander column holds the worktree toggle and the badge stacked, so a card
   with worktrees lines its name up with a card that has none. */
/* The gutter is reserved on every card, whether or not the project has
   worktrees. Without it, cards with a toggle start further right than cards
   without one, and the badges stop lining up — which reads as a nesting bug
   rather than a feature. */
.lead {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 5px;
}

.wt-gutter {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  /* Wide enough for the chevron plus two digits; see .wt-count. */
  width: 24px;
}

/* Arrow and count share the gutter. The count is right-aligned so "5" and "10"
   both end at the same x, and the arrow to their left never shifts. */
.wt-toggle {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 1px;
  width: 100%;
  padding: 2px 1px;
  border: none;
  border-radius: 3px;
  background: none;
  color: var(--vscode-descriptionForeground);
  cursor: pointer;
  font-size: 10px;
  line-height: 1;
}

.wt-toggle:hover { background: var(--vscode-toolbar-hoverBackground); }
.wt-toggle:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
.wt-toggle svg { flex: 0 0 auto; opacity: 0.75; transition: transform 90ms ease; }
.card-block.expanded .wt-toggle svg { transform: rotate(90deg); }

.wt-count {
  min-width: 11px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  letter-spacing: 0;
}

/* The guide line sits under the badge column (card padding 7 + gutter 24 + gap 5),
   so the worktrees read as children of the card above rather than as rows that
   start further left than their parent. */
.wt-list {
  display: none;
  margin: -1px 0 4px 36px;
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

.wt-branch {
  flex: 1 1 auto;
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

    attachDropTarget(section, group.name);
  }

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

// Drag payloads carry a kind prefix so a dragged group cannot be mistaken for a
// project (and vice versa) when it lands on the other kind of target.
const DRAG_PROJECT = "project:";
const DRAG_GROUP = "group:";

function dragKind(payload) {
  if (payload.startsWith(DRAG_PROJECT)) return "project";
  if (payload.startsWith(DRAG_GROUP)) return "group";
  return "";
}

function dragValue(payload) {
  const colon = payload.indexOf(":");
  return colon === -1 ? "" : payload.slice(colon + 1);
}

/**
 * Makes a group section accept drops.
 *
 * Dropping below the last card appends to the group; dropping on a card inserts
 * above or below it depending on which half of the card the pointer is over. The
 * destination always comes from the pointer, so nothing prompts.
 */
function attachDropTarget(section, groupName) {
  let depth = 0;
  let marked = null;

  const clearMark = () => {
    if (marked) {
      marked.classList.remove("drop-above", "drop-below");
      marked = null;
    }
    section.classList.remove("drag-over");
    section.dataset.dropPosition = "";
    section.dataset.dropTarget = "";
  };

  section.addEventListener("dragenter", (event) => {
    event.preventDefault();
    depth += 1;
  });

  section.addEventListener("dragover", (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    // The dragged element records its kind on <body>: dataTransfer contents are
    // unreadable during dragover on most platforms, so the payload itself cannot
    // be inspected until the drop.
    const kind = dragKind(document.body.dataset.dragging || "");
    const rect = section.getBoundingClientRect();

    if (kind === "group") {
      clearMark();
      section.classList.add("drag-over");
      section.dataset.dropPosition =
        event.clientY < rect.top + rect.height / 2 ? "before" : "after";
      return;
    }

    if (kind !== "project") return;

    const block = event.target.closest(".card-block");
    if (block && section.contains(block)) {
      if (marked !== block) {
        if (marked) marked.classList.remove("drop-above", "drop-below");
        marked = block;
      }
      const box = block.getBoundingClientRect();
      const above = event.clientY < box.top + box.height / 2;
      block.classList.toggle("drop-above", above);
      block.classList.toggle("drop-below", !above);
      section.dataset.dropPosition = above ? "above" : "below";
      section.dataset.dropTarget = block.dataset.path;
      return;
    }

    // Not over a card: drop goes to the end of this group.
    clearMark();
    section.classList.add("drag-over");
    section.dataset.dropPosition = "end";
    section.dataset.dropTarget = "";
  });

  section.addEventListener("dragleave", () => {
    depth -= 1;
    if (depth <= 0) {
      depth = 0;
      clearMark();
    }
  });

  section.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    depth = 0;

    const position = section.dataset.dropPosition;
    const target = section.dataset.dropTarget;
    clearMark();

    const payload = event.dataTransfer.getData("text/plain");
    const kind = dragKind(payload);
    const value = dragValue(payload);

    if (kind === "group") {
      // The protocol takes only "before", so an "after" drop becomes "before the
      // next group" — which is the same place.
      const names = state.groups.map((group) => group.name);
      const index = names.indexOf(groupName);
      const before =
        position === "before" ? groupName : index >= 0 ? (names[index + 1] ?? "") : "";
      if (value !== groupName) {
        vscode.postMessage({ type: "moveGroup", group: value, before });
      }
      return;
    }

    if (kind === "project") {
      // Dropping on the upper half of a card means "before that card"; the lower
      // half means "before the one after it", which is an append when it is last.
      let before = "";
      if (target) {
        const members = currentGroupProjects(groupName);
        const targetIndex = members.findIndex((project) => project.path === target);
        if (position === "above") {
          before = target;
        } else if (targetIndex >= 0) {
          before = members[targetIndex + 1] ? members[targetIndex + 1].path : "";
        }
      }
      if (value !== before) {
        vscode.postMessage({ type: "moveProject", path: value, group: groupName, before });
      }
    }
  });
}

/** Projects currently rendered in a group, in order. */
function currentGroupProjects(groupName) {
  const group = state.groups.find((entry) => entry.name === groupName);
  return group ? group.projects : [];
}

function buildGroupHead(group, count, isCollapsed) {
  const head = document.createElement("div");
  head.className = "group-head";
  if (isCollapsed) head.classList.add("collapsed");
  if (group.isDefault) head.classList.add("default");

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
  // reorder by dragging the header.
  if (!group.isDefault) {
    head.draggable = true;
    head.dataset.dragPayload = DRAG_GROUP + group.name;
    head.addEventListener("dragstart", (event) => {
      event.stopPropagation();
      event.dataTransfer.setData("text/plain", DRAG_GROUP + group.name);
      event.dataTransfer.effectAllowed = "move";
      document.body.dataset.dragging = DRAG_GROUP + group.name;
      head.classList.add("dragging");
      closeMenu();
    });
    head.addEventListener("dragend", () => {
      head.classList.remove("dragging");
      document.body.dataset.dragging = "";
    });
  }

  return head;
}

function buildCard(project, worktrees, forceExpanded) {
  const card = document.createElement("div");
  card.className = "card";
  card.dataset.path = project.path;
  // Read by the drop target during dragover, where dataTransfer.getData returns
  // an empty string on most platforms.
  card.dataset.dragPayload = DRAG_PROJECT + project.path;
  card.tabIndex = 0;
  card.setAttribute("role", "option");
  card.setAttribute("aria-selected", project.current ? "true" : "false");
  card.draggable = true;
  if (project.current) card.classList.add("current");
  if (!project.exists) card.classList.add("missing");
  card.title = project.path;

  const badge = document.createElement("div");
  badge.className = "badge";
  badge.style.background = project.color;
  badge.textContent = project.initials;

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
  more.textContent = "\\u22ef";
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

  card.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", DRAG_PROJECT + project.path);
    event.dataTransfer.effectAllowed = "move";
    // Readable during dragover, unlike the dataTransfer payload, which lets the
    // drop target show the right indicator before the drop happens.
    document.body.dataset.dragging = DRAG_PROJECT + project.path;
    card.classList.add("dragging");
    closeMenu();
  });  card.addEventListener("dragend", () => {
    card.classList.remove("dragging");
    document.body.dataset.dragging = "";
  });

  const hasWorktrees = worktrees.length > 0;

  // The gutter is always there, even when empty: it is what keeps the badges of
  // projects with and without worktrees at the same x.
  const gutter = document.createElement("div");
  gutter.className = "wt-gutter";
  if (hasWorktrees) {
    gutter.appendChild(buildWorktreeToggle(project, worktrees.length));
  }

  const lead = document.createElement("div");
  lead.className = "lead";
  lead.appendChild(gutter);
  lead.appendChild(badge);

  card.append(lead, text, more);

  if (!hasWorktrees) {
    return card;
  }

  // A wrapper so the card and its worktrees can be laid out as one block while
  // the card itself keeps its rounded corners and hover state.
  const wrapper = document.createElement("div");
  wrapper.className = "card-block";
  wrapper.dataset.path = project.path;
  wrapper.appendChild(card);
  wrapper.appendChild(buildWorktreeList(project, worktrees));

  if (forceExpanded || expandedWorktrees.has(project.path)) {
    wrapper.classList.add("expanded");
    card.setAttribute("aria-expanded", "true");
  }
  return wrapper;
}

function buildWorktreeToggle(project, count) {
  const button = document.createElement("button");
  button.className = "wt-toggle";
  button.type = "button";
  button.title = count + " \\u2014 " + STRINGS.worktreeExpand;
  button.setAttribute("aria-label", STRINGS.worktreeExpand);
  button.setAttribute("aria-expanded", expandedWorktrees.has(project.path) ? "true" : "false");

  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("viewBox", "0 0 16 16");
  chevron.setAttribute("width", "10");
  chevron.setAttribute("height", "10");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
  arrow.setAttribute("d", "M6 4l4 4-4 4");
  arrow.setAttribute("stroke", "currentColor");
  arrow.setAttribute("stroke-width", "1.6");
  arrow.setAttribute("fill", "none");
  arrow.setAttribute("stroke-linecap", "round");
  chevron.appendChild(arrow);
  button.appendChild(chevron);

  const badge = document.createElement("span");
  badge.className = "wt-count";
  // Past two digits the gutter would have to grow, which would move every badge
  // in the list; "99+" keeps the column fixed.
  badge.textContent = count > 99 ? "99+" : String(count);
  button.appendChild(badge);

  button.addEventListener("click", (event) => {
    event.stopPropagation();
    const wrapper = button.closest(".card-block");
    const card = wrapper.querySelector(".card");
    const nowExpanded = !expandedWorktrees.has(project.path);
    if (nowExpanded) expandedWorktrees.add(project.path);
    else expandedWorktrees.delete(project.path);
    wrapper.classList.toggle("expanded", nowExpanded);
    card.setAttribute("aria-expanded", nowExpanded ? "true" : "false");
    button.setAttribute("aria-expanded", nowExpanded ? "true" : "false");
    button.title = count + " \\u2014 " +
      (nowExpanded ? STRINGS.worktreeCollapse : STRINGS.worktreeExpand);
  });

  return button;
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

render();
vscode.postMessage({ type: "ready" });
`;
