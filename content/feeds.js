// The Feeds window. It reads window.arguments[0] ({Gam, api}) and renders from the API object.
// The window follows the theme of Zotero; all text goes in with textContent.
"use strict";

(function () {
  const NS = "http://www.w3.org/1999/xhtml";
  const io = window.arguments[0].wrappedJSObject || window.arguments[0];
  const { Gam, api } = io;
  const Zotero = Gam.Zotero;
  const state = {
    feeds: [],
    feedID: null,
    items: [],
    filter: "unread",
    itemID: null,
    index: null,
    selectedItem: null,
    abstractCache: new Map(),
    abstractToken: 0,
  };
  let root = null;
  let feedListBox = null;

  function h(tag, text, className) {
    const element = document.createElementNS(NS, tag);
    if (text) element.textContent = text;
    if (className) element.setAttribute("class", className);
    return element;
  }

  function selectedFeed() {
    return state.feeds.find((feed) => feed.id === state.feedID) || null;
  }

  function buildWindow() {
    root = document.getElementById("gam-feeds-root");
    const app = h("div", null, "gam-feeds");
    app.append(h("div", "Feeds", "gam-title"));
    const columns = h("div", null, "gam-columns");

    const feedsPane = h("div", null, "gam-pane gam-feeds-pane");
    const feedsHead = h("div", null, "gam-pane-head");
    feedsHead.id = "gam-feeds-total";
    feedsPane.append(feedsHead);
    feedListBox = h("div", null, "gam-list");
    feedListBox.id = "gam-feed-list";
    feedsPane.append(feedListBox);

    const itemsPane = h("div", null, "gam-pane gam-items-pane");
    itemsPane.id = "gam-item-list";
    itemsPane.append(h("div", "Select a feed", "gam-empty"));

    const preview = h("div", null, "gam-pane gam-preview");
    preview.id = "gam-preview";
    preview.append(h("div", "Select an item", "gam-empty"));

    columns.append(feedsPane, itemsPane, preview);
    app.append(columns);
    root.append(app);
  }

  function renderFeeds() {
    feedListBox.replaceChildren();
    const total = api.unreadTotal(state.feeds);
    const head = document.getElementById("gam-feeds-total");
    head.textContent = total ? `Feeds (${total} unread)` : "Feeds";
    if (!state.feeds.length) {
      feedListBox.append(h("div", "No feeds yet.", "gam-empty"));
      return;
    }
    for (const feed of state.feeds) {
      const row = h("button", null, "gam-feed-row");
      row.type = "button";
      row.setAttribute("data-feed", String(feed.id));
      if (feed.id === state.feedID) row.classList.add("selected");
      const name = h("span", feed.name, "gam-feed-name");
      if (feed.unread > 0) name.classList.add("unread");
      row.append(name);
      if (feed.unread > 0) row.append(h("span", String(feed.unread), "gam-count"));
      if (feed.error) {
        const mark = h("span", "!", "gam-error-mark");
        mark.title = feed.error;
        row.append(mark);
      }
      row.addEventListener("click", () => selectFeed(feed.id));
      feedListBox.append(row);
    }
  }

  function renderFeedSelection() {
    const feed = selectedFeed();
    const itemsPane = document.getElementById("gam-item-list");
    itemsPane.replaceChildren(h("div", feed ? `Items of ${feed.name}` : "Select a feed", "gam-empty"));
  }

  function selectFeed(id) {
    state.feedID = id;
    renderFeeds();
    renderFeedSelection();
  }

  async function load() {
    buildWindow();
    state.feeds = await api.feedList(Zotero);
    const first = state.feeds.find((feed) => feed.unread > 0) || state.feeds[0];
    state.feedID = first ? first.id : null;
    renderFeeds();
    renderFeedSelection();
  }

  window.addEventListener("load", () => {
    load().catch((error) => {
      const rootBox = document.getElementById("gam-feeds-root");
      rootBox.replaceChildren(h("div", error?.message || String(error), "gam-empty"));
      Zotero.logError(error);
    });
  });
})();
