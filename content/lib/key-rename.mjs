// Rewrite the references to a citation key when the key is renamed.
// Pure module: no Zotero or browser globals. Only citation syntax changes, never plain text.

const WIKILINK = /\[\[([^\]|#]+)((?:[|#])[^\]]*)?\]\]/g;
const PANDOC_BRACED = /(?<![\p{L}\p{N}_.@])@\{([^{}\s]+)\}/gu;
const PANDOC = /(?<![\p{L}\p{N}_.@])@([\p{L}\p{N}][\p{L}\p{N}_:.-]*)/gu;
const TRAILING = /[:.-]+$/;

/** Replace the wikilinks, aliases, headings and Pandoc citations of oldKey with newKey. */
export function renameRefs(source, oldKey, newKey) {
  let count = 0;
  let text = String(source ?? "").replace(WIKILINK, (match, target, suffix) => {
    if (target.trim() !== oldKey) return match;
    count += 1;
    return `[[${newKey}${suffix || ""}]]`;
  });
  text = text.replace(PANDOC_BRACED, (match, key) => {
    if (key !== oldKey) return match;
    count += 1;
    return `@{${newKey}}`;
  });
  text = text.replace(PANDOC, (match, raw) => {
    const base = raw.replace(TRAILING, "");
    if (base !== oldKey) return match;
    count += 1;
    return `@${newKey}${raw.slice(base.length)}`;
  });
  return { text, count };
}

/** The files of [{path, text}] that have a reference to oldKey: [{path, count, text}]. */
export function renamePlan(files, oldKey, newKey) {
  const rows = [];
  for (const file of files || []) {
    const result = renameRefs(file.text, oldKey, newKey);
    if (result.count) rows.push({ path: file.path, count: result.count, text: result.text });
  }
  return rows;
}

/**
 * Change the citekey in the frontmatter of the note itself. Later occurrences in the body are
 * left alone. Returns {text, count}.
 */
export function renameNoteCitekey(source, oldKey, newKey) {
  const text = String(source ?? "");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== "---") return { text, count: 0 };
  const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
  if (end < 0) return { text, count: 0 };
  for (let i = 1; i < end; i += 1) {
    const m = lines[i].match(/^citekey\s*:\s*(.*)$/);
    if (!m) continue;
    const value = m[1].trim().replace(/^["']|["']$/g, "");
    if (value !== oldKey) continue;
    lines[i] = `citekey: ${newKey}`;
    return { text: lines.join(eol), count: 1 };
  }
  return { text, count: 0 };
}
