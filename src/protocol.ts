/**
 * Message contract between the extension host and the webview.
 *
 * Both sides import these types, so a renamed field is a compile error rather
 * than a message that silently arrives undefined.
 */

/** A git worktree of a project, shown indented under its card. */
export interface WorktreeViewItem {
  /** Absolute path to open. */
  path: string;
  /** Branch name (`wt/foo`), or a short SHA when HEAD is detached. */
  label: string;
  /** True when HEAD is detached, so the row is styled as a bare commit. */
  detached: boolean;
  /** False when git still lists it but the directory is gone. */
  exists: boolean;
  /** True for the worktree open in the current window. */
  current: boolean;
}

export interface ProjectViewItem {
  path: string;
  /** Always the folder's own name; there is no stored label to drift from it. */
  name: string;
  /** One or two characters for the badge. */
  initials: string;
  /** CSS colour for the badge background. */
  color: string;
  /** False when the folder is gone; the card is dimmed and offers removal. */
  exists: boolean;
  /** True for the folder open in the current window. */
  current: boolean;
  /**
   * Worktrees of this repository, excluding the repository root itself.
   *
   * Read from git at render time rather than stored: worktrees are created and
   * removed by hand, so a persisted copy would go stale between edits.
   */
  worktrees: WorktreeViewItem[];
  /**
   * True when this folder is itself a linked worktree (`.git` is a file).
   *
   * Set so the card can say so. Such a project has siblings, and listing them
   * under it would imply the wrong hierarchy, so it is never expanded.
   */
  isWorktree: boolean;
}

export interface ProjectGroupView {
  /**
   * Group name. The ungrouped bucket uses `""` and carries `isDefault: true`.
   * It is rendered like any other group so its projects cannot be mistaken for
   * members of the group above it.
   */
  name: string;
  projects: ProjectViewItem[];
  /** True for the implicit ungrouped bucket, which cannot be renamed or deleted. */
  isDefault: boolean;
}

export interface ProjectViewState {
  groups: ProjectGroupView[];
  /** Total project count, so the webview can tell "empty" from "no matches". */
  total: number;
  /**
   * True when a folder is already open in the current window.
   *
   * The webview needs it to label the plain-click action honestly ("open in new
   * window" while another project is loaded, "open here" when the window is
   * empty), without duplicating the host's decision.
   */
  hasWorkspace: boolean;
  /** Total worktrees across all projects, shown on the collapse control. */
  worktreeCount: number;
}

/**
 * How a card opens a project.
 *
 * `auto` is what a plain click sends: the host decides. With no folder open the
 * project replaces the empty window; with a folder already open it goes to a new
 * window so the current work is never overwritten by a stray click. The explicit
 * modes exist for the context menu and for callers that know what they want.
 */
export type OpenMode = "auto" | "current" | "new";

export type WebviewToHost =
  | { type: "ready" }
  | { type: "add" }
  | { type: "addCurrent" }
  | { type: "open"; path: string; mode: OpenMode }
  | { type: "openWorktree"; path: string; mode: OpenMode }
  | { type: "pickAndOpen"; mode: OpenMode }
  | { type: "remove"; path: string }
  | { type: "reveal"; path: string }
  | { type: "newGroup" }
  | { type: "renameGroup"; group: string }
  | { type: "deleteGroup"; group: string }
  /**
   * Moves a project into `group` directly. Dragging a card onto a group must not
   * ask which group is meant: the pointer already said it.
   */
  | { type: "moveToGroup"; path: string }
  /**
   * Moves a project into `group` at position `index`, counted among that group's
   * members with the project itself excluded. Sent by drag and drop, where the
   * pointer already said both the destination and the position.
   *
   * An index rather than "insert before this path": a neighbour path is ambiguous
   * when the neighbour is the dragged project itself, and when the project moves
   * between groups the neighbour's own index shifts as it leaves.
   */
  | { type: "moveProject"; path: string; group: string; index: number }
  /** Moves `group` to position `index` among the draggable groups. */
  | { type: "moveGroup"; group: string; index: number }
  | { type: "setGroup"; path: string; group: string }
  | { type: "toggleGroup"; group: string };

export type HostToWebview =
  | { type: "state"; state: ProjectViewState }
  | { type: "busy"; busy: boolean };
