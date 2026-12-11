// Rename a citation key in Zotero and in the vault: the note file, every reference and the child
// note's obsidian link. Every change is planned first and written only after confirmation.

import { joinPath } from "./lib/paths.mjs";
import { safeFileKey } from "./lib/citekey.mjs";
import { renameRefs, renameNoteCitekey } from "./lib/key-rename.mjs";
import { buildUri } from "./lib/obsidian.mjs";
import { listMarkdown } from "./vault.mjs";
import { saveCitekey, takenKeys } from "./keys.mjs";

const LOG = "gam-notes.jsonl";

function htmlEscape(s) {
  return String(s).replace(/&/g, "&amp;");
}

function failed(error) {
  return { ok: false, error: String(error?.message || error) };
}

/**
 * Plan and apply a key rename. newKey: the new citation key. taken: a Set of keys in use (the
 * adapter reads them with takenKeys when omitted). saveKey: the function that stores the Zotero
 * key (saveCitekey by default). confirm(plan) returns true to write.
 * Returns {ok:true, note, files, children}, {ok:false, cancelled:true} or {ok:false, error}.
 */
export async function renameKey(Gam, item, { newKey, taken, saveKey = saveCitekey, confirm } = {}) {
  const Zotero = Gam.Zotero;
  const oldKey = Gam.itemInfo(item).citekey;
  const key = String(newKey ?? "").trim();
  if (!oldKey) return failed("The item has no citation key.");
  if (!key) return failed("Write a new citation key.");
  if (key === oldKey) return failed("The new key is the same as the old key.");
  if (key.toLowerCase() === oldKey.toLowerCase()) {
    return failed("The new key is the same key, ignoring case.");
  }
  if (!safeFileKey(key) || /\s/.test(key)) return failed(`The key "${key}" cannot be a file name.`);
  if (!Gam.state.index) return failed(Gam.state.error || "The vault index is not ready.");

  const used = new Set(taken || await takenKeys(Gam));
  used.delete(oldKey);
  used.delete(oldKey.toLowerCase());
  if (used.has(key) || used.has(key.toLowerCase())) {
    return failed(`The key "${key}" is already used in the library or the vault.`);
  }

  const vault = Gam.prefs.vault();
  const info = Gam.itemInfo(item);
  const note = Gam.state.index.noteFor({ citekey: oldKey, itemKey: info.itemKey });
  let notePlan = null;
  if (note) {
    const from = note.path;
    let current;
    try {
      current = await IOUtils.readUTF8(joinPath(vault, from));
    } catch (e) {
      return failed(`The note cannot be read: ${e?.message || e}`);
    }
    const citekey = renameNoteCitekey(current, oldKey, key);
    const refs = renameRefs(citekey.text, oldKey, key);
    const base = from.split("/").pop();
    const to = base.toLowerCase() === `${oldKey}.md`.toLowerCase()
      ? `${from.slice(0, from.length - base.length)}${key}.md`
      : from;
    if (to !== from && await IOUtils.exists(joinPath(vault, to))) {
      return failed(`A note already exists at ${to}. Nothing was written.`);
    }
    notePlan = { from, to, text: refs.text, count: citekey.count + refs.count };
  }

  const files = [];
  for (const file of await listMarkdown(vault, Gam.prefs.exclude?.() || [])) {
    if (file.excluded || (notePlan && file.path === notePlan.from)) continue;
    const result = renameRefs(file.text, oldKey, key);
    if (result.count) files.push({ path: file.path, count: result.count, text: result.text });
  }

  const children = [];
  if (notePlan) {
    const oldUri = buildUri(Gam.prefs.vaultName(), notePlan.from);
    const newUri = buildUri(Gam.prefs.vaultName(), notePlan.to);
    const oldEscaped = htmlEscape(oldUri);
    const newEscaped = htmlEscape(newUri);
    for (const id of item.getNotes?.() || []) {
      const child = Zotero.Items.get(id);
      const html = child?.getNote?.() || "";
      if (!child || (!html.includes(oldUri) && !html.includes(oldEscaped))) continue;
      const text = html
        .split(oldUri).join(newUri)
        .split(oldEscaped).join(newEscaped)
        .split(`Obsidian: ${oldKey}`).join(`Obsidian: ${key}`);
      children.push({ id, text });
    }
  }

  const plan = { oldKey, newKey: key, note: notePlan, files, children };
  if (confirm && !(await confirm(plan))) return { ok: false, cancelled: true };

  try {
    await saveKey(Zotero, item, key);
  } catch (e) {
    return failed(`The citation key was not saved: ${e?.message || e}`);
  }
  const logs = [];
  try {
    for (const file of files) {
      await IOUtils.writeUTF8(joinPath(vault, file.path), file.text, { tmpPath: `${joinPath(vault, file.path)}.tmp` });
      logs.push({ path: file.path, key: "reference", old: oldKey, new: key, count: file.count });
    }
    if (notePlan) {
      const fromAbs = joinPath(vault, notePlan.from);
      if (notePlan.text !== undefined) {
        await IOUtils.writeUTF8(fromAbs, notePlan.text, { tmpPath: `${fromAbs}.tmp` });
      }
      if (notePlan.to !== notePlan.from) {
        await IOUtils.move(fromAbs, joinPath(vault, notePlan.to), { noOverwrite: true });
      }
      logs.push({ path: notePlan.to, key: "citekey", old: oldKey, new: key });
      if (notePlan.to !== notePlan.from) {
        logs.push({ path: notePlan.to, key: "file", old: notePlan.from, new: notePlan.to });
      }
    }
    for (const child of children) {
      const itemNote = Zotero.Items.get(child.id);
      itemNote.setNote(child.text);
      await itemNote.saveTx();
      logs.push({ path: notePlan?.to || "", key: "child", old: oldKey, new: key });
    }
    if (logs.length) {
      const now = new Date().toISOString();
      const text = logs.map((entry) => JSON.stringify({ date: now, ...entry })).join("\n");
      await IOUtils.writeUTF8(joinPath(Zotero.DataDirectory.dir, LOG), `${text}\n`, { mode: "appendOrCreate" });
    }
    await Gam.refresh({ force: true });
    return { ok: true, note: notePlan, files, children };
  } catch (e) {
    return failed(`The key was saved, but the vault was not fully updated: ${e?.message || e}`);
  }
}
