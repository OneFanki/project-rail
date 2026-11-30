import * as assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  isLinkedWorktree,
  parseWorktreeList,
  reanchorPath,
  shortBranch,
  toWorktreeEntries,
} from "../worktree";

const HEAD_A = "5df516bea4bbe8da2e30316a2d0b480b4555d252";
const HEAD_B = "0a3dd4c78af5a8c41d9cd50d47d81cd5361e7202";

/** Shaped after real `git worktree list --porcelain` output. */
const SAMPLE = `worktree D:/Code/work/app
HEAD ${HEAD_A}
branch refs/heads/dev-workbench

worktree C:/Code/work/wt/feature-a
HEAD ${HEAD_B}
branch refs/heads/wt/feature-a

worktree C:/Code/work/wt/detached
HEAD ${HEAD_B}
detached
`;

describe("parseWorktreeList", () => {
  it("reads path, branch and head for each block", () => {
    const entries = parseWorktreeList(SAMPLE);
    assert.equal(entries.length, 3);
    assert.equal(entries[0].path, "D:/Code/work/app");
    assert.equal(entries[0].branch, "refs/heads/dev-workbench");
    assert.equal(entries[0].head, HEAD_A);
    assert.equal(entries[1].branch, "refs/heads/wt/feature-a");
  });

  it("leaves branch empty for a detached worktree", () => {
    const entries = parseWorktreeList(SAMPLE);
    assert.equal(entries[2].branch, "");
    assert.equal(entries[2].head, HEAD_B);
  });

  it("ignores the trailing blank line", () => {
    const entries = parseWorktreeList(`${SAMPLE}\n\n`);
    assert.equal(entries.length, 3);
  });

  it("returns nothing for empty output", () => {
    assert.deepEqual(parseWorktreeList(""), []);
    assert.deepEqual(parseWorktreeList("\n"), []);
  });

  it("marks a locked worktree", () => {
    const output = `worktree C:/Code/work/locked
HEAD ${HEAD_A}
branch refs/heads/wt/locked
locked

worktree C:/Code/work/with-reason
HEAD ${HEAD_A}
branch refs/heads/wt/reason
locked because the share is offline
`;
    const entries = parseWorktreeList(output);
    assert.equal(entries[0].locked, true);
    // A reason can contain spaces; the key alone is what matters.
    assert.equal(entries[1].locked, true);
    assert.equal(entries[1].branch, "refs/heads/wt/reason");
  });

  it("marks a prunable worktree as missing", () => {
    const output = `worktree C:/Code/work/gone
HEAD ${HEAD_A}
branch refs/heads/wt/gone
prunable gitdir file points to non-existent location
`;
    const entries = parseWorktreeList(output);
    assert.equal(entries[0].missing, true);
  });

  it("keeps a path that contains spaces intact", () => {
    const output = `worktree C:/Code/my work/app
HEAD ${HEAD_A}
branch refs/heads/main
`;
    const entries = parseWorktreeList(output);
    assert.equal(entries[0].path, "C:/Code/my work/app");
  });
});

describe("shortBranch", () => {
  it("strips the refs/heads prefix", () => {
    assert.equal(shortBranch("refs/heads/wt/feature"), "wt/feature");
    assert.equal(shortBranch("refs/heads/main"), "main");
  });

  it("leaves anything else alone", () => {
    assert.equal(shortBranch("refs/tags/v1"), "refs/tags/v1");
    assert.equal(shortBranch(""), "");
  });
});

describe("reanchorPath", () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "project-rail-wt-"));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("re-applies the position relative to the project onto the project's spelling", async () => {
    const projectPath = path.join(root, "app");
    const worktreePath = path.join(root, "wt", "feature");
    await mkdir(projectPath, { recursive: true });
    await mkdir(worktreePath, { recursive: true });

    const mapped = reanchorPath(projectPath, worktreePath);
    assert.equal(path.normalize(mapped), path.normalize(worktreePath));
  });

  it("returns the project path itself for the repository root", async () => {
    const projectPath = path.join(root, "app");
    await mkdir(projectPath, { recursive: true });

    assert.equal(reanchorPath(projectPath, projectPath), projectPath);
  });

  it("leaves a path outside the repository untouched", async () => {
    const projectPath = path.join(root, "app");
    await mkdir(projectPath, { recursive: true });

    const outside = path.resolve(root, "..", "somewhere-else");
    assert.equal(reanchorPath(projectPath, outside), outside);
  });

  // The whole reason this function exists: git reports the resolved path while
  // the project may have been added through a differently-spelled one.
  it("maps a differently-spelled root onto the project's spelling", async () => {
    const projectPath = path.join(root, "app");
    const nested = path.join(projectPath, "..", "wt", "nested");
    await mkdir(projectPath, { recursive: true });
    await mkdir(nested, { recursive: true });

    // Simulate the two spellings by using a path that normalises differently.
    const spelled = `${projectPath}${path.sep}.`;
    const mapped = reanchorPath(spelled, nested);
    assert.equal(path.normalize(mapped), path.normalize(path.join(root, "wt", "nested")));
  });
});

