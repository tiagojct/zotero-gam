// Helpers of the feeds window. Pure module: no Zotero or browser globals.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const NOTE_REASON = "Set a vault folder in the gam settings to create notes.";

/** Plain text from HTML or JATS: tags out, the common entities in, whitespace collapsed. */
export function cleanHtml(value) {
  let text = String(value ?? "");
  text = text.replace(/<[^>]*>/g, " ");
  text = text.replace(/&#(x?)([0-9a-f]+);/gi, (match, hex, number) => {
    const code = parseInt(number, hex ? 16 : 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
  });
  text = text.replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
  return text.replace(/\s+/g, " ").trim();
}

/** A DOI as an identity: no URL or doi: prefix, no case, no trailing punctuation. */
export function normDoi(value) {
  return String(value ?? "")
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim()
    .replace(/[.,;:]+$/, "")
    .toLowerCase();
}

/** A title as an identity: no case, tags, entities or punctuation. */
export function normTitle(value) {
  return cleanHtml(value)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The first four-digit year of a date field, or "". */
export function yearOfDate(value) {
  const found = String(value ?? "").match(/\b\d{4}\b/);
  return found ? found[0] : "";
}

/** A date field for the window: the calendar day, without the time Zotero stores after it. */
export function displayDate(value) {
  const text = String(value ?? "").trim();
  const found = text.match(/^(\d{4}-\d{2}-\d{2})\b/);
  return found ? found[1] : text;
}

/**
 * items: [{id, doi, title, date}] of My Library.
 * Returns {size, find({doi,title,date})}: a DOI match when the query has a DOI (an unknown DOI
 * is not saved even when a title and year match), else a title and year match. The lowest id
 * wins when two items share an identity.
 */
export function makeLibraryIndex(items) {
  const list = Array.isArray(items) ? items : [];
  const byDoi = new Map();
  const byTitleYear = new Map();
  for (const item of list) {
    const doi = normDoi(item?.doi);
    if (doi) {
      const previous = byDoi.get(doi);
      if (previous == null || item.id < previous) byDoi.set(doi, item.id);
    }
    const title = normTitle(item?.title);
    const year = yearOfDate(item?.date);
    if (title && year) {
      const key = `${title}\t${year}`;
      const previous = byTitleYear.get(key);
      if (previous == null || item.id < previous) byTitleYear.set(key, item.id);
    }
  }
  return {
    size: list.length,
    find({ doi, title, date } = {}) {
      const key = normDoi(doi);
      if (key) return byDoi.get(key) ?? null;
      const name = normTitle(title);
      const year = yearOfDate(date);
      if (!name || !year) return null;
      return byTitleYear.get(`${name}\t${year}`) ?? null;
    },
  };
}

/** The items of the mode: "unread", "read", or all of them. */
export function filterByRead(items, mode) {
  const list = Array.isArray(items) ? items : [];
  if (mode === "unread") return list.filter((i) => !i.isRead);
  if (mode === "read") return list.filter((i) => i.isRead);
  return list.slice();
}

/** The number of unread items of all feeds: feed rows use "unread", Zotero feeds "unreadCount". */
export function unreadTotal(feeds) {
  return (feeds || []).reduce((sum, feed) => sum + (Number(feed?.unread ?? feed?.unreadCount) || 0), 0);
}

/** OpenAlex abstract_inverted_index to text, in position order. */
export function abstractFromInverted(index) {
  if (!index || typeof index !== "object") return "";
  const slots = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (!Number.isInteger(position) || position < 0 || position > 100000) continue;
      slots[position] = word;
    }
  }
  return slots.filter((word) => word != null && word !== "").join(" ").replace(/\s+/g, " ").trim();
}

/** Remove a leading "Abstract" label left by a publisher. */
export function tidyAbstract(value) {
  return cleanHtml(value).replace(/^abstract(?:\s*[.:\-–—]\s*|\s+)/i, "").trim();
}

/**
 * True when a feed abstract is worth showing: at least 300 characters of text and not just
 * the title. Nature feeds, for example, send the journal, date and DOI, not an abstract.
 */
export function feedAbstractUseful(text, title) {
  const clean = cleanHtml(text);
  if (clean.length < 300) return false;
  return normTitle(clean) !== normTitle(title);
}

/**
 * The buttons of the preview for the state of the item.
 * Returns {primary: {action, label}, secondary: {action, label}|null, noteReason}.
 */
export function saveButtons({ saved = false, hasNote = false, vaultReady = false } = {}) {
  if (!vaultReady) {
    return {
      primary: saved ? { action: "open-item", label: "Open item" } : { action: "save", label: "Save" },
      secondary: null,
      noteReason: NOTE_REASON,
    };
  }
  if (!saved) {
    return {
      primary: { action: "save-note", label: "Save and create note" },
      secondary: { action: "save", label: "Save only" },
      noteReason: "",
    };
  }
  if (!hasNote) {
    return {
      primary: { action: "create-note", label: "Create note" },
      secondary: { action: "open-item", label: "Open item" },
      noteReason: "",
    };
  }
  return {
    primary: { action: "open-note", label: "Open note" },
    secondary: { action: "open-item", label: "Open item" },
    noteReason: "",
  };
}

function xmlEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** OPML 2.0 with one RSS outline per feed. feeds: [{name, url}]. */
export function opml(feeds) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head>",
    "    <title>gam feeds</title>",
    "  </head>",
    "  <body>",
  ];
  for (const feed of feeds || []) {
    const name = xmlEscape(feed?.name);
    const url = xmlEscape(feed?.url);
    lines.push(`    <outline type="rss" text="${name}" title="${name}" xmlUrl="${url}"/>`);
  }
  lines.push("  </body>", "</opml>", "");
  return lines.join("\n");
}
