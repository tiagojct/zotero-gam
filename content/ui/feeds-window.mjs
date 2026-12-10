// The Feeds window: opening it, the API object it calls, and Zotero's feed settings dialog.

import * as adapter from "../feeds.mjs";
import { normDoi, displayDate, filterByRead, unreadTotal, opml, saveButtons } from "../lib/feeds.mjs";
import { openInObsidian } from "./common.mjs";
import { notify } from "../notify.mjs";

/** Open Zotero's own feed settings dialog. Returns its data, or null when cancelled. */
export function feedSettings(Gam, feed) {
  const main = Gam.feedWindow || Gam.Zotero.getMainWindow();
  const data = {};
  if (feed) {
    const live = Gam.Zotero.Feeds.get(feed.id);
    data.url = live.url;
    data.title = live.name;
    data.ttl = live.refreshInterval;
    data.cleanupReadAfter = live.cleanupReadAfter;
    data.cleanupUnreadAfter = live.cleanupUnreadAfter;
  }
  main.openDialog("chrome://zotero/content/feedSettings.xhtml", null, "centerscreen,modal", data);
  return data.cancelled ? null : data;
}

function makeApi(Gam) {
  return {
    ...adapter,
    normDoi,
    displayDate,
    filterByRead,
    unreadTotal,
    opml,
    saveButtons,
    notify: (text, ok) => notify(Gam.Zotero, text, ok),
    openNote: (path) => openInObsidian(Gam, path),
    feedSettings: (feed) => feedSettings(Gam, feed),
  };
}

/** Open the Feeds window, or focus the one that is open. */
export function openFeedsWindow(Gam) {
  const open = Gam.feedWindow;
  if (open && !open.closed) {
    open.focus();
    return open;
  }
  const url = new URL("../feeds.xhtml", import.meta.url).href;
  const win = Gam.Zotero.getMainWindow().openDialog(url, "gam-feeds", "chrome,centerscreen,resizable", {
    Gam,
    api: makeApi(Gam),
  });
  if (!win) return null;
  Gam.feedWindow = win;
  win.addEventListener("unload", () => {
    if (Gam.feedWindow === win) Gam.feedWindow = null;
  }, { once: true });
  return win;
}
