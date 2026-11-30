import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** One `worktree` block from `git worktree list --porcelain`. */
export interface ParsedWorktree {
  /** Absolute path as git reported it, with native separators. */
  path: string;
  /** Full ref name (`refs/heads/foo`), or "" when HEAD is detached. */
  branch: string;
  /** Commit the worktree points at. */
  head: string;
  /** True when the worktree is locked (`git worktree lock`). */
  locked: boolean;
  /** True when the directory git recorded is gone. */
  missing: boolean;
}

/** A worktree as the sidebar shows it, relative to the project it belongs to. */
export interface WorktreeEntry {
  /** Absolute path to open. Mapped back into the project's own naming. */
  path: string;
  /** Branch name (`wt/foo`), or the short SHA when detached. */
  label: string;
  /** True when HEAD is detached, so the UI can style it differently. */
  detached: boolean;
  /** False when the directory git recorded no longer exists. */
  exists: boolean;
  /** True for the folder open in the current window. */
  current: boolean;
}

/**
 * Parses `git worktree list --porcelain`.
 *
 * Blocks are separated by a blank line. Each block has a `worktree <path>` line
 * and then attributes; a detached worktree has `HEAD` but no `branch`. Being
 * strict about the separator matters: `locked` and `prunable` lines carry a
 * free-text reason that can contain spaces, so splitting on whitespace loses it.
 */
export function parseWorktreeList(output: string): ParsedWorktree[] {
  const entries: ParsedWorktree[] = [];

  for (const block of output.trim().split(/\r?\n\r?\n/)) {
    if (block.trim() === "") continue;

    const entry: ParsedWorktree = {
      path: "",
      branch: "",
      head: "",
      locked: false,
      missing: false,
    };

    for (const line of block.split(/\r?\n/)) {
      const space = line.indexOf(" ");
      const key = space === -1 ? line : line.slice(0, space);
      const value = space === -1 ? "" : line.slice(space + 1);

      switch (key) {
        case "worktree":
          entry.path = value;
          break;
        case "HEAD":
          entry.head = value;
          break;
        case "branch":
          entry.branch = value;
          break;
        case "locked":
          // `locked` may be followed by a reason; the key alone is enough.
          entry.locked = true;
          break;
        case "prunable":
          // Git considers the directory gone even if a stale entry remains.
          entry.missing = true;
          break;
        default:
          break;
      }
    }

    if (entry.path !== "") {
      entries.push(entry);
    }
  }

  return entries;
}

/** `refs/heads/wt/foo` -> `wt/foo`; anything else is returned unchanged. */
export function shortBranch(ref: string): string {
  return ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
}

/**
 * Re-anchors an absolute path from git onto the project's own path spelling.
 *
 * Git reports the real path (`D:\Code\app`), but the project may have been added
 * through a junction or a differently-cased drive letter (`C:\Code\app`).
 * Comparing the two directly fails, and so does anything built on `path.relative`
 * across the two spellings. The fix is to resolve both, take the position of the
 * target relative to the repository root, then re-apply that position to the
 * spelling the user actually uses.
 *
 * Returns the resolved path unchanged when it is genuinely outside the root.
 */
export function reanchorPath(projectPath: string, worktreePath: string): string {
  const realProject = safeRealpath(projectPath);
  const realWorktree = safeRealpath(worktreePath);

  if (samePath(realProject, realWorktree)) {
    return projectPath;
  }

  const relative = path.relative(realProject, realWorktree);
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
    return worktreePath;
  }

  return path.resolve(projectPath, relative);
}

/**
 * Turns git's output into the entries shown under one project.
 *
 * The repository root itself is dropped: its card is already the project. The
 * current-folder marker is applied here so the webview does no path logic.
 */
