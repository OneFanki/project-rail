import * as assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import type { Project } from "../types";
import { buildState } from "../view/state";
import type { ParsedWorktree } from "../worktree";

let root: string;
let projectDir: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "project-rail-"));
  projectDir = path.join(root, "web-storefront");
  await mkdir(projectDir, { recursive: true });
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const project = (name: string, group = ""): Project => ({
  path: path.join(root, name),
  group,
});

/** Options that keep the builder off git: no worktrees, nothing linked. */
const offline = { hasWorkspace: false };

describe("buildState", () => {
  it("marks the folder that is open in this window", async () => {
    const state = await buildState([project("web-storefront")], [], projectDir, offline);
    assert.equal(state.groups[0].projects[0].current, true);
  });

  it("does not mark a different folder as current", async () => {
    const state = await buildState(
      [project("web-storefront")],
      [],
      path.join(root, "other"),
      offline,
    );
    assert.equal(state.groups[0].projects[0].current, false);
  });

  it("marks nothing as current when no folder is open", async () => {
    const state = await buildState([project("web-storefront")], [], undefined, offline);
    assert.equal(state.groups[0].projects[0].current, false);
  });

  it("labels a project with the folder's own name", async () => {
    const state = await buildState([project("web-storefront")], [], undefined, offline);
    assert.equal(state.groups[0].projects[0].name, "web-storefront");
  });

  it("flags a folder that no longer exists", async () => {
    const state = await buildState([project("deleted")], [], undefined, offline);
    assert.equal(state.groups[0].projects[0].exists, false);
    assert.equal(state.total, 1);
  });

  it("treats a file as missing, not as a project", async () => {
    const file = path.join(root, "not-a-folder.txt");
    await writeFile(file, "x");

    const state = await buildState([{ path: file, group: "" }], [], undefined, offline);
    assert.equal(state.groups[0].projects[0].exists, false);
  });

  it("reports whether a folder is already open so the webview can label the action", async () => {
    const withFolder = await buildState([], [], undefined, { hasWorkspace: true });
    assert.equal(withFolder.hasWorkspace, true);

    const empty = await buildState([], [], undefined, { hasWorkspace: false });
    assert.equal(empty.hasWorkspace, false);
  });

  it("puts grouped projects under their group, ungrouped last", async () => {
    const state = await buildState(
      [project("a", "work"), project("b"), project("c", "work")],
      ["work"],
      undefined,
      offline,
    );

    assert.deepEqual(
      state.groups.map((group) => group.name),
      ["work", ""],
    );
    assert.deepEqual(
      state.groups[0].projects.map((item) => item.name),
      ["a", "c"],
    );
    assert.deepEqual(
      state.groups[1].projects.map((item) => item.name),
      ["b"],
    );
  });

  // A group that was just created has no members yet. Hiding it would leave
  // nothing to drag a project onto.
  it("keeps an empty group in the view", async () => {
    const state = await buildState([project("a")], ["空分组"], undefined, offline);
    assert.deepEqual(
      state.groups.map((group) => group.name),
      ["空分组", ""],
    );
    assert.deepEqual(state.groups[0].projects, []);
    assert.equal(state.groups[0].isDefault, false);
  });

  it("marks the ungrouped bucket so the webview can label it", async () => {
    const state = await buildState(
      [project("a", "work"), project("b")],
      ["work"],
      undefined,
      offline,
    );
    const ungrouped = state.groups.find((group) => group.name === "");
    assert.ok(ungrouped);
    assert.equal(ungrouped.isDefault, true);
    assert.deepEqual(
      ungrouped.projects.map((item) => item.name),
      ["b"],
    );
  });

  // Without an ungrouped bucket of its own, ungrouped cards would render directly
  // beneath the last group and read as members of it.
  it("does not lose a project whose group is not in the group list", async () => {
    const state = await buildState([project("a", "ghost")], [], undefined, offline);
    const all = state.groups.flatMap((group) => group.projects.map((item) => item.name));
    assert.deepEqual(all, ["a"]);
  });

  it("does not duplicate a project that is already ungrouped", async () => {
    const state = await buildState([project("a"), project("b", "ghost")], [], undefined, offline);
    const all = state.groups.flatMap((group) => group.projects.map((item) => item.name));
    assert.deepEqual(all.sort(), ["a", "b"]);
  });

  it("emits an ungrouped bucket when there are no groups at all", async () => {
    const state = await buildState([], [], undefined, offline);
    // The empty state still needs a section, otherwise the webview has no drop
    // target for moving a project out of a group.
    assert.deepEqual(
      state.groups.map((group) => group.name),
      [""],
    );
    assert.equal(state.groups[0].isDefault, true);
  });
});

