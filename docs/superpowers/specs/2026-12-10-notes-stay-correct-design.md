# Notes stay correct (gam 1.0)

Date: 2026-12-10. Status: approved in conversation ("proceed"). Target version: 1.0.0.

## Intent

1.0 is the note-maintenance release. A Zotero item and its literature note stay in step:
update the note metadata from Zotero, rename a citation key and its references, and see what is
wrong in one health check. The rule "gam never changes an existing vault file" becomes "gam
changes an existing note only through a command that shows every change first".

## Features

### Update note metadata

- Item menu "Update note metadata…" for selected regular items that have a literature note.
- Fields: title, authors, year, venue, doi. Only non-empty Zotero values are written.
- A preview lists each note and each changed field (old -> new) with a checkbox. Nothing is written
  until Apply.
- Only the frontmatter changes. The body, the status, the tags, unknown frontmatter keys and the
  file name stay as they are.
- Every applied change goes to `gam-notes.jsonl` in the Zotero data folder: date, path, field, old,
  new.
- The vault index is refreshed after the writes.

### Rename a citation key

- Item menu "Rename citation key…" for one regular item with a key.
- gam asks for the new key, refuses a key that is taken in the library or the vault, and shows a
  preview: the note file (old -> new path), every vault file and the number of references.
- On Apply: the Zotero key is saved, the note file is renamed (never overwriting), the note's
  `citekey` is updated, wikilinks (`[[key]]`, `[[key|alias]]`, `[[key#heading]]`), Pandoc
  (`@key`, `[@key]`, `[@{key}]`) and the child note's obsidian:// link are updated. Every change is
  logged.
- The key watch still warns about changes made by other tools.

### Health check

- Tools > Health check… opens a read-only window with:
  - vault and index state, number of notes and links;
  - notes whose Zotero item is gone (orphan notes);
  - items whose linked note file is missing;
  - keys that two items share, and notes whose citekey is not in the library;
  - feeds whose last refresh failed, with Zotero's message.
- Orphan notes can be opened in Obsidian from the list.
- No fix action in 1.0; the list is the map for the next pass.

### Deferred gaps closed

- The Feeds window title in the locale file where possible, the Saved badge timing, the settings
  dialog parent, the failed-load notifier, and the OPML/no-feeds tests.

## Non-goals

- Generating note content with an LLM. That is 1.1, creation-time only and marked as a draft.
- Auto-updating notes when Zotero changes; every write is a command.
- Changing a note body.
- Relinking an orphan note to an item automatically.

## Anti-goals

- A silent write to a note.
- A key rename that leaves a broken wikilink.
- Losing a frontmatter key that gam does not know.
- A health check that changes anything.

## Code

- `content/lib/note-update.mjs`: pure field extraction, diff, frontmatter rewrite.
- `content/update-note.mjs`: Zotero adapter, preview, atomic writes, log.
- `content/ui/update-dialog.mjs`, `content/update.xhtml`, `content/update.js`: the preview.
- `content/lib/key-rename.mjs`: pure reference rewrite.
- `content/rename-key.mjs`: Zotero key, file rename, references, child note, log.
- `content/ui/rename-dialog.mjs` (preview) or a plain prompt plus preview.
- `content/lib/health.mjs`: pure report.
- `content/health.mjs`, `content/ui/health-window.mjs`, `content/health.xhtml`, `content/health.js`,
  `content/health.css`: the health window.
- Menu entries, FTL, README, version 1.0.0.

## Tests

- Frontmatter diff: scalar and list changes, identical values, empty Zotero values, missing keys,
  unknown keys preserved, body byte-identical, CRLF input.
- Reference rewrite: wikilink target, alias and heading, Pandoc and braced forms, no substring
  matches, counts, frontmatter citekey only in the note.
- Rename plan: collisions, missing note, multiple files.
- Health report: counts, orphans, missing files, duplicate keys, feed errors.
- Adapter tests with a temporary vault for update and rename.
- Manual: update one note, inspect the log, rename one key and check all links, health window in
  dark and light.
