import * as assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { ExtensionContext } from "vscode";
// The store only touches `globalState`, so a plain Map-backed stub is enough and
// keeps these tests free of a VS Code host.
import { ProjectStore } from "../store";
import type { Project } from "../types";

function makeStore(projects: Project[], groups: string[] = []): ProjectStore {
  const state = new Map<string, unknown>([
    ["projectRail.state", { projects: structuredClone(projects), groups: [...groups] }],
  ]);
  const context = {
    globalState: {
      get: (key: string, fallback?: unknown) => (state.has(key) ? state.get(key) : fallback),
      update: async (key: string, value: unknown) => {
        state.set(key, value);
      },
    },
  } as unknown as ExtensionContext;
  return new ProjectStore(context);
}

const at = (name: string, group = ""): Project => ({ path: `C:\\p\\${name}`, group });

const names = (store: ProjectStore, group?: string): string[] =>
  store
    .list()
    .filter((project) => group === undefined || project.group === group)
    .map((project) => project.path.split("\\").at(-1) ?? project.path);

describe("add", () => {
  it("appends new projects after the existing ones", async () => {
    const store = makeStore([at("a"), at("b")]);
    await store.add(["C:\\p\\c"]);
    // A new entry lands at the end, so existing cards do not shift.
    assert.deepEqual(names(store), ["a", "b", "c"]);
  });

  it("keeps the order of a batch", async () => {
    const store = makeStore([at("a")]);
    await store.add(["C:\\p\\b", "C:\\p\\c"]);
    assert.deepEqual(names(store), ["a", "b", "c"]);
  });

  it("still skips duplicates", async () => {
    const store = makeStore([at("a")]);
    const added = await store.add(["C:\\p\\a", "C:\\p\\b"]);
    assert.equal(added.length, 1);
    assert.deepEqual(names(store), ["a", "b"]);
  });

  it("appends into the requested group", async () => {
    const store = makeStore([at("a", "work"), at("b", "work")], ["work"]);
    await store.add(["C:\\p\\c"], "work");
    assert.deepEqual(names(store, "work"), ["a", "b", "c"]);
  });
});

describe("moveProject", () => {
  const base = () => makeStore([at("a", "g"), at("b", "g"), at("c", "g")], ["g"]);

  it("moves a project to the front", async () => {
    const store = base();
    await store.moveProject("C:\\p\\b", "g", 0);
    assert.deepEqual(names(store, "g"), ["b", "a", "c"]);
  });

  it("moves the second project above the first", async () => {
    // The reported bug: dropping the second card on the first did nothing
    // because the position was read from the wrong element.
    const store = base();
    await store.moveProject("C:\\p\\b", "g", 0);
    assert.deepEqual(names(store, "g"), ["b", "a", "c"]);
  });

  it("appends when the index is past the end", async () => {
    const store = base();
    await store.moveProject("C:\\p\\a", "g", 3);
    assert.deepEqual(names(store, "g"), ["b", "c", "a"]);
  });

  it("clamps a negative index to the front", async () => {
    const store = base();
    await store.moveProject("C:\\p\\c", "g", -5);
    assert.deepEqual(names(store, "g"), ["c", "a", "b"]);
  });

  it("keeps every project when an index is out of range", async () => {
    // An out-of-range index must never splice the entry out of the list, which
    // is what made a project look like it had disappeared.
    const store = base();
    await store.moveProject("C:\\p\\b", "g", 99);
    assert.equal(store.list().length, 3);
    assert.deepEqual(names(store, "g").sort(), ["a", "b", "c"]);
  });

  it("moves across groups, landing at the requested position", async () => {
    const store = makeStore([at("a", "one"), at("b", "two"), at("c", "two")], ["one", "two"]);
    await store.moveProject("C:\\p\\a", "two", 1);
    assert.deepEqual(names(store, "two"), ["b", "a", "c"]);
    assert.deepEqual(names(store, "one"), []);
  });

  it("creates the destination group when it does not exist yet", async () => {
    const store = makeStore([at("a")], []);
    await store.moveProject("C:\\p\\a", "new", 0);
    assert.deepEqual(store.groups(), ["new"]);
    assert.deepEqual(names(store, "new"), ["a"]);
  });

  it("is a no-op for a project that is not in the list", async () => {
    const store = base();
    await store.moveProject("C:\\p\\missing", "g", 0);
    assert.deepEqual(names(store, "g"), ["a", "b", "c"]);
  });

  // The ungrouped bucket is addressed by the empty group name.
  it("moves a project into the ungrouped bucket", async () => {
    const store = base();
    await store.moveProject("C:\\p\\a", "", 0);
    assert.deepEqual(names(store, ""), ["a"]);
    assert.deepEqual(names(store, "g"), ["b", "c"]);
  });
});

describe("moveGroup", () => {
  const base = () => makeStore([], ["one", "two", "three"]);

  it("moves a group to the front", async () => {
    const store = base();
    await store.moveGroup("three", 0);
    assert.deepEqual(store.groups(), ["three", "one", "two"]);
  });

  it("moves a group to the end", async () => {
    const store = base();
    await store.moveGroup("one", 2);
    assert.deepEqual(store.groups(), ["two", "three", "one"]);
  });

  it("ignores a group that does not exist", async () => {
    const store = base();
    await store.moveGroup("ghost", 0);
    assert.deepEqual(store.groups(), ["one", "two", "three"]);
  });

  it("clamps an index past the end", async () => {
    const store = base();
    await store.moveGroup("one", 99);
    assert.deepEqual(store.groups(), ["two", "three", "one"]);
  });

  it("keeps project membership intact", async () => {
    const store = makeStore([at("a", "one"), at("b", "two")], ["one", "two"]);
    await store.moveGroup("two", 0);
    assert.deepEqual(store.groups(), ["two", "one"]);
    assert.deepEqual(names(store, "two"), ["b"]);
    assert.deepEqual(names(store, "one"), ["a"]);
  });
});