export function toWorktreeEntries(
  projectPath: string,
  parsed: ParsedWorktree[],
  currentFolder: string | undefined,
): WorktreeEntry[] {
  const realProject = safeRealpath(projectPath);

  return (
    parsed
      .filter((entry) => !samePath(safeRealpath(entry.path), realProject))
      .map((entry) => {
        const mapped = reanchorPath(projectPath, entry.path);
        const detached = entry.branch === "";
        const label = detached ? entry.head.slice(0, 7) : shortBranch(entry.branch);
        return {
          path: mapped,
          label: label || "(unknown)",
          detached,
          exists: !entry.missing && isDirectory(mapped),
          current: currentFolder !== undefined && samePath(currentFolder, mapped),
        };
      })
      // Stable order: branches alphabetically, detached entries last.
      .sort((a, b) => {
        if (a.detached !== b.detached) return a.detached ? 1 : -1;
        return a.label.localeCompare(b.label);
      })
  );
}

/** How long a worktree listing is reused before git is asked again. */
const CACHE_TTL_MS = 5_000;

const cache = new Map<string, { at: number; entries: ParsedWorktree[] }>();

/** Reads in flight, so a burst of pushes shares one git process per project. */
const pending = new Map<string, Promise<ParsedWorktree[]>>();

/**
 * Reads the worktree list for one project, cached briefly.
 *
 * A sidebar render walks every project; without the cache each refresh would
 * spawn one git process per project. The TTL is short because worktrees are
 * created and removed by hand while the panel is open, and a stale list is more
 * confusing than a slightly slower refresh.
 *
 * Asynchronous on purpose: `execFileSync` blocks the extension host's event loop,
 * and a dozen repositories each costing a process start turned every reorder into
 * a stutter of several hundred milliseconds — with the list already re-sent but
 * not yet painted, which read as "the order changes a moment later".
 *
 * Returns an empty list when the folder is not a git repository, has no `git`
 * executable, or git fails for any other reason: the feature is additive, so a
 * project that cannot be inspected is simply shown without worktrees.
 */
export async function readWorktrees(
  projectPath: string,
  now = Date.now(),
): Promise<ParsedWorktree[]> {
  const cached = cache.get(projectPath);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return cached.entries;
  }

  // A read already in flight for this path is shared rather than duplicated: the
  // list is pushed on every message, and dragging sends several in a row.
  const inflight = pending.get(projectPath);
  if (inflight) {
    return inflight;
  }

  // A repository the user has not trusted writes warnings to stderr; only the
  // exit code matters here, and a failure is caught below.
  const read = execFileAsync("git", ["-C", projectPath, "worktree", "list", "--porcelain"], {
    encoding: "utf8",
    timeout: 5_000,
    windowsHide: true,
  })
    .then(({ stdout }) => parseWorktreeList(stdout))
    .catch(() => [] as ParsedWorktree[])
    .then((entries) => {
      cache.set(projectPath, { at: now, entries });
      pending.delete(projectPath);
      return entries;
    });

  pending.set(projectPath, read);
  return read;
}

/** Drops cached listings so the next render re-reads git. */
export function clearWorktreeCache(): void {
  cache.clear();
}

/**
 * True when the folder is a linked worktree rather than a repository root.
 *
 * A linked worktree has a `.git` *file* containing `gitdir: ...`; a normal
 * repository has a `.git` directory. The distinction matters for display: a
 * linked worktree has siblings, and listing them under it would be misleading,
 * so those projects are only marked, never expanded.
 */
export function isLinkedWorktree(folderPath: string): boolean {
  try {
    return fs.statSync(path.join(folderPath, ".git")).isFile();
  } catch {
    return false;
  }
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function safeRealpath(target: string): string {
  try {
    return fs.realpathSync.native(target);
  } catch {
    // A path that no longer exists cannot be resolved; normalising is the best
    // available answer and keeps the comparison meaningful for the root.
    return path.normalize(target);
  }
}

function samePath(a: string, b: string): boolean {
  const normalize = (value: string): string => {
    const trimmed = value.replace(/[\\/]+$/, "");
    const resolved = path.normalize(trimmed);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(a) === normalize(b);
}
