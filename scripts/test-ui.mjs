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

// 5-9. Reordering is driven with real pointer events, the way a mouse produces
// them: a press, a move past the threshold, a move onto the target, then release.
// Dispatching DragEvents directly was what let the previous bugs hide — the
// gestures were never real, so nothing caught the case where the pointer never
// produced a drop.

// Shared by every drag scenario below: a synthetic pointer press/move/release
// sequence on whatever element is at the given coordinates.
const DRAG_HELPERS = `
  const pointer = (type, x, y, extra) => new PointerEvent(type, Object.assign({
    bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
    pointerId: 1, pointerType: "mouse", isPrimary: true, button: type === "pointermove" ? -1 : 0,
    buttons: type === "pointerup" ? 0 : 1
  }, extra || {}));

  const press = (target, x, y) => target.dispatchEvent(pointer("pointerdown", x, y));

  // Every real drag goes through at least one move that clears the threshold
  // before it reaches the target, so the tests do the same.
  const dragTo = (x, y, steps) => {
    const from = window.__dragOrigin || {x, y};
    const count = steps || 3;
    for (let i = 1; i <= count; i++) {
      const at = {x: from.x + (x - from.x) * i / count, y: from.y + (y - from.y) * i / count};
      document.dispatchEvent(pointer("pointermove", at.x, at.y));
    }
  };

  const release = (x, y) => {
    document.dispatchEvent(pointer("pointerup", x, y));
    window.dispatchEvent(pointer("pointerup", x, y));
  };

  const moves = () => window.__messages.filter(m => m.type === "moveProject");
  const groupMoves = () => window.__messages.filter(m => m.type === "moveGroup");
  const midOf = (element) => {
    const box = element.getBoundingClientRect();
    return {x: box.left + box.width / 2, y: box.top + box.height / 2, box};
  };
`;

// 5. The reported bug: dragging the second card above the first.
results.dragSecondAboveFirst = scenario(
  "dragsecond",
  `${DRAG_HELPERS}
  const blocks = [...document.querySelectorAll(".group[data-group='Work'] .card-block")];
  const source = blocks[1];
  const target = blocks[0];
  const at = midOf(source);
  const to = midOf(target);
  window.__dragOrigin = at;
  press(source.querySelector(".card"), at.x, at.y);
  // A quarter into the first card: the upper half, so "insert above".
  dragTo(to.x, to.box.top + 4);
  results.lineShown = document.querySelectorAll(".drop-line").length;
  results.lineAboveTarget = (() => {
    const line = document.querySelector(".drop-line");
    if (!line) return false;
    // The line is painted over the list, so it is checked geometrically: it has
    // to sit on the target's top edge rather than in document order.
    const lineBox = line.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    return Math.abs(lineBox.top - box.top) <= 2 && lineBox.width > 0;
  })();
  release(to.x, to.box.top + 4);
  const sent = moves();
  results.count = sent.length;
  results.path = sent[0] && sent[0].path;
  results.index = sent[0] && sent[0].index;
  results.group = sent[0] && sent[0].group;
  results.sourcePath = source.dataset.path;
`,
);

// 6. Dragging the first card down onto the second sends the index below it.
results.dragFirstBelowSecond = scenario(
  "dragfirst",
  `${DRAG_HELPERS}
  const blocks = [...document.querySelectorAll(".group[data-group='Work'] .card-block")];
  const source = blocks[0];
  const target = blocks[1];
  const at = midOf(source);
  const to = midOf(target);
  window.__dragOrigin = at;
  press(source.querySelector(".card"), at.x, at.y);
  dragTo(to.x, to.box.bottom - 3);
  release(to.x, to.box.bottom - 3);
  const sent = moves();
  results.count = sent.length;
  results.index = sent[0] && sent[0].index;
  results.sourcePath = source.dataset.path;
`,
);

// 7. Dropping a card on an empty group appends it to that group.
results.dropOnEmptyGroup = scenario(
  "dragempty",
  `${DRAG_HELPERS}
  const source = document.querySelector(".group[data-group='Work'] .card-block");
  const empty = document.querySelector(".group[data-group='EmptyGroup']");
  const at = midOf(source);
  const to = midOf(empty.querySelector(".group-empty"));
  window.__dragOrigin = at;
  press(source.querySelector(".card"), at.x, at.y);
  dragTo(to.x, to.y);
  release(to.x, to.y);
  const sent = moves();
  results.count = sent.length;
  results.group = sent[0] && sent[0].group;
  results.index = sent[0] && sent[0].index;
`,
);

// 8. A collapsed group takes the card at the end, and the header shows it.
results.dropOnCollapsedGroup = scenario(
  "dragcollapsed",
  `${DRAG_HELPERS}
  const header = document.querySelector(".group[data-group='EmptyGroup'] .group-head");
  header.click();
  const collapsed = document.querySelector(".group[data-group='EmptyGroup']");
  results.collapsed = collapsed.classList.contains("collapsed");
  const source = document.querySelector(".group[data-group='Work'] .card-block");
  const at = midOf(source);
  const to = midOf(collapsed.querySelector(".group-head"));
  window.__dragOrigin = at;
  press(source.querySelector(".card"), at.x, at.y);
  dragTo(to.x, to.y);
  results.highlighted = collapsed.classList.contains("drop-into");
  results.lineHidden = document.querySelectorAll(".drop-line").length === 0;
  release(to.x, to.y);
  const sent = moves();
  results.count = sent.length;
  results.group = sent[0] && sent[0].group;
  results.index = sent[0] && sent[0].index;
`,
);

