import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normDoi, normTitle, yearOfDate, displayDate, makeLibraryIndex, filterByRead, unreadTotal,
  abstractFromInverted, cleanHtml, tidyAbstract, feedAbstractUseful, saveButtons, opml,
} from "../content/lib/feeds.mjs";

test("normDoi removes the URL prefix, the doi: label, case and trailing punctuation", () => {
  assert.equal(normDoi("https://doi.org/10.1038/S41746-026-03575-5."), "10.1038/s41746-026-03575-5");
  assert.equal(normDoi("doi: 10.1/X"), "10.1/x");
  assert.equal(normDoi("  "), "");
});

test("normTitle ignores case, tags, entities and punctuation", () => {
  assert.equal(normTitle("  <i>Patient</i> Interaction &amp; AI:  A Study! "), "patient interaction ai a study");
  assert.equal(normTitle("Signal &amp; Noise"), "signal noise");
});

test("yearOfDate takes the first four-digit year", () => {
  assert.equal(yearOfDate("2026-12-09 2026-12-09 00:00:00"), "2026");
  assert.equal(yearOfDate("n.d."), "");
  assert.equal(yearOfDate(""), "");
});

test("displayDate keeps the calendar day and drops the time", () => {
  assert.equal(displayDate("2026-12-10 00:00:00"), "2026-12-10");
  assert.equal(displayDate("2026-12-10 2026-12-10 00:00:00"), "2026-12-10");
  assert.equal(displayDate("2026-12"), "2026-12");
  assert.equal(displayDate(""), "");
});

test("the library index matches by DOI, or by title and year only without a DOI", () => {
  const ix = makeLibraryIndex([
    { id: 2, doi: "10.1/A", title: "X", date: "2020" },
    { id: 3, doi: "", title: "Y", date: "2021" },
    { id: 4, doi: "10.1/A", title: "X again", date: "2020" },
  ]);
  assert.equal(ix.size, 3);
  assert.equal(ix.find({ doi: "10.1/a" }), 2);
  assert.equal(ix.find({ doi: "10.1/zzz", title: "Y", date: "2021" }), null);
  assert.equal(ix.find({ doi: "", title: "y", date: "2021" }), 3);
  assert.equal(ix.find({ doi: "", title: "y", date: "2022" }), null);
  assert.equal(ix.find({ doi: "", title: "", date: "2021" }), null);
});

test("filterByRead returns the items of the mode", () => {
  const items = [{ id: 1, isRead: false }, { id: 2, isRead: true }];
  assert.deepEqual(filterByRead(items, "unread").map((i) => i.id), [1]);
  assert.deepEqual(filterByRead(items, "read").map((i) => i.id), [2]);
  assert.deepEqual(filterByRead(items, "all").map((i) => i.id), [1, 2]);
});

test("unreadTotal adds the counts of feed rows and of Zotero feeds", () => {
  assert.equal(unreadTotal([{ unreadCount: 2 }, { unreadCount: 0 }, { unreadCount: 5 }]), 7);
  assert.equal(unreadTotal([{ unread: 8 }, { unreadCount: 2 }, { unread: 0 }]), 10);
  assert.equal(unreadTotal([]), 0);
});

test("abstractFromInverted rebuilds the text in position order", () => {
  assert.equal(abstractFromInverted({ B: [1], A: [0], D: [3], C: [2] }), "A B C D");
  assert.equal(abstractFromInverted({ A: [0], B: [2] }), "A B");
  assert.equal(abstractFromInverted(null), "");
});

test("cleanHtml strips tags, decodes entities and collapses whitespace", () => {
  assert.equal(cleanHtml("<p>One &amp; two</p><p>three</p>"), "One & two three");
  assert.equal(cleanHtml("It&#39;s&nbsp;fine"), "It's fine");
  assert.equal(cleanHtml(""), "");
});

test("tidyAbstract removes a leading Abstract label", () => {
  assert.equal(tidyAbstract("Abstract\n Artificial intelligence"), "Artificial intelligence");
  assert.equal(tidyAbstract("ABSTRACT: Text"), "Text");
  assert.equal(tidyAbstract("Text"), "Text");
});

test("feedAbstractUseful rejects short text and boilerplate", () => {
  const title = "Patient interaction with AI based decision support systems";
  assert.equal(feedAbstractUseful("short", title), false);
  assert.equal(feedAbstractUseful(`npj Digital Medicine, Published online: 09 December 2026; doi:10.1038/x. ${title}`, title), false);
  assert.equal(feedAbstractUseful("x".repeat(320), title), true);
});

test("saveButtons gives the action for each state", () => {
  assert.deepEqual(saveButtons({ saved: false, hasNote: false, vaultReady: true }), {
    primary: { action: "save-note", label: "Save and create note" },
    secondary: { action: "save", label: "Save only" }, noteReason: "",
  });
  assert.deepEqual(saveButtons({ saved: true, hasNote: false, vaultReady: true }), {
    primary: { action: "create-note", label: "Create note" },
    secondary: { action: "open-item", label: "Open item" }, noteReason: "",
  });
  assert.deepEqual(saveButtons({ saved: true, hasNote: true, vaultReady: true }), {
    primary: { action: "open-note", label: "Open note" },
    secondary: { action: "open-item", label: "Open item" }, noteReason: "",
  });
  assert.deepEqual(saveButtons({ saved: false, hasNote: false, vaultReady: false }), {
    primary: { action: "save", label: "Save" }, secondary: null,
    noteReason: "Set a vault folder in the gam settings to create notes.",
  });
  assert.deepEqual(saveButtons({ saved: true, hasNote: false, vaultReady: false }), {
    primary: { action: "open-item", label: "Open item" }, secondary: null,
    noteReason: "Set a vault folder in the gam settings to create notes.",
  });
});

test("opml escapes the name and the URL", () => {
  const text = opml([{ name: "A & B", url: "https://x.test/?a=1&b=2" }]);
  assert.match(text, /<opml version="2.0">/);
  assert.match(text, /text="A &amp; B"/);
  assert.match(text, /xmlUrl="https:\/\/x\.test\/\?a=1&amp;b=2"/);
  assert.match(text, /type="rss"/);
});
