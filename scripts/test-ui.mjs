// Drives the rendered sidebar in headless Chromium to verify the interactions
// that cannot be checked from a screenshot: menu dismissal, drag and drop, and
// the empty-group drop target.
import { execFileSync } from "node:child_process";
import * as path from "node:path";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = process.cwd();
const CHROME = process.env.CHROME_PATH || path.join(process.env.LOCALAPPDATA || "", "ms-playwright/chromium-1248/chrome-win64/chrome.exe");

const provider = readFileSync(`${ROOT}/src/view/provider.ts`, "utf8");

function template(name) {
  const marker = `const ${name} = \``;
  const start = provider.indexOf(marker);
  if (start < 0) throw new Error(`missing ${name}`);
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
  worktreeExpand: "Show worktrees",
  worktreeCollapse: "Hide worktrees",
  worktreeDetached: "detached",
  worktreeMissing: "MISSING",
  worktreeListLabel: "Worktrees of \u0000",
};

const STATE = {
  groups: [
    {
      name: "Work",
      isDefault: false,
      projects: [
        {
          path: "C:\\a\\one",
          name: "one",
          initials: "ON",
          color: "#8b5cf6",
          exists: true,
          current: false,
          isWorktree: false,
          worktrees: [
            { path: "C:\\a\\one-wt", label: "wt/feature", detached: false, exists: true, current: false },
            { path: "C:\\a\\one-detached", label: "a3d4c78", detached: true, exists: true, current: false },
          ],
        },
        { path: "C:\\a\\two", name: "two", initials: "TW", color: "#a855f7", exists: true, current: false, isWorktree: false, worktrees: [] },
      ],
    },
    {
      name: "EmptyGroup",
      isDefault: false,
      projects: [],
    },
    {
      name: "",
      isDefault: true,
      projects: [
        { path: "C:\\a\\three", name: "three", initials: "TH", color: "#0ea5e9", exists: true, current: false, isWorktree: true, worktrees: [] },
      ],
    },
  ],
  total: 3,
  hasWorkspace: true,
  worktreeCount: 2,
};

const theme = `
--vscode-foreground:#cccccc;--vscode-font-family:-apple-system,"Segoe UI",sans-serif;--vscode-font-size:13px;
--vscode-sideBar-background:#252526;--vscode-sideBarSectionHeader-border:#3c3c3c;
--vscode-input-foreground:#cccccc;--vscode-input-background:#3c3c3c;--vscode-input-border:#3c3c3c;
--vscode-input-placeholderForeground:#8b8b8b;--vscode-focusBorder:#007fd4;
--vscode-button-foreground:#fff;--vscode-button-background:#0e639c;--vscode-button-hoverBackground:#1177bb;
--vscode-list-hoverBackground:#2a2d2e;--vscode-list-inactiveSelectionBackground:#37373d;
--vscode-descriptionForeground:#8b8b8b;--vscode-badge-background:#4d4d4d;--vscode-badge-foreground:#fff;
--vscode-icon-foreground:#cccccc;--vscode-toolbar-hoverBackground:#5a5d5e;
--vscode-menu-background:#252526;--vscode-menu-border:#454545;--vscode-widget-shadow:rgba(0,0,0,.36);
--vscode-menu-foreground:#cccccc;--vscode-menu-selectionBackground:#094771;--vscode-menu-separatorBackground:#454545;
--vscode-errorForeground:#f48771;--vscode-panel-border:#3c3c3c;--vscode-disabledForeground:#6b6b6b;
--vscode-charts-green:#89d185;--vscode-editorWarning-foreground:#cca700;--vscode-list-dropBackground:#264f78;`;

// The harness records every postMessage the webview sends so drag/drop can be
// asserted on the protocol, not just on CSS classes.
const HARNESS = `
window.__messages = [];
const __origPost = window.__postMessage;
`;