// 9. Dragging a group header above the first group reorders the groups.
results.dragGroup = scenario(
  "draggroup",
  `${DRAG_HELPERS}
  const sections = [...document.querySelectorAll(".group")];
  const source = sections[1];
  const target = sections[0];
  const at = midOf(source.querySelector(".group-head"));
  const to = midOf(target.querySelector(".group-head"));
  window.__dragOrigin = at;
  press(source.querySelector(".group-head"), at.x, at.y);
  dragTo(to.x, to.box.top + 3);
  release(to.x, to.box.top + 3);
  const sent = groupMoves();
  results.count = sent.length;
  results.group = sent[0] && sent[0].group;
  results.index = sent[0] && sent[0].index;
  results.sourceGroup = source.dataset.group;
`,
);

// 10. A press that never travels is a click, not a drag: no move is sent and the
// card opens. This is what stops a slightly wobbly click from reordering.
results.clickIsNotDrag = scenario(
  "clicknodrag",
  `${DRAG_HELPERS}
  const card = document.querySelector(".card");
  const at = midOf(card);
  press(card, at.x, at.y);
  document.dispatchEvent(pointer("pointermove", at.x + 1, at.y + 1));
  release(at.x + 1, at.y + 1);
  card.click();
  results.moves = moves().length;
  results.opens = window.__messages.filter(m => m.type === "open").length;
  results.marked = document.querySelectorAll(".dragging").length;
`,
);

// 11. Releasing outside any group sends nothing: a drag that wanders off must not
// guess at a destination.
results.releaseOutside = scenario(
  "dragoutside",
  `${DRAG_HELPERS}
  const card = document.querySelector(".card");
  const at = midOf(card);
  window.__dragOrigin = at;
  press(card, at.x, at.y);
  dragTo(at.x, at.y);
  document.dispatchEvent(pointer("pointermove", 350, 900));
  release(350, 900);
  results.moves = moves().length;
  results.lineRemaining = document.querySelectorAll(".drop-line").length;
  results.stillMarked = document.querySelectorAll(".dragging").length;
  results.bodyClean = !document.body.classList.contains("reordering");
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
  // Every card is wrapped in a block, with or without worktrees. When only the
  // ones with worktrees got a wrapper, a hit test written against the block
  // silently skipped the rest of the list — which is what made the second card
  // impossible to drag above the first.
  results.blocks = document.querySelectorAll(".card-block").length;
  results.unwrapped = [...document.querySelectorAll(".card")]
    .filter((card) => card.parentElement.className !== "card-block").length;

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
// Reordering. These drive the pointer rather than dispatching DragEvents, so a
// gesture the real UI cannot complete fails here too.
check(
  "an insertion line appears while dragging",
  results.dragSecondAboveFirst.lineShown === 1,
  String(results.dragSecondAboveFirst.lineShown),
);
check(
  "the insertion line is drawn above the card being aimed at",
  results.dragSecondAboveFirst.lineAboveTarget === true,
  String(results.dragSecondAboveFirst.lineAboveTarget),
);
check(
  "the second card can be dragged above the first",
  results.dragSecondAboveFirst.count === 1 &&
    results.dragSecondAboveFirst.index === 0 &&
    results.dragSecondAboveFirst.path === results.dragSecondAboveFirst.sourcePath,
  JSON.stringify(results.dragSecondAboveFirst),
);
check(
  "dragging down lands after the card it is dropped on",
  results.dragFirstBelowSecond.count === 1 && results.dragFirstBelowSecond.index === 1,
  JSON.stringify(results.dragFirstBelowSecond),
);
check(
  "dropping on another group appends it there",
  results.dropOnEmptyGroup.count === 1 &&
    results.dropOnEmptyGroup.group === "EmptyGroup" &&
    results.dropOnEmptyGroup.index === 0,
  JSON.stringify(results.dropOnEmptyGroup),
);
check("a collapsed group still accepts drops", results.dropOnCollapsedGroup.count === 1);
check(
  "a collapsed group highlights its header instead of drawing a line",
  results.dropOnCollapsedGroup.highlighted && results.dropOnCollapsedGroup.lineHidden,
  JSON.stringify(results.dropOnCollapsedGroup),
);
check("dragging a group sends one move", results.dragGroup.count === 1);
check(
  "the dragged group is the one that was picked up",
  results.dragGroup.group === results.dragGroup.sourceGroup,
  String(results.dragGroup.group),
);
check(
  "dropping a group above the first puts it at index 0",
  results.dragGroup.index === 0,
  String(results.dragGroup.index),
);
check(
  "a press that does not travel is a click, not a reorder",
  results.clickIsNotDrag.moves === 0 && results.clickIsNotDrag.opens === 1,
  JSON.stringify(results.clickIsNotDrag),
);
check(
  "a press that does not travel leaves no drag styling behind",
  results.clickIsNotDrag.marked === 0,
  String(results.clickIsNotDrag.marked),
);
check(
  "releasing outside the list sends nothing and cleans up",
  results.releaseOutside.moves === 0 &&
    results.releaseOutside.lineRemaining === 0 &&
    results.releaseOutside.stillMarked === 0 &&
    results.releaseOutside.bodyClean,
  JSON.stringify(results.releaseOutside),
);
check(
  "only cards with worktrees expose a toggle",
  results.alignment.toggles > 0 && results.alignment.toggles < results.alignment.cards,
  `${results.alignment.toggles} toggles for ${results.alignment.cards} cards`,
);
check(
  "every card is wrapped in a block, worktrees or not",
  results.alignment.blocks === results.alignment.cards && results.alignment.unwrapped === 0,
  `${results.alignment.blocks} blocks for ${results.alignment.cards} cards, ${results.alignment.unwrapped} unwrapped`,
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