describe("buildState worktrees", () => {
  const listing = (worktreePath: string): ParsedWorktree[] => [
    {
      path: projectDir,
      branch: "refs/heads/main",
      head: "a".repeat(40),
      locked: false,
      missing: false,
    },
    {
      path: worktreePath,
      branch: "refs/heads/wt/feature",
      head: "b".repeat(40),
      locked: false,
      missing: false,
    },
  ];

  it("attaches the worktrees git reports, minus the repository root", async () => {
    const wt = path.join(root, "web-storefront-wt");
    await mkdir(wt, { recursive: true });

    const state = await buildState([project("web-storefront")], [], undefined, {
      hasWorkspace: false,
      readWorktrees: () => listing(wt),
      isLinkedWorktree: () => false,
    });

    const item = state.groups[0].projects[0];
    assert.equal(item.worktrees.length, 1);
    assert.equal(item.worktrees[0].label, "wt/feature");
    assert.equal(item.worktrees[0].exists, true);
    assert.equal(state.worktreeCount, 1);
  });

  it("counts worktrees across every project", async () => {
    const wt = path.join(root, "web-storefront-wt");
    const second = path.join(root, "admin-dashboard");
    await mkdir(wt, { recursive: true });
    // Both projects must exist on disk; a missing folder is never inspected.
    await mkdir(second, { recursive: true });

    const state = await buildState(
      [project("web-storefront"), project("admin-dashboard")],
      [],
      undefined,
      {
        hasWorkspace: false,
        // The listing is anchored on whichever project is being read, so each one
        // reports a single worktree and the total must add up.
        readWorktrees: (projectPath) => [
          {
            path: projectPath,
            branch: "refs/heads/main",
            head: "a".repeat(40),
            locked: false,
            missing: false,
          },
          {
            path: wt,
            branch: "refs/heads/wt/feature",
            head: "b".repeat(40),
            locked: false,
            missing: false,
          },
        ],
        isLinkedWorktree: () => false,
      },
    );

    assert.equal(state.worktreeCount, 2);
  });

  // A linked worktree's `.git` is a file. Expanding it would list its siblings
  // from the same repository, which is not the hierarchy the card implies.
  it("does not expand a project that is itself a linked worktree", async () => {
    const state = await buildState([project("web-storefront")], [], undefined, {
      hasWorkspace: false,
      readWorktrees: () => listing(path.join(root, "elsewhere")),
      isLinkedWorktree: () => true,
    });

    const item = state.groups[0].projects[0];
    assert.deepEqual(item.worktrees, []);
    assert.equal(item.isWorktree, true);
    assert.equal(state.worktreeCount, 0);
  });

  it("shows no worktrees for a folder that is gone", async () => {
    const state = await buildState([project("deleted")], [], undefined, {
      hasWorkspace: false,
      readWorktrees: () => listing(path.join(root, "deleted-wt")),
      isLinkedWorktree: () => false,
    });

    assert.deepEqual(state.groups[0].projects[0].worktrees, []);
    assert.equal(state.worktreeCount, 0);
  });

  it("defaults to no worktrees when no reader is supplied", async () => {
    const state = await buildState([project("web-storefront")], [], undefined, offline);
    assert.deepEqual(state.groups[0].projects[0].worktrees, []);
    assert.equal(state.worktreeCount, 0);
  });
});
