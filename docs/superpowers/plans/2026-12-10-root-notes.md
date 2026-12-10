# Root Notes Implementation Plan (gam 0.9.0)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-subagent-driven-development (recommended) or superpowers-executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let gam write literature notes at the vault root and find them by their citekey frontmatter, with no literature folder.

**Architecture:** The existing empty literature folder becomes the root mode. The vault index, which already scans every Markdown file for references, decides a file is a literature note in root mode only when its frontmatter has a citekey. Folder mode is unchanged.

**Tech Stack:** Zotero 10 plugin, Node test runner, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-root-notes-design.md`

## Global Constraints

- Folder mode must behave exactly as before.
- Root mode never treats a file without a citekey as a literature note.
- gam never overwrites an existing file.
- `npm test` must pass; version 0.9.0 at release.

---

### Task 1: Accept an empty literature folder

**Files:**
- Modify: `content/lib/paths.mjs`
- Test: `test/paths.test.mjs`

**Interfaces:**
- Produces: `checkLiteratureFolder("")` returns null (root mode); non-empty invalid values keep their error.

- [ ] **Step 1: Write the failing test**

Change the existing `checkLiteratureFolder refuses an empty, hidden or parent folder` test so that
the empty value is accepted, and keep the hidden and parent cases:

```js
test("checkLiteratureFolder accepts the empty root mode", () => {
  assert.equal(checkLiteratureFolder(""), null);
  for (const bad of [".hidden", "../outside", "a/../b", "a\\b"]) {
    assert.match(checkLiteratureFolder(bad), /^Literature folder not valid/, bad);
  }
});