function page(extra) {
  const stringsJson = JSON.stringify(STRINGS);
  const stateJson = JSON.stringify(STATE);
  return `<!doctype html><html><head><meta charset="utf-8">
<style>:root{${theme}} body{width:360px}</style><style>${STYLES}</style></head><body>
<div class="top">
  <input id="search" type="search" autocomplete="off">
  <button id="add-menu" class="primary"><svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg><span></span></button>
</div>
<div id="list" role="list"></div>
<p id="empty" class="empty" hidden></p>
<div id="menu" class="menu" role="menu" hidden></div>
<script>const STRINGS = ${stringsJson};window.__messages=[];
function acquireVsCodeApi(){return{postMessage:(m)=>window.__messages.push(m)}};${SCRIPT}</script>
<script>window.postMessage({type:"state",state:${stateJson}},"*");</script>
<script>${extra}</script></body></html>`;
}

function run(name, extra, size = "360,600") {
  const file = `${ROOT}/.t-${name}.html`;
  writeFileSync(file, page(extra));
  const out = execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--virtual-time-budget=1500",
      `--window-size=${size}`,
      "--dump-dom",
      `file:///${file}`,
    ],
    { encoding: "utf8" },
  );
  return out;
}

/** Runs a scenario and returns the JSON its script wrote into <title>. */
function scenario(name, body) {
  const extra = `
setTimeout(() => {
  const results = {};
  try { ${body} } catch (e) { results.error = String(e && e.stack || e); }
  const t = document.createElement("title");
  t.textContent = JSON.stringify(results);
  document.head.appendChild(t);
}, 120);`;
  const dom = run(name, extra);
  const match = dom.match(/<title>([^<]*)<\/title>/);
  if (!match) return { error: "no title emitted" };
  return JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
}

const results = {};

// 1. Add menu closes when clicking empty sidebar space.
results.closeOnOutsideClick = scenario(
  "outside",
  `
  document.getElementById("add-menu").click();
  results.opened = !document.getElementById("menu").hidden;
  document.body.dispatchEvent(new MouseEvent("click", {bubbles:true}));
  results.closed = document.getElementById("menu").hidden;
`,
);

// 2. Clicking the add button a second time closes the menu.
results.toggleAddButton = scenario(
  "toggle",
  `
  const btn = document.getElementById("add-menu");
  btn.click();
  results.afterFirst = !document.getElementById("menu").hidden;
  btn.click();
  results.afterSecond = document.getElementById("menu").hidden;
`,
);

// 3. Clicking a card closes the menu opened from the add button.
results.closeOnCardClick = scenario(
  "cardclick",
  `
  document.getElementById("add-menu").click();
  const card = document.querySelector(".card");
  card.dispatchEvent(new MouseEvent("click", {bubbles:true}));
  results.closed = document.getElementById("menu").hidden;
  results.sent = window.__messages.filter(m => m.type === "open").length;
`,
);

// 4. Every group renders a header, including the ungrouped bucket.
results.groupHeaders = scenario(
  "headers",
  `
  results.headers = [...document.querySelectorAll(".group-head .name")].map(e => e.textContent);
  results.emptyGroupShown = [...document.querySelectorAll(".group-head .name")]
    .some(e => e.textContent === "EmptyGroup");
  results.emptyHintShown = document.querySelectorAll(".group-empty").length;
`,
);

// 5. Dropping a project on an empty group appends it there.
results.dropOnEmptyGroup = scenario(
  "drop",
  `
  const emptySection = [...document.querySelectorAll(".group")]
    .find(s => s.dataset.group === "EmptyGroup");
  const dt = new DataTransfer();
  dt.setData("text/plain", "project:C:\\\\a\\\\one");
  document.body.dataset.dragging = "project:C:\\\\a\\\\one";
  emptySection.dispatchEvent(new DragEvent("drop", {bubbles:true, cancelable:true, dataTransfer: dt}));
  document.body.dataset.dragging = "";
  results.sent = window.__messages.filter(m => m.type === "moveProject");
`,
);

