import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeIO } from "./helpers/fake-io.mjs";

installFakeIO();
const { feedList, itemFields, feedItems, buildLibraryIndex, abstractFor, saveFeedItem,
  markAllRead, markAllUnread, addFeed, updateFeed, removeFeed, importOpml } = await import("../content/feeds.mjs");

function makeItem(id, { doi = "10.1/A", title = "Title", date = "2026", read = false, trash = false, regular = true, creators = [] } = {}) {
  const item = {
    id, key: `K${id}`, isRead: read, isFeedItem: false,
    isRegularItem: () => regular, isInTrash: () => trash,
    getField: (f) => ({ DOI: doi, title, date, publicationTitle: "Journal", url: "https://j.test/x", abstractNote: "" }[f] || ""),
    getCreators: () => creators,
    saves: 0, reads: [],
    translate: async () => item,
    toggleRead: async (state) => { item.reads.push(state); item.isRead = state; },
    async save() { item.saves += 1; },
  };
  return item;
}

function makeZotero({ feeds = [], library = [], feed = [] } = {}) {
  const map = new Map([...library, ...feed].map((i) => [i.id, i]));
  const feedRef = { counts: 0, updateUnreadCount: async () => { feedRef.counts += 1; } };
  const Zotero = {
    Libraries: { userLibraryID: 1 },
    Feeds: {
      getAll: () => feeds,
      get: () => feedRef,
      importFromOPML: async (text) => text.includes("xmlUrl"),
    },
    Items: {
      getAll: async (libraryID) => (libraryID === 1 ? library : feed),
      get: (id) => map.get(id),
      loadDataTypes: async () => {},
    },
    DB: { executeTransaction: async (fn) => fn() },
    Feed: class {
      constructor() { this.saved = 0; }
      async saveTx() { this.saved += 1; }
      async updateFeed() {}
      async erase() { this.erased = true; }
    },
    HTTP: { request: async () => ({ status: 404, response: null }) },
    logError() {}, debug() {},
  };
  return { Zotero, feedRef };
}

test("feedList maps the feed fields", async () => {
  const f = { id: 2, name: "npj", url: "https://n.test/rss", unreadCount: 8, lastCheck: "2026-12-09", lastCheckError: null };
  assert.deepEqual(await feedList(makeZotero({ feeds: [f] }).Zotero), [
    { id: 2, name: "npj", url: "https://n.test/rss", unread: 8, lastCheck: "2026-12-09", error: "" },
  ]);
});

test("itemFields reads the fields of a feed item", () => {
  const i = makeItem(5, { creators: [{ firstName: "Ada", lastName: "Lovelace" }] });
  assert.deepEqual(itemFields(i), {
    doi: "10.1/A", title: "Title", date: "2026", venue: "Journal", url: "https://j.test/x",
    isRead: false, authors: ["Ada Lovelace"], abstractText: "", itemKey: "K5",
  });
});

test("feedItems sorts by date, newest first, empty dates last", () => {
  const s = makeZotero({ feed: [makeItem(1, { date: "2026-01-01" }), makeItem(2, { date: "" }), makeItem(3, { date: "2026-02-01" })] });
  return feedItems(s.Zotero, 2).then((items) => assert.deepEqual(items.map((i) => i.id), [3, 1, 2]));
});

test("feedItems loads the item data before the window reads the fields", async () => {
  const s = makeZotero({ feed: [makeItem(1)] });
  let loaded = 0;
  s.Zotero.Items.loadDataTypes = async (items, types) => {
    loaded += 1;
    assert.deepEqual(items.map((item) => item.id), [1]);
    assert.deepEqual(types, ["itemData"]);
  };
  await feedItems(s.Zotero, 2);
  assert.equal(loaded, 1);
});

test("buildLibraryIndex leaves out the trash and non-regular items", async () => {
  const s = makeZotero({ library: [makeItem(1), makeItem(2, { trash: true }), makeItem(3, { regular: false })] });
  const ix = await buildLibraryIndex(s.Zotero);
  assert.equal(ix.size, 1);
  assert.equal(ix.find({ doi: "10.1/a" }), 1);
});

test("abstractFor prefers OpenAlex, then Crossref, then a useful feed text", async () => {
  const oa = { abstract_inverted_index: { A: [0], study: [1] } };
  const cr = { message: { abstract: "<jats:p>Abstract</jats:p><jats:p>From Crossref.</jats:p>" } };
  const calls = [];
  const s = makeZotero();
  const request = async (url) => {
    calls.push(url);
    if (url.includes("openalex")) return oa;
    return cr;
  };
  assert.deepEqual(await abstractFor(s.Zotero, { doi: "10.1/A", title: "T", abstractText: "" }, { request }),
    { text: "A study", source: "openalex" });
  const crossrefOnly = async (url) => { if (url.includes("openalex")) throw new Error("404"); return cr; };
  assert.deepEqual(await abstractFor(s.Zotero, { doi: "10.1/A", title: "T", abstractText: "" }, { request: crossrefOnly }),
    { text: "From Crossref.", source: "crossref" });
  const none = async () => { throw new Error("offline"); };
  assert.deepEqual(await abstractFor(s.Zotero, { doi: "10.1/A", title: "T", abstractText: "x".repeat(320) }, { request: none }).then((r) => r.source), "feed");
  assert.deepEqual(await abstractFor(s.Zotero, { doi: "", title: "T", abstractText: "short" }, { request: none }),
    { text: "", source: "none" });
});

