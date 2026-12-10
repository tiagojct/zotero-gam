import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installFakeIO, tempVault } from "./helpers/fake-io.mjs";

installFakeIO();
const { planUpdates, applyUpdates, updateNotes } = await import("../content/update-note.mjs");
const { buildIndex } = await import("../content/lib/index.mjs");

const noteText = "---\ntitle: \"Old title\"\nauthors:\n  - \"Smith, A\"\nyear: 2020\ncitekey: smith2020\nstatus: read\ncustom: keep\n---\n## Summary\n\nBody text.\n";
const data = {
  title: "New title",
  creators: [{ creatorType: "author", firstName: "A", lastName: "Smith" }],
  date: "2021-02-03",
  publicationTitle: "Journal",
  DOI: "10.1/x",
};

function setup() {
  const vault = tempVault();
  fs.mkdirSync(`${vault}/lit`, { recursive: true });
  fs.mkdirSync(`${vault}/data`, { recursive: true });
  fs.writeFileSync(`${vault}/lit/smith2020.md`, noteText);
  const index = buildIndex([{ path: "lit/smith2020.md", text: noteText }], { literatureFolder: "lit" });
  let refreshed = 0;
  const notices = [];
  const Zotero = {
    DataDirectory: { dir: `${vault}/data` },
    ProgressWindow: class {
      changeHeadline() {}
      addDescription(text) { notices.push(text); }
      show() {}
      startCloseTimer() {}
    },
  };
  const Gam = {
    Zotero,
    prefs: { vault: () => vault },
    state: { index },
    itemInfo: (item) => item.info,
    refresh: async () => { refreshed += 1; },
  };
  const item = (id, info, json = data) => ({
    id,
    key: info.itemKey,
    info,
    isRegularItem: () => true,
    isInTrash: () => false,
    toJSON: () => json,
  });
  return { Gam, vault, item, notices, refreshed: () => refreshed };
}

test("planUpdates lists the changed fields and applyUpdates rewrites only the frontmatter", async () => {
  const s = setup();
  const paper = s.item(1, { citekey: "smith2020", itemKey: "K1", doi: "10.1/x" });
  const rows = await planUpdates(s.Gam, [paper]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].changes.map((c) => c.key), ["title", "year", "venue", "doi"]);
  const result = await applyUpdates(s.Gam, rows);
  assert.equal(result.written, 1);
  assert.deepEqual(result.errors, []);
  const written = fs.readFileSync(`${s.vault}/lit/smith2020.md`, "utf8");
  assert.match(written, /title: "New title"/);
  assert.match(written, /year: 2021/);
  assert.match(written, /venue: "Journal"/);
  assert.match(written, /status: read/);
  assert.match(written, /custom: keep/);
  assert.match(written, /## Summary\n\nBody text\./);
  assert.equal(s.refreshed(), 1);
  const log = fs.readFileSync(`${s.vault}/data/gam-notes.jsonl`, "utf8");
  assert.match(log, /"path":"lit\/smith2020.md"/);
  assert.match(log, /"key":"title"/);
});

test("a note without changes gives no row; an item without a note gives no row", async () => {
  const s = setup();
  const same = s.item(1, { citekey: "smith2020", itemKey: "K1", doi: "10.1/x" }, {
    title: "Old title",
    creators: [{ creatorType: "author", firstName: "A", lastName: "Smith" }],
    date: "2020",
    publicationTitle: "",
    DOI: "",
  });
  assert.deepEqual(await planUpdates(s.Gam, [same]), []);
  const other = s.item(2, { citekey: "other2020", itemKey: "K2", doi: "" });
  assert.deepEqual(await planUpdates(s.Gam, [other]), []);
});

test("a note whose file is missing is a row with an error and is not written", async () => {
  const s = setup();
  const missingText = "---\ntitle: Missing\ncitekey: missing2020\n---\n";
  s.Gam.state.index = buildIndex([{ path: "lit/missing2020.md", text: missingText }], { literatureFolder: "lit" });
  const missing = s.item(3, { citekey: "missing2020", itemKey: "K3", doi: "" });
  const rows = await planUpdates(s.Gam, [missing]);
  assert.equal(rows.length, 1);
  assert.match(rows[0].error, /cannot be read/);
  const result = await applyUpdates(s.Gam, rows);
  assert.equal(result.written, 0);
});

test("updateNotes asks for a confirmation and writes the chosen rows", async () => {
  const s = setup();
  const paper = s.item(1, { citekey: "smith2020", itemKey: "K1", doi: "10.1/x" });
  let seen = null;
  const result = await updateNotes(s.Gam, [paper], {
    confirm: async (rows) => { seen = rows; return rows.map((row) => row.id); },
  });
  assert.equal(result.written, 1);
  assert.equal(seen.length, 1);
  assert.equal(s.refreshed(), 1);
});