// 6. A collapsed group still accepts a drop (the body is display:none).
results.dropOnCollapsedGroup = scenario(
  "collapsed",
  `
  const before = [...document.querySelectorAll(".group")]
    .find(s => s.dataset.group === "EmptyGroup");
  before.querySelector(".group-head").click();
  // render() rebuilds the list, so re-query instead of reusing the old node.
  const after = [...document.querySelectorAll(".group")]
    .find(s => s.dataset.group === "EmptyGroup");
  results.collapsed = after.classList.contains("collapsed");
  const dt = new DataTransfer();
  dt.setData("text/plain", "project:C:\\\\a\\\\two");
  document.body.dataset.dragging = "project:C:\\\\a\\\\two";
  after.dispatchEvent(new DragEvent("drop", {bubbles:true, cancelable:true, dataTransfer: dt}));
  document.body.dataset.dragging = "";
  results.sent = window.__messages.filter(m => m.type === "moveProject").length;
`,
);

// 7. Dropping on the upper half of a card inserts above it.
results.dropAboveCard = scenario(
  "dropabove",
  `
  const target = [...document.querySelectorAll(".card-block")][1];
  const payload = "project:C:\\\\a\\\\one";
  const dt = new DataTransfer();
  dt.setData("text/plain", payload);
  document.body.dataset.dragging = payload;
  const box = target.getBoundingClientRect();
  const at = (y) => ({bubbles:true, cancelable:true, dataTransfer:dt, clientX:box.left + 20, clientY:y});
  const section = target.closest(".group");
  section.dispatchEvent(new DragEvent("dragover", at(box.top + 4)));
  section.dispatchEvent(new DragEvent("drop", at(box.top + 4)));
  document.body.dataset.dragging = "";
  const sent = window.__messages.filter(m => m.type === "moveProject")[0];
  results.before = sent && sent.before;
  results.group = sent && sent.group;
  results.targetPath = target.dataset.path;
`,
);

// 8. Dropping on the lower half of the last card appends (no anchor).
results.dropBelowLastCard = scenario(
  "dropbelow",
  `
  const blocks = [...document.querySelectorAll(".card-block")];
  const target = blocks[blocks.length - 1];
  const payload = "project:C:\\\\a\\\\one";
  const dt = new DataTransfer();
  dt.setData("text/plain", payload);
  document.body.dataset.dragging = payload;
  const box = target.getBoundingClientRect();
  const at = (y) => ({bubbles:true, cancelable:true, dataTransfer:dt, clientX:box.left + 20, clientY:y});
  const section = target.closest(".group");
  section.dispatchEvent(new DragEvent("dragover", at(box.bottom - 2)));
  section.dispatchEvent(new DragEvent("drop", at(box.bottom - 2)));
  document.body.dataset.dragging = "";
  const sent = window.__messages.filter(m => m.type === "moveProject")[0];
  results.before = sent && sent.before;
  results.appended = !!sent && sent.before === "";
`,
);

// 9. Dragging a group header reorders groups.
results.dragGroup = scenario(
  "draggroup",
  `
  const sections = [...document.querySelectorAll(".group")];
  const target = sections[0];
  const source = sections[1];
  const payload = "group:" + source.dataset.group;
  const dt = new DataTransfer();
  dt.setData("text/plain", payload);
  document.body.dataset.dragging = payload;
  const box = target.getBoundingClientRect();
  const at = (y) => ({bubbles:true, cancelable:true, dataTransfer:dt, clientX:box.left + 20, clientY:y});
  // Upper half of the first header means "before it".
  target.dispatchEvent(new DragEvent("dragover", at(box.top + 2)));
  target.dispatchEvent(new DragEvent("drop", at(box.top + 2)));
  document.body.dataset.dragging = "";
  const sent = window.__messages.filter(m => m.type === "moveGroup");
  results.count = sent.length;
  results.group = sent[0] && sent[0].group;
  results.before = sent[0] && sent[0].before;
  results.targetGroup = target.dataset.group;
`,
);

// 10. Badges sit at the same x whether or not a card has a worktree gutter.
results.alignment = scenario(
  "align",
  `
  const lefts = [...document.querySelectorAll(".card .badge")]
    .map((badge) => Math.round(badge.getBoundingClientRect().left));
  results.badgeLefts = [...new Set(lefts)];
  results.toggles = document.querySelectorAll(".badge.toggle").length;
  results.cards = document.querySelectorAll(".card").length;

  // The guide line should run down from the middle of the badge above it.
  document.querySelector(".badge.toggle").click();
  const badge = document.querySelector(".card .badge").getBoundingClientRect();
  const badgeLeft = Math.round(badge.left);
  const badgeMid = Math.round(badge.left + badge.width / 2);
  const guideLeft = Math.round(document.querySelector(".wt-list").getBoundingClientRect().left);
  const labelLeft = Math.round(document.querySelector(".wt-branch").getBoundingClientRect().left);
  results.badgeLeft = badgeLeft;
  results.badgeMid = badgeMid;
  results.guideLeft = guideLeft;
  results.labelLeft = labelLeft;
`,
);

