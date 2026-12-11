import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installFakeIO, tempVault } from "./helpers/fake-io.mjs";

installFakeIO();
const { renameKey } = await import("../content/rename-key.mjs");
const { buildIndex } = await import("../content/lib/index.mjs");
const { buildUri, childNoteHtml } = await import("../content/lib/obsidian.mjs");

const noteText = "---\ntitle: Old\ncitekey: old2020\n---\n## Summary\n\nSee [[old2020]].\n";

function setup() {
  const vault = tempVault();
  fs.mkdirSync(`${vault}/lit`, { recursive: true });
  fs.mkdirSync(`${vault}/notes`, { recursive: true });
  fs.mkdirSync(`${vault}/data`, { recursive: true });
  fs.writeFileSync(`${vault}/lit/old2020.md`, noteText);
  fs.writeFileSync(`${vault}/notes/a.md`, "Uses [[old2020|Alias]].\n");
  fs.writeFileSync(`${vault}/notes/b.md`, "Uses @old2020.\n");
  const files = [
    { path: "lit/old2020.md", text: noteText },
    { path: "notes/a.md", text: "Uses [[old2020|Alias]].\n" },
    { path: "notes/b.md", text: "Uses @old2020.\n" },
  ];
  const index = buildIndex(files, { literatureFolder: "lit" });
  let refreshed = 0;
  let savedKey = null;
  let childText = childNoteHtml("Literature note in the vault.", buildUri("v", "lit/old2020.md"), "old2020");
  const child = {
    id: 9,
    getNote: () => childText,
    setNote: (text) => { childText = text; },
    saveTx: async () => {},
  };
  const Gam = {
    Zotero: { DataDirectory: { dir: `${vault}/data` }, Items: { get: (id) => (id === 9 ? child : null) } },
    prefs: { vault: () => vault, vaultName: () => "v", exclude: () => [] },
    state: { index },
    itemInfo: () => ({ citekey: "old2020", itemKey: "K1", doi: "" }),
    refresh: async () => { refreshed += 1; },
  };
  const item = {
    id: 1, key: "K1",
    isRegularItem: () => true, isInTrash: () => false, isEditable: () => true,
    getNotes: () => [9],
  };
  const saveKey = async (Zotero, itemArg, key) => { savedKey = { item: itemArg.id, key }; };
  return { Gam, vault, item, saveKey, child: () => childText, saved: () => savedKey, refreshed: () => refreshed };
}

test("renameKey saves the key, renames the note, updates references and the child note", async () => {
  const s = setup();
  let plan = null;
  const result = await renameKey(s.Gam, s.item, {
    newKey: "new2020",
    taken: new Set(["old2020"]),
    saveKey: s.saveKey,
    confirm: async (p) => { plan = p; return true; },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(s.saved(), { item: 1, key: "new2020" });
  assert.equal(fs.existsSync(`${s.vault}/lit/old2020.md`), false);
  assert.equal(fs.existsSync(`${s.vault}/lit/new2020.md`), true);
  assert.match(fs.readFileSync(`${s.vault}/lit/new2020.md`, "utf8"), /citekey: new2020/);
  assert.match(fs.readFileSync(`${s.vault}/lit/new2020.md`, "utf8"), /\[\[new2020\]\]/);
  assert.equal(fs.readFileSync(`${s.vault}/notes/a.md`, "utf8"), "Uses [[new2020|Alias]].\n");
  assert.equal(fs.readFileSync(`${s.vault}/notes/b.md`, "utf8"), "Uses @new2020.\n");
  assert.match(s.child(), /Obsidian: new2020/);
  assert.match(s.child(), /file=lit%2Fnew2020/);
  assert.equal(s.refreshed(), 1);
  assert.ok(plan);
  assert.equal(plan.note.from, "lit/old2020.md");
  assert.equal(plan.note.to, "lit/new2020.md");
  assert.equal(plan.files.reduce((n, f) => n + f.count, 0), 2);
  assert.match(fs.readFileSync(`${s.vault}/data/gam-notes.jsonl`, "utf8"), /"key":"reference"/);
});

test("a key that differs only in case is refused", async () => {
  const s = setup();
  const result = await renameKey(s.Gam, s.item, {
    newKey: "OLD2020",
    taken: new Set(["old2020"]),
    saveKey: s.saveKey,
    confirm: async () => true,
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /same key/i);
  assert.equal(s.saved(), null);
});

test("a failed Zotero key write leaves the vault untouched", async () => {
  const s = setup();
  const result = await renameKey(s.Gam, s.item, {
    newKey: "new2020",
    taken: new Set(["old2020"]),
    saveKey: async () => { throw new Error("Zotero is read-only"); },
    confirm: async () => true,
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /read-only/);
  assert.equal(fs.existsSync(`${s.vault}/lit/old2020.md`), true);
  assert.equal(fs.existsSync(`${s.vault}/lit/new2020.md`), false);
  assert.equal(fs.readFileSync(`${s.vault}/notes/a.md`, "utf8"), "Uses [[old2020|Alias]].\n");
});

test("a taken key is refused before anything is written", async () => {
  const s = setup();
  const result = await renameKey(s.Gam, s.item, {
    newKey: "new2020",
    taken: new Set(["old2020", "new2020"]),
    saveKey: s.saveKey,
    confirm: async () => true,
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /already used/);
  assert.equal(s.saved(), null);
  assert.equal(fs.existsSync(`${s.vault}/lit/old2020.md`), true);
});

test("an existing new note path is refused before the key changes", async () => {
  const s = setup();
  fs.writeFileSync(`${s.vault}/lit/new2020.md`, "---\ntitle: Other\n---\n");
  const result = await renameKey(s.Gam, s.item, {
    newKey: "new2020",
    taken: new Set(["old2020"]),
    saveKey: s.saveKey,
    confirm: async () => true,
  });
  assert.equal(result.ok, false);
  assert.match(result.error, /exists/);
  assert.equal(s.saved(), null);
});
