// The preview dialog of "Update note metadata". It shows each note and each changed field; it
// writes nothing. Returns the ids of the notes the user keeps, or null when cancelled.

export function confirmUpdates(Gam, { rows }) {
  const win = Gam.Zotero.getMainWindow();
  const n = rows.length;
  const io = {
    title: "Update note metadata",
    intro: `${n} note${n === 1 ? "" : "s"} have changes from Zotero. `
      + "Only the frontmatter fields shown change; the body stays as it is. "
      + "Nothing is written until you select Update.",
    rows: rows.map((row) => ({
      id: row.id,
      path: row.path,
      title: row.title,
      changes: row.changes,
      error: row.error,
    })),
    selected: null,
  };
  const url = new URL("../update.xhtml", import.meta.url).href;
  win.openDialog(url, "gam-update", "chrome,dialog,modal,centerscreen,resizable", io);
  return io.selected;
}
