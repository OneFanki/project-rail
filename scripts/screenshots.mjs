// Renders the marketplace screenshots from the real webview markup, so the
// listing shows the actual UI rather than a mock-up that can drift from it.
//
// Output goes to docs/screenshots/, which is shipped inside the VSIX: the
// marketplace only renders README images that are HTTPS URLs or files packaged
// alongside the extension, and a relative path keeps the listing independent of
// any external image host.
//
// The sample data below is invented. Use neutral directories and made-up
// project names here — screenshots are published with the listing.
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

const ROOT = process.cwd();
const CHROME = process.env.CHROME_PATH || path.join(process.env.LOCALAPPDATA || "", "ms-playwright/chromium-1248/chrome-win64/chrome.exe");
const OUT = `${ROOT}/docs/screenshots`;

const provider = readFileSync(`${ROOT}/src/view/provider.ts`, "utf8");

function template(name) {
  const marker = `const ${name} = \``;
  const start = provider.indexOf(marker);
  if (start < 0) throw new Error(`missing ${name} in provider.ts`);
  const from = start + marker.length;
  let i = from;
  while (i < provider.length) {
    if (provider[i] === "\\") {
      i += 2;
      continue;
    }
    if (provider[i] === "`") break;
    i++;
  }
  return provider.slice(from, i);
}

const STYLES = template("STYLES");
const SCRIPT = template("SCRIPT");

const STRINGS = {
  searchPlaceholder: "Search projects",
  add: "Add",
  addFolder: "Add an existing folder...",
  addCurrent: "Save this folder as a project",
  pickAndOpenCurrent: "Open a folder as a project...",
  pickAndOpenNew: "Open a folder in a new window...",
  newGroup: "New group...",
  openCurrent: "Open in current window",
  openNew: "Open in new window",
  moveToGroup: "Move to group...",
  reveal: "Reveal in file explorer",
  remove: "Remove from list",
  renameGroup: "Rename group...",
  deleteGroup: "Delete group",
  moreActions: "More actions",
  moreActionsFor: "More actions for \u0000",
  projectsLabel: "Projects",
  dragHint: "Drag a project here to add it to this group",
  tagOpen: "OPEN",
  tagMissing: "MISSING",
  groupUngrouped: "Ungrouped",
  groupEmpty: "Empty",
  emptyNoProjects: "No projects yet.",
  emptyNoMatch: "No match.",
  tagWorktree: "WORKTREE",
  worktreeToggle: "Show or hide worktrees",
  worktreeDetached: "detached",
  worktreeMissing: "MISSING",
  worktreeListLabel: "Worktrees of \u0000",
};

// Sample data for the screenshots. Generic drive root, neutral parent
// directories, invented project names: the point is to show the shape of the UI
// - groups, an open marker, a missing entry, a project with its worktrees folded
// out - not any particular setup.
//
// Written in English because the listing is read worldwide and the screenshots
// are the first thing anyone sees; the extension itself follows the editor's
// display language.
const STATE = {
  groups: [
    {
      name: "Work",
      isDefault: false,
      projects: [
        {
          path: "D:\\Projects\\web-storefront",
          name: "web-storefront",
          initials: "WS",
          color: "#8b5cf6",
          exists: true,
          current: true,
          isWorktree: false,
          worktrees: [
            { path: "E:\\Worktrees\\feature-checkout", label: "feature/checkout", detached: false, exists: true, current: false },
            { path: "E:\\Worktrees\\hotfix-cart", label: "hotfix/cart-total", detached: false, exists: true, current: false },
            { path: "E:\\Worktrees\\review-pr-482", label: "4a1c9e2", detached: true, exists: true, current: false },
          ],
        },
        {
          path: "D:\\Projects\\admin-dashboard",
          name: "admin-dashboard",
          initials: "AD",
          color: "#a855f7",
          exists: true,
          current: false,
          isWorktree: false,
          worktrees: [
            { path: "E:\\Worktrees\\redesign-sidebar", label: "redesign/sidebar", detached: false, exists: true, current: false },
          ],
        },
        {
          path: "D:\\Projects\\data-service",
          name: "data-service",
          initials: "DS",
          color: "#d97706",
          exists: true,
          current: false,
          isWorktree: false,
          worktrees: [],
        },
      ],
    },
    {
      name: "Personal",
      isDefault: false,
      projects: [
        { path: "D:\\Sandbox\\notes-app", name: "notes-app", initials: "NA", color: "#3b82f6", exists: true, current: false, isWorktree: false, worktrees: [] },
        { path: "D:\\Sandbox\\photo-gallery", name: "photo-gallery", initials: "PG", color: "#0ea5e9", exists: true, current: false, isWorktree: false, worktrees: [] },
        { path: "D:\\Sandbox\\music-player", name: "music-player", initials: "MP", color: "#d946ef", exists: true, current: false, isWorktree: false, worktrees: [] },
      ],
    },
    {
      name: "",
      isDefault: true,
      projects: [
        { path: "D:\\Labs\\prototype-ui", name: "prototype-ui", initials: "PU", color: "#10b981", exists: true, current: false, isWorktree: false, worktrees: [] },
        { path: "D:\\Archive\\old-landing", name: "old-landing", initials: "OL", color: "#ef4444", exists: false, current: false, isWorktree: false, worktrees: [] },
      ],
    },
  ],
  total: 8,
  hasWorkspace: true,
  worktreeCount: 4,
};

