# Notes Stay Correct Implementation Plan (gam 1.0)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-subagent-driven-development (recommended) or superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update note metadata, rename citation keys with their references, and show a health check, with every write previewed and logged.

**Architecture:** Pure modules decide every change; Zotero-facing modules read and write; dialogs show the plan. Existing note bodies are never changed; only the frontmatter fields in the plan are written, atomically, and logged to the Zotero data folder.

**Tech Stack:** Zotero 10 plugin, Node test runner, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-notes-stay-correct-design.md`

## Global Constraints

- Every write to an existing note is shown first and applied only after explicit confirmation.
- Only the named frontmatter fields change; body, status, tags, unknown keys and file name stay.
- A key rename never overwrites a file and never leaves a reference with the old key.
- Every applied note change goes to `gam-notes.jsonl` in the Zotero data folder.
- `npm test` passes; version 1.0.0 at release.

---

### Task 1: The frontmatter updater

**Files:**
- Create: `content/lib/note-update.mjs`
- Test: `test/note-update.test.mjs`

**Interfaces:**
- `itemFields(json) -> {title, authors, year, venue, doi}`; authors are `"Last, First"` strings.
- `frontmatterChanges(text, fields) -> [{key, old, new}]`; only non-empty new values that differ.
- `updateFrontmatter(text, fields) -> {text, changes}`; body and unknown keys preserved; a file with
  no frontmatter returns the same text and no changes.

- [ ] **Step 1: Write the failing tests**

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { itemFields, frontmatterChanges, updateFrontmatter } from "../content/lib/note-update.mjs";

const note = "---\ntitle: \"Old title\"\nauthors:\n  - \"Smith, A\"\nyear: 2020\ncitekey: smith2020\nstatus: read\ntags:\n  - topic/ai\ncustom: keep\n---\n## Summary\n\nBody text.\n";
const fields = { title: "New title", authors: ["Smith, A", "Doe, B"], year: "2021", venue: "Journal", doi: "10.1/x" };

test("itemFields reads the authors, year, venue and DOI", () => {
  const data = { title: "T", creators: [{ creatorType: "author", firstName: "A", lastName: "Smith" }, { creatorType: "editor", lastName: "Ed" }], date: "2021-02-03", publicationTitle: "J", DOI: "10.1/X" };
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
  assert.match(text, /doi: "10.1\/x"/);
  assert.match(text, /status: read/);
  assert.match(text, /custom: keep/);
  assert.match(text, /## Summary\n\nBody text\./);
});

test("empty Zotero values do not clear a field", () => {
  const { changes } = updateFrontmatter(note, { title: "", authors: [], year: "", venue: "", doi: "" });
  assert.deepEqual(changes, []);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/note-update.test.mjs`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement**

Use `parseFrontmatter` for the current values, `yamlString` for scalars, and a line-based rewrite:
replace a key's line and, for `authors`, its following `  - ` lines; insert a missing key before
the closing `---`. Keep every other line and the body byte for byte. `year` is written plain;
other values quoted.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test test/note-update.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content/lib/note-update.mjs test/note-update.test.mjs
git commit -m "1.0: frontmatter updater for note metadata"
```

---

### Task 2: Update note metadata command

**Files:**
- Create: `content/update-note.mjs`, `content/ui/update-dialog.mjs`, `content/update.xhtml`, `content/update.js`
- Modify: `content/ui/menu.mjs`, `content/gam.mjs`, `locale/en-US/gam.ftl`
- Test: `test/update-note.test.mjs`

**Interfaces:**
- `planUpdates(Gam, items) -> [{id, path, title, changes, text, error}]`
- `applyUpdates(Gam, rows) -> {written, errors}`
- `updateNotes(Gam, items, {confirm})` runs plan, confirm, apply, refresh.
- Menu entry `gam-menu-update-note`, visible for one or more regular items with a note.

- [ ] **Step 1: Write the failing adapter test**

Use `test/helpers/fake-io.mjs` and a temp vault. Build an index with a note, a fake item with the
new fields, call `updateNotes` with a confirm that returns all rows, and assert the file's
frontmatter changed while its body is identical. Add a row with a missing file and assert it is
reported, not written.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/update-note.test.mjs`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement the adapter and dialog**

