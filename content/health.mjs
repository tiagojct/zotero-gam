// The data of the health check, from the current Zotero and vault state.

import { healthReport } from "./lib/health.mjs";
import { feedList } from "./feeds.mjs";
import { libraryCitekeys } from "./keys.mjs";

/** Read the library item keys and the current gam state, and build the report. */
export async function collectHealth(Gam) {
  const Zotero = Gam.Zotero;
  const itemKeys = new Set();
  const allLibraries = Zotero.Libraries.getAll?.()
    || [Zotero.Libraries.get(Zotero.Libraries.userLibraryID)];
  const libraries = allLibraries.filter((lib) => lib.libraryType === "user" || lib.libraryType === "group");
  for (const library of libraries) {
    const items = await Zotero.Items.getAll(library.id, true, false);
    for (const item of items) {
      if (item?.isRegularItem?.() && !item.isInTrash?.()) itemKeys.add(item.key);
    }
  }
  let keys = Gam.state.keys;
  if (!keys) {
    const set = await libraryCitekeys(Zotero);
    keys = new Map([...set].map((key, i) => [i, key]));
  }
  const feeds = await feedList(Zotero);
  return healthReport({
    index: Gam.state.index,
    links: Gam.state.links,
    feeds,
    keys,
    itemKeys,
    vaultName: Gam.prefs.vaultName(),
  });
}
