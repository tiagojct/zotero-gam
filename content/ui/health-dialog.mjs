// The health check dialog: a read-only report of the vault and the library.

import { openInObsidian } from "./common.mjs";

export function showHealth(Gam, report) {
  const win = Gam.Zotero.getMainWindow();
  const io = {
    report,
    openNote: (path) => openInObsidian(Gam, path),
  };
  const url = new URL("../health.xhtml", import.meta.url).href;
  win.openDialog(url, "gam-health", "chrome,dialog,modal,centerscreen,resizable", io);
}