The adapter reads the file, calls `updateFrontmatter`, writes with
`IOUtils.writeUTF8(path, text, { tmpPath: path + ".tmp" })`, appends to
`joinPath(Zotero.DataDirectory.dir, "gam-notes.jsonl")`, and refreshes. A note that is not found or
not readable is a row with an error, not a write. The dialog lists each note, its changes and a
checkbox; Apply returns the chosen ids. Add the item menu entry and the command in `gam.mjs`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/update-note.test.mjs`; `npm test`.
Expected: PASS.

- [ ] **Step 5: Manual check and commit**

Update one note in Zotero; inspect the note, the body, and `gam-notes.jsonl`.

```bash
git add content/update-note.mjs content/ui/update-dialog.mjs content/update.xhtml content/update.js content/ui/menu.mjs content/gam.mjs locale/en-US/gam.ftl test/update-note.test.mjs
git commit -m "1.0: update note metadata with a preview and a log"
```

---

### Task 3: Reference rewriter for a key rename

**Files:**
- Create: `content/lib/key-rename.mjs`
- Test: `test/key-rename.test.mjs`

**Interfaces:**
- `renameRefs(text, oldKey, newKey) -> {text, count}`; wikilinks, aliases, headings, Pandoc,
  braced Pandoc; no substring matches; frontmatter `citekey` is not touched here.
- `renamePlan(files, oldKey, newKey) -> [{path, count, text}]` for files with a count.

- [ ] **Step 1: Write the failing tests**

Cover `[[old]]`, `[[old|Alias]]`, `[[old#Heading]]`, `@old`, `[@old]`, `[@{old}]`, `old` inside
another word and inside another key, and the exact counts. Assert the body around each reference is
unchanged.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/key-rename.test.mjs`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement**

Use the reference syntaxes of `content/lib/refs.mjs`, with the exact key and boundaries. Keep the
alias, heading and brackets.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test test/key-rename.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content/lib/key-rename.mjs test/key-rename.test.mjs
git commit -m "1.0: rewrite citations for a renamed key"
```

---

### Task 4: Rename a citation key

**Files:**
- Create: `content/rename-key.mjs`, `content/ui/rename-dialog.mjs`
- Modify: `content/ui/menu.mjs`, `content/gam.mjs`, `locale/en-US/gam.ftl`
- Test: `test/rename-key.test.mjs`

**Interfaces:**
- `renameKey(Gam, item, {newKey, confirm})`: checks the new key is free, plans the note file
  rename, every reference and the child note, confirms, applies, logs, refreshes.
- Menu entry `gam-menu-rename-key`, visible for one regular item with a key.

- [ ] **Step 1: Write the failing adapter test**

A temp vault with a note and two files that cite it; a fake item; assert the note file is renamed,
the note's citekey changed, both references updated, a collision is refused, and the child note
link is updated.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/rename-key.test.mjs`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement**

Ask for the key with `Services.prompt.prompt`, validate it, use `takenKeys` (library and vault) and
refuse a taken key. Plan the writes and show them in a dialog. Save the Zotero key, write the
notes, rename the file with `IOUtils.move` only when the new path does not exist, update the child
note URI and label, log every change, refresh.

- [ ] **Step 4: Run the tests**

Run: `node --test test/rename-key.test.mjs`; `npm test`.
Expected: PASS.

- [ ] **Step 5: Manual check and commit**

Rename a test key; follow every wikilink; check the child note opens the new path.

```bash
git add content/rename-key.mjs content/ui/rename-dialog.mjs content/ui/menu.mjs content/gam.mjs locale/en-US/gam.ftl test/rename-key.test.mjs
git commit -m "1.0: rename a key and update its references"
```

---

### Task 5: Health check

**Files:**
- Create: `content/lib/health.mjs`, `content/health.mjs`, `content/ui/health-window.mjs`, `content/health.xhtml`, `content/health.css`, `content/health.js`
- Modify: `content/ui/menu.mjs`, `content/gam.mjs`, `locale/en-US/gam.ftl`
- Test: `test/health.test.mjs`

**Interfaces:**
- `healthReport({index, links, feeds, libraryKeys, itemKeys}) -> {notes, links, orphans, missing, duplicateKeys, unknownKeys, feedErrors}`; pure.
- `openHealthWindow(Gam)` opens the read-only window; orphan notes have an Open note button.

- [ ] **Step 1: Write the failing pure tests**

Cover counts, an orphan note (citekey not in the library), a missing link file, duplicate library
keys, a feed error, and an empty vault.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/health.test.mjs`
Expected: FAIL, module missing.

- [ ] **Step 3: Implement the report and the window**

The report is pure. The adapter reads `Gam.state.index`, `Gam.state.links`, `feedList`, the library
keys and the item keys. The window follows Probatio and lists each section with counts; an empty
section says "None". Orphan rows open the note in Obsidian. Tools menu entry "Health check…".

- [ ] **Step 4: Run the tests**

Run: `node --test test/health.test.mjs`; `npm test`.
Expected: PASS.

- [ ] **Step 5: Manual check and commit**

Open the health window with the current vault; check dark mode and the counts.

```bash
git add content/lib/health.mjs content/health.mjs content/ui/health-window.mjs content/health.xhtml content/health.css content/health.js content/ui/menu.mjs content/gam.mjs locale/en-US/gam.ftl test/health.test.mjs
git commit -m "1.0: health check window"
```

---

### Task 6: Deferred gaps, README and 1.0.0

**Files:**
- Modify: `content/feeds.js`, `content/feeds.css`, `content/ui/feeds-window.mjs`, `content/health.*`, `README.md`, `manifest.json`, `updates.json`

- [ ] **Step 1: Close the small gaps**

- Feeds window title in the locale file if the XUL window can take it; otherwise document the literal.
- Build the library index before the first item render, so the Saved badge is not briefly absent.
- Pass the Feeds window as the parent of Zotero's feed settings dialog.
- Stop the notifier when `load()` fails.
- Add the no-feeds and OPML tests that do not need a parser.

- [ ] **Step 2: Update the README**

Document update note metadata, rename key, health check, the `gam-notes.jsonl` log, and the changed
write rule.

- [ ] **Step 3: Bump to 1.0.0**

`manifest.json` and `updates.json`; run `npm test` and `scripts/build.sh`.

- [ ] **Step 4: Commit**

```bash
git add README.md manifest.json updates.json content/feeds.js content/feeds.css content/ui/feeds-window.mjs content/health.* test/*.test.mjs
git commit -m "gam 1.0.0: note maintenance, health check and docs"
```

- [ ] **Step 5: Stop before the tag**

Release after the user's go, as AGENTS.md says.