const DARK = `
--vscode-foreground:#cccccc;--vscode-font-family:"Segoe UI",-apple-system,sans-serif;--vscode-font-size:13px;
--vscode-sideBar-background:#252526;--vscode-sideBarSectionHeader-border:#3c3c3c;
--vscode-input-foreground:#cccccc;--vscode-input-background:#3c3c3c;--vscode-input-border:#3c3c3c;
--vscode-input-placeholderForeground:#8b8b8b;--vscode-focusBorder:#007fd4;
--vscode-button-foreground:#ffffff;--vscode-button-background:#0e639c;--vscode-button-hoverBackground:#1177bb;
--vscode-list-hoverBackground:#2a2d2e;--vscode-list-inactiveSelectionBackground:#37373d;
--vscode-descriptionForeground:#8b8b8b;--vscode-badge-background:#4d4d4d;--vscode-badge-foreground:#ffffff;
--vscode-icon-foreground:#cccccc;--vscode-toolbar-hoverBackground:#5a5d5e;
--vscode-menu-background:#252526;--vscode-menu-border:#454545;--vscode-widget-shadow:rgba(0,0,0,.36);
--vscode-menu-foreground:#cccccc;--vscode-menu-selectionBackground:#094771;--vscode-menu-separatorBackground:#454545;
--vscode-errorForeground:#f48771;--vscode-panel-border:#3c3c3c;--vscode-disabledForeground:#6b6b6b;
--vscode-charts-green:#89d185;--vscode-editorWarning-foreground:#cca700;--vscode-list-dropBackground:#264f78;`;

function page(extra = "") {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>:root{${DARK}} body{width:340px;background:#252526}</style>
<style>${STYLES}</style></head><body>
<div class="top">
  <input id="search" type="search" autocomplete="off" spellcheck="false">
  <button id="add-menu" class="primary"><svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg><span></span></button>
</div>
<div id="list" role="list"></div>
<p id="empty" class="empty" hidden></p>
<div id="menu" class="menu" role="menu" hidden></div>
<script>const STRINGS = ${JSON.stringify(STRINGS).replace(/</g, "\\u003c")};
function acquireVsCodeApi(){return{postMessage:()=>{}}};${SCRIPT}</script>
<script>window.postMessage({type:"state",state:${JSON.stringify(STATE)}},"*");</script>
<script>${extra}</script></body></html>`;
}

mkdirSync(OUT, { recursive: true });

function shot(name, extra, height) {
  const file = `${ROOT}/.shot-${name}.html`;
  writeFileSync(file, page(extra));
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--default-background-color=00000000",
      "--window-size=340," + height,
      "--force-device-scale-factor=2",
      `--screenshot=${OUT}/${name}.png`,
      `file:///${file}`,
    ],
    { stdio: "ignore" },
  );
  unlinkSync(file);
  console.log("wrote docs/screenshots/" + name + ".png");
}

// The listing is the first thing anyone sees, so the screenshot shows the
// feature that sets this extension apart: a project with its git worktrees
// folded out. It is expanded by clicking the badge, which is what a user does —
// driving the real control keeps the picture honest about how it looks.
const EXPAND_WORKTREES = `
  // Deferred: the state arrives through postMessage, which is delivered after
  // the current script finishes, so the list is still empty right here.
  setTimeout(() => {
    const badge = document.querySelector(".badge.toggle");
    if (badge) badge.click();
  }, 100);
`;

shot("sidebar", EXPAND_WORKTREES, 640);
