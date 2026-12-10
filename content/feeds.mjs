// The Zotero side of the feeds window: feed and item lists, abstracts, saving, read state,
// and the feed settings. No DOM; the window calls these functions through an API object.

import {
  normDoi, makeLibraryIndex, abstractFromInverted, cleanHtml, tidyAbstract, feedAbstractUseful,
} from "./lib/feeds.mjs";
import { createNote } from "./create.mjs";

function field(item, name) {
  try {
    return item?.getField?.(name) || "";
  } catch {
    return "";
  }
}

function message(error) {
  return error?.message || String(error);
}

/** The feeds of Zotero for the feed list. id is the feed library ID. */
export async function feedList(Zotero) {
  return Zotero.Feeds.getAll().map((feed) => ({
    id: feed.id,
    name: feed.name,
    url: feed.url,
    unread: feed.unreadCount,
    lastCheck: feed.lastCheck,
    error: feed.lastCheckError || "",
  }));
}

/** The fields of a feed item, or of a My Library item, for the list and the preview. */
export function itemFields(item) {
  let authors = [];
  try {
    authors = (item?.getCreators?.() || [])
      .map((creator) => creator?.name || [creator?.firstName, creator?.lastName].filter(Boolean).join(" "))
      .filter(Boolean);
  } catch {
    authors = [];
  }
  return {
    doi: field(item, "DOI"),
    title: field(item, "title"),
    date: field(item, "date"),
    venue: field(item, "publicationTitle") || field(item, "bookTitle") || field(item, "publisher"),
    url: field(item, "url"),
    isRead: !!item?.isRead,
    authors,
    abstractText: field(item, "abstractNote"),
    itemKey: item?.key || "",
  };
}

function dateOf(item) {
  return field(item, "date");
}

/** The items of a feed, newest first; items without a date go last. */
export async function feedItems(Zotero, libraryID) {
  const items = await Zotero.Items.getAll(libraryID, true, false);
  // Feed items come without itemData loaded; getField() throws for a field that is not set.
  if (items.length) await Zotero.Items.loadDataTypes(items, ["itemData"]);
  return [...items].sort((a, b) => {
    const da = dateOf(a);
    const db = dateOf(b);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return db.localeCompare(da);
  });
}

/** The regular, non-trash items of My Library as an index for the Saved marker. */
export async function buildLibraryIndex(Zotero) {
  const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID, true, false);
  const rows = [];
  for (const item of items) {
    try {
      if (!item.isRegularItem?.() || item.isInTrash?.()) continue;
    } catch {
      continue;
    }
    rows.push({ id: item.id, doi: field(item, "DOI"), title: field(item, "title"), date: field(item, "date") });
  }
  return makeLibraryIndex(rows);
}

async function getJSON(Zotero, url) {
  const xhr = await Zotero.HTTP.request("GET", url, { responseType: "json", timeout: 15000 });
  return xhr.status === 200 ? xhr.response : null;
}