// 11. Worktrees stay collapsed until the toggle is clicked, then expand.
results.worktreeToggle = scenario(
  "wttoggle",
  `
  const block = document.querySelector(".card-block");
  const badge = block.querySelector(".badge.toggle");
  results.collapsedByDefault = !block.classList.contains("expanded");
  results.listHidden = getComputedStyle(block.querySelector(".wt-list")).display === "none";

  // The corner wedge is what tells the user the badge is clickable before they
  // hover; it must be present in the resting state.
  results.wedge = getComputedStyle(badge, "::after").borderBottomWidth !== "0px";

  results.initialsVisible = getComputedStyle(badge.querySelector(".badge-text")).display !== "none";
  results.chevronHidden  = getComputedStyle(badge.querySelector(".badge-chevron")).display === "none";

  badge.click();
  results.expandedAfterClick = block.classList.contains("expanded");
  results.listShown = getComputedStyle(block.querySelector(".wt-list")).display !== "none";
  // An open card shows the chevron without needing the pointer on it.
  results.chevronShownWhenOpen = getComputedStyle(badge.querySelector(".badge-chevron")).display !== "none";
  results.initialsHiddenWhenOpen = getComputedStyle(badge.querySelector(".badge-text")).display === "none";
  // And keeps a ring so it reads as open at a glance.
  results.ringWhenOpen = getComputedStyle(badge).outlineStyle !== "none";

  badge.click();
  results.collapsedAgain = !block.classList.contains("expanded");
  results.initialsBack = getComputedStyle(badge.querySelector(".badge-text")).display !== "none";
`,
);

// 8. Clicking a worktree row asks the host to open the worktree, not the project.
results.worktreeClick = scenario(
  "wtclick",
  `
  document.querySelector(".card-block .badge.toggle").click();
  const row = document.querySelector(".wt-row");
  row.dispatchEvent(new MouseEvent("click", {bubbles:true}));
  const sent = window.__messages.filter(m => m.type === "openWorktree");
  results.count = sent.length;
  results.path = sent[0] && sent[0].path;
  results.mode = sent[0] && sent[0].mode;
`,
);

// 9. A plain click on a card sends "auto", so the host decides where it lands.
results.cardClickMode = scenario(
  "autmode",
  `
  document.querySelector(".card").dispatchEvent(new MouseEvent("click", {bubbles:true}));
  const sent = window.__messages.filter(m => m.type === "open");
  results.mode = sent[0] && sent[0].mode;
`,
);

// 10. Typing a branch name keeps the project and reveals the matching worktree.
results.searchByBranch = scenario(
  "wtsearch",
  `
  const search = document.getElementById("search");
  search.value = "feature";
  search.dispatchEvent(new Event("input", {bubbles:true}));
  const blocks = [...document.querySelectorAll(".card-block")];
  results.blocks = blocks.length;
  results.expanded = blocks[0] && blocks[0].classList.contains("expanded");
  results.branches = [...document.querySelectorAll(".wt-branch")].map(e => e.textContent);
`,
);

const failures = [];
const check = (name, condition, detail) => {
  if (!condition) failures.push(detail ? `${name}: ${detail}` : name);
};

// Menus
check("add menu opens on click", results.closeOnOutsideClick.opened);
check("add menu closes on outside click", results.closeOnOutsideClick.closed);
check("add menu opens once", results.toggleAddButton.afterFirst);
check("add menu closes on second click", results.toggleAddButton.afterSecond);
check("menu closes when a card is clicked", results.closeOnCardClick.closed);
check("card click still reaches the host", results.closeOnCardClick.sent === 1);

