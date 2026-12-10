import { test } from "node:test";
import assert from "node:assert/strict";
import { itemFields, frontmatterChanges, updateFrontmatter } from "../content/lib/note-update.mjs";

const note = "---\ntitle: \"Old title\"\nauthors:\n  - \"Smith, A\"\nyear: 2020\ncitekey: smith2020\nstatus: read\ntags:\n  - topic/ai\ncustom: keep\n---\n## Summary\n\nBody text.\n";
const fields = { title: "New title", authors: ["Smith, A", "Doe, B"], year: "2021", venue: "Journal", doi: "10.1/x" };

test("itemFields reads the authors, year, venue and DOI", () => {
  const data = {
    title: "T",
    creators: [
      { creatorType: "author", firstName: "A", lastName: "Smith" },
      { creatorType: "editor", lastName: "Ed" },
    ],
    date: "2021-02-03",
    publicationTitle: "J",
    DOI: "10.1/X",
  };
  assert.deepEqual(itemFields(data), { title: "T", authors: ["Smith, A"], year: "2021", venue: "J", doi: "10.1/X" });
});

test("frontmatterChanges lists only the fields that differ", () => {
  assert.deepEqual(frontmatterChanges(note, fields), [
    { key: "title", old: "Old title", new: "New title" },
    { key: "authors", old: ["Smith, A"], new: ["Smith, A", "Doe, B"] },
    { key: "year", old: "2020", new: "2021" },
    { key: "venue", old: "", new: "Journal" },
    { key: "doi", old: "", new: "10.1/x" },
  ]);
});

test("updateFrontmatter changes the fields and keeps the body and unknown keys", () => {
  const { text, changes } = updateFrontmatter(note, fields);
  assert.equal(changes.length, 5);
  assert.match(text, /title: "New title"/);
  assert.match(text, /  - "Doe, B"/);
  assert.match(text, /year: 2021/);
  assert.match(text, /venue: "Journal"/);
  assert.match(text, /doi: "10\.1\/x"/);
  assert.match(text, /status: read/);
  assert.match(text, /custom: keep/);
  assert.match(text, /## Summary\n\nBody text\./);
});

test("empty Zotero values do not clear a field", () => {
  const { changes } = updateFrontmatter(note, { title: "", authors: [], year: "", venue: "", doi: "" });
  assert.deepEqual(changes, []);
});

test("a file without frontmatter is returned unchanged", () => {
  const plain = "# Note\n\nText.\n";
  assert.deepEqual(updateFrontmatter(plain, fields), { text: plain, changes: [] });
});

test("an unchanged field is not written", () => {
  const { changes } = updateFrontmatter(note, { title: "Old title", authors: ["Smith, A"], year: "2020" });
  assert.deepEqual(changes, []);
});