async function attempt(fn) {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * The abstract of an item: OpenAlex, then Crossref, then the feed text when it is worth
 * showing. fields: {doi, title, abstractText}. Returns {text, source}.
 */
export async function abstractFor(Zotero, fields, { request } = {}) {
  const ask = request || ((url) => getJSON(Zotero, url));
  const doi = normDoi(fields?.doi);
  if (doi) {
    const work = await attempt(() => ask(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=abstract_inverted_index`));
    const openalex = tidyAbstract(abstractFromInverted(work?.abstract_inverted_index));
    if (openalex) return { text: openalex, source: "openalex" };
    const record = await attempt(() => ask(`https://api.crossref.org/works/${encodeURIComponent(doi)}`));
    const crossref = tidyAbstract(cleanHtml(record?.message?.abstract || ""));
    if (crossref) return { text: crossref, source: "crossref" };
  }
  const feed = cleanHtml(fields?.abstractText || "");
  if (feedAbstractUseful(feed, fields?.title)) return { text: tidyAbstract(feed), source: "feed" };
  return { text: "", source: "none" };
}

function isZoteroItem(value) {
  return !!value && typeof value.id === "number" && typeof value.getField === "function";
}

// The saves that run now, by feed item. A second click on a save must not translate the same
// item twice, which would put two copies in My Library.
const saving = new Set();

/**
 * Save a feed item to My Library and, optionally, create its literature note.
 * Returns {ok, created, item, identified, note, noteError, readError}, or {ok:false, error}.
 * The feed item is marked read whenever the save itself succeeded.
 */
export async function saveFeedItem(Gam, feedItem, options = {}) {
  const key = feedItem?.id ?? feedItem;
  if (saving.has(key)) return { ok: false, error: "A save is already running." };
  saving.add(key);
  try {
    return await saveFeedItemOnce(Gam, feedItem, options);
  } finally {
    saving.delete(key);
  }
}

async function saveFeedItemOnce(Gam, feedItem, { libraryIndex, note = false, noteWriter } = {}) {
  const Zotero = Gam.Zotero;
  const index = libraryIndex || await buildLibraryIndex(Zotero);
  const fields = itemFields(feedItem);
  const existingID = index.find(fields);
  let item = null;
  let created = false;
  let identified = false;

  if (existingID != null) {
    item = Zotero.Items.get(existingID) || null;
    identified = !!item;
  } else {
    let result;
    try {
      result = await feedItem.translate(Zotero.Libraries.userLibraryID);
    } catch (error) {
      return { ok: false, error: message(error) };
    }
    if (result == null) {
      return { ok: false, error: "Zotero is locked or did not save the item. Nothing was saved." };
    }
    created = true;
    if (isZoteroItem(result)) {
      item = result;
      identified = true;
    } else {
      const fresh = await buildLibraryIndex(Zotero);
      const id = fresh.find(fields);
      if (id != null) {
        item = Zotero.Items.get(id) || null;
        identified = !!item;
      }
    }
  }

  let readError = "";
  try {
    await feedItem.toggleRead(true);
  } catch (error) {
    readError = message(error);
  }

  let written = null;
  let noteError = "";
  if (note && item) {
    const writer = noteWriter || ((gam, saved) => createNote(gam, saved, { quiet: true }));
    try {
      written = await writer(Gam, item);
    } catch (error) {
      noteError = message(error);
    }
  }

  return { ok: true, created, item, identified, note: written ?? null, noteError, readError };
}

async function markAll(Zotero, libraryID, read) {
  const items = (await feedItems(Zotero, libraryID)).filter((item) => !!item.isRead !== read);
  if (!items.length) return 0;
  await Zotero.DB.executeTransaction(async () => {
    for (const item of items) {
      item.isRead = read;
      await item.save();
    }
  });
  await Zotero.Feeds.get(libraryID).updateUnreadCount();
  return items.length;
}

/**
 * Mark every unread item of the feed read in one transaction. Returns the number changed.
 * The unread count of the feed is updated once.
 */
export async function markAllRead(Zotero, libraryID) {
  return markAll(Zotero, libraryID, true);
}

/** Mark every read item of the feed unread, in one transaction. Returns the number changed. */
export async function markAllUnread(Zotero, libraryID) {
  return markAll(Zotero, libraryID, false);
}

/** Ask Zotero to fetch the feed now. */
export async function refreshFeed(feed) {
  await feed.updateFeed();
}

/** Create a feed from Zotero's feed settings data. */
export async function addFeed(Zotero, data) {
  const feed = new Zotero.Feed();
  feed.url = data.url;
  feed.name = data.title;
  feed.refreshInterval = data.ttl;
  feed.cleanupReadAfter = data.cleanupReadAfter;
  feed.cleanupUnreadAfter = data.cleanupUnreadAfter;
  await feed.saveTx();
  await feed.updateFeed();
  return feed;
}

/** Save the settings of an existing feed. */
export async function updateFeed(Zotero, feed, data) {
  if (data.title !== undefined) feed.name = data.title;
  if (data.ttl !== undefined) feed.refreshInterval = data.ttl;
  if (data.cleanupReadAfter !== undefined) feed.cleanupReadAfter = data.cleanupReadAfter;
  if (data.cleanupUnreadAfter !== undefined) feed.cleanupUnreadAfter = data.cleanupUnreadAfter;
  await feed.saveTx();
  return feed;
}

/** Remove a feed and its items from Zotero. The window confirms first. */
export async function removeFeed(feed) {
  await feed.erase();
}

/** Import an OPML document through Zotero's own importer. */
export async function importOpml(Zotero, text) {
  return Zotero.Feeds.importFromOPML(text);
}