describe("toWorktreeEntries", () => {
  let root: string;
  let projectPath: string;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "project-rail-entries-"));
    projectPath = path.join(root, "app");
    await mkdir(projectPath, { recursive: true });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const parsed = (over: Partial<Parameters<typeof toWorktreeEntries>[1][number]> = {}) => ({
    path: "",
    branch: "refs/heads/wt/feature",
    head: HEAD_A,
    locked: false,
    missing: false,
    ...over,
  });

  it("drops the repository root", async () => {
    const entries = toWorktreeEntries(projectPath, [parsed({ path: projectPath })], undefined);
    assert.deepEqual(entries, []);
  });

  it("labels a branch with its short name", async () => {
    const wt = path.join(root, "feature");
    await mkdir(wt, { recursive: true });

    const entries = toWorktreeEntries(projectPath, [parsed({ path: wt })], undefined);
    assert.equal(entries[0].label, "wt/feature");
    assert.equal(entries[0].detached, false);
    assert.equal(entries[0].exists, true);
  });

  it("labels a detached worktree with the short SHA", async () => {
    const wt = path.join(root, "detached");
    await mkdir(wt, { recursive: true });

    const entries = toWorktreeEntries(projectPath, [parsed({ path: wt, branch: "" })], undefined);
    assert.equal(entries[0].label, HEAD_A.slice(0, 7));
    assert.equal(entries[0].detached, true);
  });

  it("marks a worktree whose folder is gone", async () => {
    const entries = toWorktreeEntries(
      projectPath,
      [parsed({ path: path.join(root, "not-there") })],
      undefined,
    );
    assert.equal(entries[0].exists, false);
  });

  it("does not call a missing folder existing even when git has not noticed", async () => {
    const gone = path.join(root, "gone-but-listed");
    const entries = toWorktreeEntries(
      projectPath,
      [parsed({ path: gone, missing: true })],
      undefined,
    );
    assert.equal(entries[0].exists, false);
  });

  it("marks the worktree open in this window", async () => {
    const wt = path.join(root, "current-one");
    await mkdir(wt, { recursive: true });

    const entries = toWorktreeEntries(projectPath, [parsed({ path: wt })], wt);
    assert.equal(entries[0].current, true);
  });

  it("orders branches alphabetically and puts detached entries last", async () => {
    const a = path.join(root, "branch-a");
    const b = path.join(root, "branch-b");
    const d = path.join(root, "detached-one");
    await mkdir(a, { recursive: true });
    await mkdir(b, { recursive: true });
    await mkdir(d, { recursive: true });

    const entries = toWorktreeEntries(
      projectPath,
      [
        parsed({ path: d, branch: "" }),
        parsed({ path: b, branch: "refs/heads/wt/b" }),
        parsed({ path: a, branch: "refs/heads/wt/a" }),
      ],
      undefined,
    );

    assert.deepEqual(
      entries.map((entry) => entry.label),
      ["wt/a", "wt/b", HEAD_A.slice(0, 7)],
    );
  });
});

describe("isLinkedWorktree", () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "project-rail-linked-"));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("is true when .git is a file", async () => {
    const folder = path.join(root, "linked");
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, ".git"), "gitdir: C:/Code/app/.git/worktrees/linked\n");

    assert.equal(isLinkedWorktree(folder), true);
  });

  it("is false when .git is a directory", async () => {
    const folder = path.join(root, "repo");
    await mkdir(path.join(folder, ".git"), { recursive: true });

    assert.equal(isLinkedWorktree(folder), false);
  });

  it("is false when there is no .git at all", async () => {
    const folder = path.join(root, "plain");
    await mkdir(folder, { recursive: true });

    assert.equal(isLinkedWorktree(folder), false);
  });

  it("is false for a folder that does not exist", () => {
    assert.equal(isLinkedWorktree(path.join(root, "nope")), false);
  });
});