// Groups
check(
  "every group renders a header, ungrouped included",
  results.groupHeaders.headers.join(",") === "Work,EmptyGroup,Ungrouped",
  results.groupHeaders.headers.join(","),
);
check("an empty group still renders", results.groupHeaders.emptyGroupShown);
check("an empty group shows its hint", results.groupHeaders.emptyHintShown === 1);
check(
  "dropping on an empty group appends the project there",
  results.dropOnEmptyGroup.sent.length === 1 &&
    results.dropOnEmptyGroup.sent[0].group === "EmptyGroup" &&
    results.dropOnEmptyGroup.sent[0].before === "",
  JSON.stringify(results.dropOnEmptyGroup.sent),
);
check("a collapsed group still accepts drops", results.dropOnCollapsedGroup.sent === 1);
check(
  "dropping on the upper half of a card inserts above it",
  results.dropAboveCard.before === results.dropAboveCard.targetPath,
  `${results.dropAboveCard.before} vs ${results.dropAboveCard.targetPath}`,
);
check(
  "dropping below the last card appends",
  results.dropBelowLastCard.appended === true,
  String(results.dropBelowLastCard.before),
);
check("dragging a group sends one move", results.dragGroup.count === 1);
check(
  "the dragged group is the one that was picked up",
  results.dragGroup.group === "EmptyGroup",
  String(results.dragGroup.group),
);
check(
  "dropping above the first header asks to be placed before it",
  results.dragGroup.before === "Work",
  String(results.dragGroup.before),
);
check(
  "only cards with worktrees expose a toggle",
  results.alignment.toggles > 0 && results.alignment.toggles < results.alignment.cards,
  `${results.alignment.toggles} toggles for ${results.alignment.cards} cards`,
);
check(
  "all badges share one left edge",
  results.alignment.badgeLefts.length === 1,
  JSON.stringify(results.alignment.badgeLefts),
);
check(
  "the worktree guide runs down from the badge's centre",
  Math.abs(results.alignment.guideLeft - results.alignment.badgeMid) <= 1,
  `guide ${results.alignment.guideLeft} vs badge centre ${results.alignment.badgeMid}`,
);
check(
  "worktree labels sit to the right of the card's badge",
  results.alignment.labelLeft > results.alignment.badgeLeft,
  `label ${results.alignment.labelLeft} vs badge ${results.alignment.badgeLeft}`,
);

// Worktrees
check("worktrees are collapsed by default", results.worktreeToggle.collapsedByDefault);
check("a collapsed worktree list is not displayed", results.worktreeToggle.listHidden);
check(
  "the badge shows a corner wedge while resting, before any hover",
  results.worktreeToggle.wedge,
);
check(
  "the resting badge shows initials, not a chevron",
  results.worktreeToggle.initialsVisible && results.worktreeToggle.chevronHidden,
);
check("the badge expands the list", results.worktreeToggle.expandedAfterClick);
check("the expanded list is displayed", results.worktreeToggle.listShown);
check(
  "an open card keeps its chevron without hovering",
  results.worktreeToggle.chevronShownWhenOpen && results.worktreeToggle.initialsHiddenWhenOpen,
);
check("an open card keeps a ring", results.worktreeToggle.ringWhenOpen);
check("the badge collapses the list again", results.worktreeToggle.collapsedAgain);
check("collapsing restores the initials", results.worktreeToggle.initialsBack);
check("clicking a worktree opens the worktree", results.worktreeClick.count === 1);
check(
  "the worktree path is the one that was clicked",
  results.worktreeClick.path === "C:\\a\\one-wt",
  results.worktreeClick.path,
);
check(
  "a plain click asks the host to decide the window",
  results.cardClickMode.mode === "auto",
  results.cardClickMode.mode,
);
check("a plain worktree click asks the host too", results.worktreeClick.mode === "auto");
check("typing a branch name keeps the project visible", results.searchByBranch.blocks === 1);
check("a branch match opens the worktree list", results.searchByBranch.expanded);
check(
  "only the matching branch is listed",
  results.searchByBranch.branches.join(",") === "wt/feature",
  results.searchByBranch.branches.join(","),
);

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`all ${Object.keys(results).length} scenarios passed`);
}
