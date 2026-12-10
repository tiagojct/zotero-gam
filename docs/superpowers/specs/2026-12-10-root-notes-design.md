# Notes at the vault root (gam 0.9.0)

Date: 2026-12-10. Status: approved by the user on 2026-12-10 ("After 0.8.0").
Target version: 0.9.0.

## Intent

Tiago does not want a literature folder in the vault. He wants the literature notes at the
vault root, alongside his other notes. The folder is what tells gam which Markdown files are
literature notes today, so the rule has to move to the frontmatter.

## Rule

- An empty literature folder means the vault root.
- In root mode, a literature note is a Markdown file whose frontmatter has a non-empty `citekey`,
  wherever it sits in the vault. Files in the excluded folders still do not count. Files without
  a citekey are ordinary notes: their references still count for "Cited in", but they are not
  literature notes.
- In folder mode (a non-empty literature folder), the rule does not change: every Markdown file
  in that folder is a literature note, with the file name as the citekey when the frontmatter has
  none.
- New notes go to `<citekey>.md` at the vault root in root mode.
- The setting is the existing Literature folder field, left empty. The help text says so.

## Non-goals

- A note at the root with no citekey frontmatter is not a literature note.
- The template folder is not special; a template with a literal citekey would count, so the
  exclude list is the tool for that.
- Group libraries, the feeds window and the note format are unchanged.

## Anti-goals

- Treat every Markdown file as a literature note in root mode.
- Change the result of folder mode.
- Overwrite an existing file at the root.

## Code

- `content/lib/paths.mjs`: `checkLiteratureFolder("")` returns null.
- `content/lib/index.mjs`: `prefixOf("")` returns `""`; `analyze` requires a citekey in root mode;
  the cache key includes the mode (the prefix).
- `content/gam.mjs`: `literatureFolder()` keeps an empty setting empty (only a missing pref falls
  back to `literature`); `scan` already passes the empty folder to `realFolderCase` and the index.
- `content/lib/plan-note.mjs`: `joinPath("", "<key>.md")` already yields a root path; test it.
- `content/preferences.xhtml` / `locale/en-US/gam.ftl`: the label and help.
- `README.md`: the preference and the note rule.
- Tests: `test/paths.test.mjs`, `test/index.test.mjs`, `test/plan-note.test.mjs`.

## Tests

- `checkLiteratureFolder("")` is null; hidden and parent folders still fail.
- Root mode: a root file with citekey is a note; a nested file with citekey is a note; a daily
  note without citekey is not; its references still count; the note itself is not counted.
- Root mode cache: a cached scan keeps the note.
- Folder mode is unchanged.
- `planNote` with an empty folder writes `<key>.md`, not `/<key>.md`.
