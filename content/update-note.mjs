// Update the metadata in existing literature notes, from Zotero items, with a preview and a log.
// Uses IOUtils and the vault of Gam. The body of a note is never changed.

import { joinPath } from "./lib/paths.mjs";
import { itemFields, updateFrontmatter } from "./lib/note-update.mjs";
import { notify } from "./notify.mjs";

const LOG = "gam-notes.jsonl";

function noteFor(Gam, item) {
  const index = Gam.state.index;
  if (!index) return null;
  const info = Gam.itemInfo(item);
  const note = index.noteFor({ citekey: info.citekey, itemKey: info.itemKey })
    || index.noteForDoi(info.doi);
  if (!note) return null;
  // A note whose frontmatter names another item is not this item's note.
  if (note.itemKey && info.itemKey && note.itemKey !== info.itemKey) return null;
  return note;
}

/**
 * The rows of a metadata update: [{id, path, title, changes, text, error}].
 * A row with an error is shown and is not written. Items without a note or without changes give
 * no row. text is the whole new file when the row has changes.
 */
export async function planUpdates(Gam, items) {
  const rows = [];
  for (const item of items || []) {
    if (!item?.isRegularItem?.() || item.isInTrash?.()) continue;
    const note = noteFor(Gam, item);
    if (!note) continue;
    const path = joinPath(Gam.prefs.vault(), note.path);
    let current;
    try {
      current = await IOUtils.readUTF8(path);
    } catch (e) {
      rows.push({
        id: item.id,
        path: note.path,
        title: note.title,
        changes: [],
        text: "",
        error: `The note cannot be read: ${e?.message || e}`,
      });
      continue;
    }
    const fields = itemFields(item.toJSON());
    const updated = updateFrontmatter(current, fields);
    if (!updated.changes.length) continue;
    rows.push({
      id: item.id,
      path: note.path,
      title: note.title,
      changes: updated.changes,
      text: updated.text,
      error: "",
    });
  }
  return rows;
}

/** Write the chosen rows and append their changes to the log. Returns {written, errors}. */
export async function applyUpdates(Gam, rows) {
  const errors = [];
  const logLines = [];
  let written = 0;
  for (const row of rows || []) {
    if (row.error || !row.text) continue;
    const path = joinPath(Gam.prefs.vault(), row.path);
    try {
      await IOUtils.writeUTF8(path, row.text, { tmpPath: `${path}.tmp` });
      written += 1;
      for (const change of row.changes) {
        logLines.push(JSON.stringify({
          date: new Date().toISOString(),
          path: row.path,
          key: change.key,
          old: change.old,
          new: change.new,
        }));
      }
    } catch (e) {
      errors.push(`${row.path}: ${e?.message || e}`);
    }
  }
  if (logLines.length) {
    try {
      const logPath = joinPath(Gam.Zotero.DataDirectory.dir, LOG);
      await IOUtils.writeUTF8(logPath, `${logLines.join("\n")}\n`, { mode: "appendOrCreate" });
    } catch (e) {
      errors.push(`The log could not be written: ${e?.message || e}`);
    }
  }
  if (written) await Gam.refresh({ force: true });
  return { written, errors };
}

/** Plan, confirm and apply the metadata update. confirm(rows) returns the chosen ids or null. */
export async function updateNotes(Gam, items, { confirm }) {
  const rows = await planUpdates(Gam, items);
  if (!rows.length) {
    notify(Gam.Zotero, "No note metadata to update.", true);
    return { written: 0, errors: [] };
  }
  const chosen = await confirm(rows);
  if (chosen == null) return { written: 0, errors: [] };
  const wanted = new Set(chosen);
  const result = await applyUpdates(Gam, rows.filter((row) => wanted.has(row.id)));
  const lines = [];
  if (result.written) lines.push(`${result.written} note${result.written === 1 ? "" : "s"} updated.`);
  if (result.errors.length) lines.push(...result.errors);
  notify(Gam.Zotero, lines.join("\n") || "No note was updated.", !result.errors.length);
  return result;
}