test("saveFeedItem does not translate an item already in the library, and marks it read", async () => {
  const existing = makeItem(10);
  const s = makeZotero({ library: [existing] });
  const feedItem = makeItem(1);
  let translated = 0;
  feedItem.translate = async () => { translated += 1; };
  const ix = await buildLibraryIndex(s.Zotero);
  const noteCalls = [];
  const noteWriter = async (Gam, item) => { noteCalls.push(item.id); return { path: "lit/x.md" }; };
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: ix, note: true, noteWriter });
  assert.equal(translated, 0);
  assert.deepEqual(r, { ok: true, created: false, item: existing, identified: true, note: { path: "lit/x.md" }, noteError: "", readError: "" });
  assert.deepEqual(feedItem.reads, [true]);
  assert.deepEqual(noteCalls, [10]);
});

test("a locked Zotero translate is a failure, not a save", async () => {
  const s = makeZotero();
  const feedItem = makeItem(1);
  feedItem.translate = async () => undefined;
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: await buildLibraryIndex(s.Zotero) });
  assert.equal(r.ok, false);
  assert.match(r.error, /locked/i);
  assert.deepEqual(feedItem.reads, []);
});

test("saveFeedItem marks a failed translate as an error and leaves the item unread", async () => {
  const s = makeZotero();
  const feedItem = makeItem(1);
  feedItem.translate = async () => { throw new Error("no translator"); };
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: await buildLibraryIndex(s.Zotero) });
  assert.equal(r.ok, false);
  assert.match(r.error, /no translator/);
  assert.deepEqual(feedItem.reads, []);
});

test("a second save of the same feed item while one runs is refused", async () => {
  const s = makeZotero();
  const feedItem = makeItem(1);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let translations = 0;
  feedItem.translate = async () => {
    translations += 1;
    if (translations === 1) await gate;
    return { title: "summary only" };
  };
  const ix = await buildLibraryIndex(s.Zotero);
  const first = saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: ix });
  const second = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: ix });
  release();
  const r = await first;
  assert.equal(second.ok, false);
  assert.match(second.error, /already running/);
  assert.equal(r.ok, true);
  assert.equal(translations, 1);
});

test("saveFeedItem uses the item that translate returns", async () => {
  const saved = makeItem(20);
  const s = makeZotero();
  const feedItem = makeItem(1);
  feedItem.translate = async () => saved;
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: await buildLibraryIndex(s.Zotero) });
  assert.equal(r.created, true);
  assert.equal(r.item, saved);
  assert.deepEqual(feedItem.reads, [true]);
});

test("saveFeedItem marks a save read and reports it when no item can be identified", async () => {
  const s = makeZotero();
  const feedItem = makeItem(1);
  feedItem.translate = async () => ({ title: "summary only" });
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, { libraryIndex: await buildLibraryIndex(s.Zotero) });
  assert.equal(r.ok, true);
  assert.equal(r.created, true);
  assert.equal(r.identified, false);
  assert.equal(r.item, null);
  assert.deepEqual(feedItem.reads, [true]);
});

test("a note that fails leaves the save done and reports the note error", async () => {
  const saved = makeItem(20);
  const s = makeZotero();
  const feedItem = makeItem(1);
  feedItem.translate = async () => saved;
  const r = await saveFeedItem({ Zotero: s.Zotero }, feedItem, {
    libraryIndex: await buildLibraryIndex(s.Zotero), note: true,
    noteWriter: async () => { throw new Error("vault is read-only"); },
  });
  assert.equal(r.ok, true);
  assert.equal(r.created, true);
  assert.match(r.noteError, /vault is read-only/);
  assert.deepEqual(feedItem.reads, [true]);
});

test("markAllRead saves each unread item once and updates the count once", async () => {
  const a = makeItem(1, { read: false });
  const b = makeItem(2, { read: true });
  const c = makeItem(3, { read: false });
  const s = makeZotero({ feed: [a, b, c] });
  assert.equal(await markAllRead(s.Zotero, 2), 2);
  assert.equal(a.saves, 1);
  assert.equal(c.saves, 1);
  assert.equal(b.saves, 0);
  assert.equal(s.feedRef.counts, 1);
});

test("markAllUnread saves each read item once and updates the count once", async () => {
  const a = makeItem(1, { read: true });
  const b = makeItem(2, { read: false });
  const s = makeZotero({ feed: [a, b] });
  assert.equal(await markAllUnread(s.Zotero, 2), 1);
  assert.equal(a.saves, 1);
  assert.equal(b.saves, 0);
  assert.equal(s.feedRef.counts, 1);
});

test("feed helpers create, update, remove and import", async () => {
  const s = makeZotero();
  const feed = await addFeed(s.Zotero, { url: "https://n.test/rss", title: "N", ttl: 3600, cleanupReadAfter: 3, cleanupUnreadAfter: 30 });
  assert.equal(feed.url, "https://n.test/rss");
  assert.equal(feed.saved, 1);
  await updateFeed(s.Zotero, feed, { title: "N2", ttl: 7200 });
  assert.equal(feed.name, "N2");
  await removeFeed(feed);
  assert.ok(feed.erased);
  assert.equal(await importOpml(s.Zotero, '<outline xmlUrl="https://n.test/rss"/>'), true);
});