test("checkLiteratureFolder accepts a folder inside the vault", () => {
  for (const ok of ["literature", "sub-sub/literature", "a b/ç"]) assert.equal(checkLiteratureFolder(ok), null, ok);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/paths.test.mjs`
Expected: FAIL, the empty value returns the old "Set the literature folder" error.

- [ ] **Step 3: Implement**

In `checkLiteratureFolder`, an empty value returns null. A value with only slashes is also empty.
Keep the hidden and backslash checks for the non-empty parts.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/paths.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content/lib/paths.mjs test/paths.test.mjs
git commit -m "Root notes: accept an empty literature folder"
```

---

### Task 2: Find root notes by their citekey

**Files:**
- Modify: `content/lib/index.mjs`
- Test: `test/index.test.mjs`

**Interfaces:**
- `buildIndex(files, {literatureFolder: ""})`: a Markdown file with a non-empty frontmatter
  `citekey` is a note, anywhere in the vault; files in excluded folders still do not count; files
  without a citekey are not notes, but their references count.
- `prefixOf("")` returns `""`; the cache keeps the mode.

- [ ] **Step 1: Write the failing tests**

Add to `test/index.test.mjs`:

```js
test("root mode: a note is a Markdown file with a citekey, anywhere in the vault", () => {
  const i = buildIndex([
    { path: "paper2026.md", text: "---\ntitle: Paper\ncitekey: paper2026\nstatus: read\n---\n## Summary\n\nS.\n" },
    { path: "daily.md", text: "---\ntitle: Day\n---\nSee [[paper2026]].\n" },
    { path: "notes/nested.md", text: "---\ncitekey: nested2026\n---\n" },
  ], { literatureFolder: "" });
  assert.equal(i.noteFor({ citekey: "paper2026" }).path, "paper2026.md");
  assert.equal(i.noteFor({ citekey: "nested2026" }).path, "notes/nested.md");
  assert.equal(i.noteFor({ citekey: "daily" }), null);
  assert.deepEqual(i.citedIn({ citekey: "paper2026" }), ["daily.md"]);
});

test("root mode: a note without a citekey is not a note, and excluded files do not count", () => {
  const i = buildIndex([
    { path: "nofm.md", text: "See [[paper2026]]." },
    { path: "archive/old.md", text: "---\ncitekey: old2026\n---\n", excluded: true },
    { path: "paper2026.md", text: "---\ncitekey: paper2026\n---\n" },
  ], { literatureFolder: "" });
  assert.equal(i.noteFor({ citekey: "nofm" }), null);
  assert.equal(i.noteFor({ citekey: "old2026" }), null);
  assert.deepEqual(i.citedIn({ citekey: "paper2026" }), ["nofm.md"]);
});

test("root mode: the cache keeps the note and the mode", () => {
  const cache = new Map();
  const text = "---\ncitekey: paper2026\n---\n";
  buildIndex([{ path: "paper2026.md", text, stamp: "s1" }], { literatureFolder: "", cache });
  const i = buildIndex([{ path: "paper2026.md", text: null, stamp: "s1" }], { literatureFolder: "", cache });
  assert.equal(i.noteFor({ citekey: "paper2026" }).path, "paper2026.md");
  const folder = buildIndex([{ path: "paper2026.md", text: null, stamp: "s1" }], { literatureFolder: "lit", cache });
  assert.equal(folder.noteFor({ citekey: "paper2026" }), null);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test test/index.test.mjs`
Expected: FAIL, root mode finds no note.

- [ ] **Step 3: Implement**

`prefixOf(literatureFolder)` returns `""` for an empty folder, else `folder + "/"`.
Pass the prefix to `analyze`. In `analyze`:

```js
const inLiterature = litPrefix ? path.startsWith(litPrefix) : path.endsWith(".md");
if (!inLiterature || !path.endsWith(".md")) return { refs, note: null };
const { data, body } = parseFrontmatter(text);
if (!litPrefix && !(typeof data.citekey === "string" && data.citekey.trim())) {
  return { refs, note: null };
}
```

Folder mode keeps its current note rule. The cache entry already stores `litPrefix`; the empty
prefix makes a folder scan and a root scan invalidate each other.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test test/index.test.mjs`
Expected: PASS, existing folder-mode tests stay green.

- [ ] **Step 5: Commit**

```bash
git add content/lib/index.mjs test/index.test.mjs
git commit -m "Root notes: find a note by its citekey frontmatter"
```

---

### Task 3: Keep an empty folder empty and write the note at the root

**Files:**
- Modify: `content/gam.mjs`
- Test: `test/plan-note.test.mjs`

**Interfaces:**
- `planNote({literatureFolder: ""})` returns `relPath: "<citekey>.md"`.
- The literature folder preference is empty when the user leaves it empty; only a missing pref
  falls back to `literature`.

- [ ] **Step 1: Write the failing test**

Add to `test/plan-note.test.mjs`:

```js
test("an empty literature folder writes the note at the vault root", () => {
  const plan = planNote({ ...base, literatureFolder: "" });
  assert.equal(plan.relPath, `${plan.citekey}.md`);
  assert.ok(!plan.relPath.startsWith("/"));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/plan-note.test.mjs`
Expected: PASS or FAIL depending on `joinPath`; if it passes, the path is already correct.
The preference change is verified by reading the code; there is no Node test for `gam.mjs`.

- [ ] **Step 3: Implement**

`joinPath` already strips the leading slash in `planNote`. In `gam.mjs`, change:

```js
literatureFolder: () => String(pref("literatureFolder") || "literature").replace(/^\/+|\/+$/g, "")
```

to keep an empty user value empty:

```js
literatureFolder: () => String(pref("literatureFolder") ?? "literature").replace(/^\/+|\/+$/g, "")
```

`scan` already passes the empty folder to `realFolderCase`, `listMarkdown` and `buildIndex`. Check
`createNote` and `planBatch` use the state folder when it is `""` (the `||` fallback yields the
same empty pref).

- [ ] **Step 4: Run the tests**

Run: `node --test test/plan-note.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content/gam.mjs test/plan-note.test.mjs
git commit -m "Root notes: keep an empty folder and write at the root"
```

---

### Task 4: Preferences, README and version 0.9.0

**Files:**
- Modify: `content/preferences.xhtml`, `locale/en-US/gam.ftl`, `README.md`, `manifest.json`, `updates.json`

- [ ] **Step 1: Update the preference text**

`locale/en-US/gam.ftl`:

```ftl
gam-pref-literature = Literature folder (empty: the vault root)
gam-pref-literature-help = A folder in the vault. New notes go here. Leave it empty to write notes at the vault root; there a note counts as literature when its frontmatter has a citekey.
```

- [ ] **Step 2: Update the README**

State that the literature folder may be empty, that notes then go to `<citekey>.md` at the root,
and that a root note counts as literature only when its frontmatter has a citekey. Mention the
exclude list for templates.

- [ ] **Step 3: Bump the version**

`manifest.json` 0.9.0; add the 0.9.0 entry to `updates.json` with the release link.

- [ ] **Step 4: Run the suite and build**

Run: `npm test`; `scripts/build.sh`.
Expected: all tests pass; `build/gam-0.9.0.xpi`.

- [ ] **Step 5: Commit**

```bash
git add content/preferences.xhtml locale/en-US/gam.ftl README.md manifest.json updates.json
git commit -m "gam 0.9.0: version and updates.json"
```

- [ ] **Step 6: Stop before the tag**

The release follows AGENTS.md after the user's word.
