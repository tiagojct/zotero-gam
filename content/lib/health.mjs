// The report of the health check. Pure module: no Zotero or browser globals.

/**
 * index: the vault index (notes(), hasPath()).
 * links: Map of item ID to [{vault, file}].
 * feeds: [{name, error}].
 * keys: Map of item ID to citation key (the library keys, with duplicates).
 * itemKeys: Set of the item keys of My Library.
 * vaultName: the current Obsidian vault.
 *
 * Returns counts and four lists: notes whose item is gone, linked files that do not exist, keys
 * that two items share, and notes whose citekey is not a library key.
 */
export function healthReport({
  index = null,
  links = new Map(),
  feeds = [],
  keys = new Map(),
  itemKeys = new Set(),
  vaultName = "",
} = {}) {
  const notes = index?.notes?.() || [];
  const libraryKeys = new Set([...keys.values()].filter(Boolean));
  const orphans = notes.filter((note) => {
    const byItem = note.itemKey && itemKeys.has(note.itemKey);
    return !byItem && !libraryKeys.has(note.citekey);
  });
  const unknownKeys = notes.filter((note) => !libraryKeys.has(note.citekey));

  const missing = new Set();
  let linkCount = 0;
  const vault = String(vaultName).toLowerCase();
  for (const list of links.values()) {
    for (const link of list) {
      if (String(link.vault).toLowerCase() !== vault) continue;
      linkCount += 1;
      if (index && !index.hasPath(link.file)) missing.add(link.file);
    }
  }

  const counts = new Map();
  for (const key of keys.values()) {
    if (!key) continue;
    const lower = String(key).toLowerCase();
    if (!counts.has(lower)) counts.set(lower, { key, count: 0 });
    counts.get(lower).count += 1;
  }
  const duplicateKeys = [...counts.values()].filter((entry) => entry.count > 1)
    .sort((a, b) => a.key.localeCompare(b.key));

  return {
    error: index ? "" : "The vault index is not ready.",
    noteCount: notes.length,
    linkCount,
    orphans,
    missing: [...missing].sort(),
    duplicateKeys,
    unknownKeys,
    feedErrors: (feeds || []).filter((feed) => feed.error).map((feed) => ({ name: feed.name, error: feed.error })),
  };
}
