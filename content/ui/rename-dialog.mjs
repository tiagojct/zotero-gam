// The "Rename citation key" command: ask for the new key, show the plan, then write.

import { renameKey } from "../rename-key.mjs";
import { notify } from "../notify.mjs";

function planText(plan) {
  const lines = [`Rename the citation key ${plan.oldKey} to ${plan.newKey}.`];
  if (plan.note) {
    lines.push(plan.note.from === plan.note.to
      ? `Note: ${plan.note.from}`
      : `Note: ${plan.note.from} -> ${plan.note.to}`);
  }
  const references = plan.files.reduce((n, file) => n + file.count, 0);
  if (plan.files.length) {
    lines.push(`${references} citation${references === 1 ? "" : "s"} in ${plan.files.length} file${plan.files.length === 1 ? "" : "s"}.`);
  }
  if (plan.children.length) lines.push(`The child note link changes to the new note path.`);
  lines.push("", "Nothing is written until you select OK.");
  return lines.join("\n");
}

/** Ask for the new key and run the rename. The menu calls this for one item. */
export async function renameKeyCommand(Gam, item) {
  const win = Gam.Zotero.getMainWindow();
  const oldKey = Gam.itemInfo(item)?.citekey;
  if (!oldKey) {
    notify(Gam.Zotero, "The item has no citation key.", false);
    return { ok: false, error: "The item has no citation key." };
  }
  const input = { value: oldKey };
  const ok = Services.prompt.prompt(
    win,
    "Rename citation key",
    `New key for "${item.getField("title")}" (now ${oldKey}):`,
    input,
    null,
    {},
  );
  if (!ok) return { ok: false, cancelled: true };
  const result = await renameKey(Gam, item, {
    newKey: input.value,
    confirm: (plan) => Services.prompt.confirm(win, "Rename citation key", planText(plan)),
  });
  if (result.cancelled) return result;
  if (!result.ok) {
    notify(Gam.Zotero, result.error, false);
    return result;
  }
  const count = result.files.reduce((n, file) => n + file.count, 0);
  notify(Gam.Zotero, `Renamed ${oldKey} to ${result.note ? result.note.to.replace(/\.md$/, "").split("/").pop() : input.value}. ${count} citation${count === 1 ? "" : "s"} updated.`, true);
  return result;
}
