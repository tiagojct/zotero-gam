import { test } from "node:test";
import assert from "node:assert/strict";
import { healthReport } from "../content/lib/health.mjs";

function index(notes, paths = []) {
  return {
    notes: () => notes,
    hasPath: (path) => paths.includes(path),
  };
}

test("healthReport counts notes, links and the orphans", () => {
  const report = healthReport({
    vaultName: "v",
    index: index([
      { citekey: "known", path: "known.md", itemKey: "K1", title: "Known" },
      { citekey: "orphan", path: "orphan.md", itemKey: "K9", title: "Orphan" },
    ], ["known.md", "orphan.md"]),
    links: new Map([[1, [{ vault: "v", file: "known.md" }, { vault: "v", file: "gone.md" }]]]),
    feeds: [{ name: "F", error: "bad" }, { name: "G", error: "" }],
    keys: new Map([[1, "known"], [2, "known"], [3, "other"]]),
    itemKeys: new Set(["K1"]),
  });
  assert.equal(report.noteCount, 2);
  assert.equal(report.linkCount, 2);
  assert.deepEqual(report.orphans.map((n) => n.citekey), ["orphan"]);
  assert.deepEqual(report.missing, ["gone.md"]);
  assert.deepEqual(report.duplicateKeys, [{ key: "known", count: 2 }]);
  assert.deepEqual(report.unknownKeys.map((n) => n.citekey), ["orphan"]);
  assert.deepEqual(report.feedErrors, [{ name: "F", error: "bad" }]);
});

test("healthReport says when the index is not ready", () => {
  const report = healthReport({ vaultName: "v", index: null, links: new Map(), feeds: [], keys: new Map(), itemKeys: new Set() });
  assert.match(report.error, /not ready/);
  assert.equal(report.noteCount, 0);
});

test("links in another vault are not missing files in this vault", () => {
  const report = healthReport({
    vaultName: "v",
    index: index([], []),
    links: new Map([[1, [{ vault: "other", file: "gone.md" }]]]),
    feeds: [],
    keys: new Map(),
    itemKeys: new Set(),
  });
  assert.deepEqual(report.missing, []);
});
