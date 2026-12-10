// The Feeds window. It reads window.arguments[0] ({Gam, api}) and renders from the API object.
// The window follows the theme of Zotero; all text goes in with textContent.
"use strict";

(function () {
  const NS = "http://www.w3.org/1999/xhtml";
  const io = window.arguments[0].wrappedJSObject || window.arguments[0];
  const { Gam, api } = io;
  const Zotero = Gam.Zotero;
  const FILTERS = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "read", label: "Read" },
  ];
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
  let itemsPane = null;
  let itemsHead = null;
  let itemsListBox = null;
  let previewPane = null;
  let markReadButton = null;
  let markUnreadButton = null;
  const filterButtons = new Map();

  function h(tag, text, className) {
    const element = document.createElementNS(NS, tag);
    if (text) element.textContent = text;
    if (className) element.setAttribute("class", className);
    return element;
  }

  function selectedFeed() {
    return state.feeds.find((feed) => feed.id === state.feedID) || null;
  }

  function visibleItems() {
    return api.filterByRead(state.items, state.filter);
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

    itemsPane = h("div", null, "gam-pane gam-items-pane");
    itemsPane.id = "gam-item-list";
    itemsHead = h("div", null, "gam-pane-head");
    const filters = h("div", null, "gam-filters");
    for (const filter of FILTERS) {
      const button = h("button", filter.label, "gam-filter");
      button.type = "button";
      button.setAttribute("data-filter", filter.id);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => {
        state.filter = filter.id;
        renderItems();
        renderPreview(state.selectedItem);
      });
      filterButtons.set(filter.id, button);
      filters.append(button);
    }
    const actions = h("div", null, "gam-actions");
    markReadButton = h("button", "Mark all read", "gam-action");
    markReadButton.type = "button";
    markReadButton.addEventListener("click", () => markAll(true));
    markUnreadButton = h("button", "Mark all unread", "gam-action");
    markUnreadButton.type = "button";
    markUnreadButton.addEventListener("click", () => markAll(false));
    actions.append(markReadButton, markUnreadButton);
    itemsListBox = h("div", null, "gam-list");
    itemsPane.append(itemsHead, filters, actions, itemsListBox);

    previewPane = h("div", null, "gam-pane gam-preview");
    previewPane.id = "gam-preview";
    previewPane.append(h("div", "Select an item", "gam-empty"));

    columns.append(feedsPane, itemsPane, previewPane);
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

  function renderItems() {
    const feed = selectedFeed();
    itemsHead.textContent = feed ? feed.name : "Select a feed";
    const visible = visibleItems();
    for (const filter of FILTERS) {
      const button = filterButtons.get(filter.id);
      button.classList.toggle("selected", state.filter === filter.id);
      button.setAttribute("aria-pressed", String(state.filter === filter.id));
    }
    const hasUnread = state.items.some((item) => !item.isRead);
    const hasRead = state.items.some((item) => item.isRead);
    markReadButton.hidden = !hasUnread;
    markUnreadButton.hidden = !hasRead;
    if (!feed) {
      itemsListBox.replaceChildren(h("div", "Select a feed", "gam-empty"));
      return;
    }
    if (!visible.length) {
      itemsListBox.replaceChildren(h("div", "No items in this filter.", "gam-empty"));
      return;
    }
    itemsListBox.replaceChildren();
    for (const item of visible) {
      itemsListBox.append(itemRow(item));
    }
    if (!visible.some((item) => item.id === state.itemID)) {
      state.itemID = null;
      state.selectedItem = null;
    }
  }

  function itemRow(item) {
    const fields = api.itemFields(item);
    const row = h("div", null, "gam-item-row");
    if (item.id === state.itemID) row.classList.add("selected");
    if (!item.isRead) row.classList.add("unread");
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", fields.title || "Untitled");

    const dot = h("button", null, "gam-dot");
    dot.type = "button";
    dot.classList.add(item.isRead ? "read" : "unread");
    dot.setAttribute("aria-label", item.isRead ? "Mark unread" : "Mark read");
    dot.title = dot.getAttribute("aria-label");
    dot.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleRead(item);
    });
    row.append(dot);

    const text = h("div", null, "gam-item-text");
    text.append(h("div", fields.title || "(no title)", "gam-item-title"));
    const meta = [fields.venue, fields.date].filter(Boolean).join(" · ");
    if (meta) text.append(h("div", meta, "gam-item-meta"));
    row.append(text);

    const choose = () => selectItem(item);
    row.addEventListener("click", choose);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose();
      }
    });
    return row;
  }

  function selectItem(item) {
    state.itemID = item.id;
    state.selectedItem = item;
    renderItems();
    renderPreview(item);
  }

  function previewLink(url, text) {
    const link = h("a", text, "gam-preview-link");
    link.href = url;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      Zotero.launchURL(url);
    });
    return link;
  }

  function renderAbstract(box, entry) {
    box.replaceChildren();
    if (!entry?.text || entry.source === "none") {
      box.append(h("div", "No abstract available.", "gam-empty"));
      return;
    }
    const labels = { openalex: "Abstract (OpenAlex)", crossref: "Abstract (Crossref)", feed: "Abstract (feed)" };
    box.append(h("div", labels[entry.source] || "Abstract", "gam-preview-label"));
    box.append(h("div", entry.text, "gam-preview-abstract"));
  }

  function renderPreview(item) {
    const token = ++state.abstractToken;
    previewPane.replaceChildren();
    if (!item) {
      previewPane.append(h("div", "Select an item", "gam-empty"));
      return;
    }
    const fields = api.itemFields(item);
    previewPane.append(h("div", fields.title || "(no title)", "gam-preview-title"));
    if (fields.authors.length) previewPane.append(h("div", fields.authors.join("; "), "gam-preview-authors"));
    const meta = [fields.venue, fields.date].filter(Boolean).join(" · ");
    if (meta) previewPane.append(h("div", meta, "gam-preview-meta"));
    const links = h("div", null, "gam-preview-links");
    if (fields.doi) links.append(previewLink(`https://doi.org/${encodeURI(fields.doi)}`, `doi:${fields.doi}`));
    if (/^https?:\/\//i.test(fields.url)) links.append(previewLink(fields.url, "Source"));
    if (links.childNodes.length) previewPane.append(links);

    const box = h("div", null, "gam-abstract");
    previewPane.append(box);
    const key = api.normDoi(fields.doi) || `item:${item.id}`;
    const cached = state.abstractCache.get(key);
    if (cached) {
      renderAbstract(box, cached);
      return;
    }
    box.append(h("div", "Loading abstract…", "gam-empty"));
    api.abstractFor(Zotero, fields).then((entry) => {
      if (token !== state.abstractToken) return;
      state.abstractCache.set(key, entry);
      renderAbstract(box, entry);
    }).catch((error) => {
      if (token !== state.abstractToken) return;
      renderAbstract(box, { text: "", source: "none" });
      Zotero.logError(error);
    });
  }

  async function toggleRead(item) {
    try {
      await item.toggleRead(!item.isRead);
      await reload();
    } catch (error) {
      Zotero.logError(error);
    }
  }

  async function markAll(read) {
    const feed = selectedFeed();
    if (!feed) return;
    try {
      if (read) await api.markAllRead(Zotero, feed.id);
      else await api.markAllUnread(Zotero, feed.id);
      await reload();
    } catch (error) {
      Zotero.logError(error);
    }
  }

  async function loadItems() {
    const feed = selectedFeed();
    state.items = feed ? await api.feedItems(Zotero, feed.id) : [];
    const visible = visibleItems();
    if (!visible.some((item) => item.id === state.itemID)) {
      state.itemID = visible[0]?.id ?? null;
      state.selectedItem = visible[0] ?? null;
    }
    renderItems();
    renderPreview(state.selectedItem);
  }

  async function reload() {
    state.feeds = await api.feedList(Zotero);
    if (!state.feeds.some((feed) => feed.id === state.feedID)) {
      const first = state.feeds.find((feed) => feed.unread > 0) || state.feeds[0];
      state.feedID = first ? first.id : null;
    }
    renderFeeds();
    await loadItems();
  }

  async function selectFeed(id) {
    state.feedID = id;
    state.itemID = null;
    state.selectedItem = null;
    renderFeeds();
    await loadItems();
  }

  async function run(action) {
    try {
      await action();
    } catch (error) {
      Zotero.logError(error);
    }
  }

  async function load() {
    buildWindow();
    state.feeds = await api.feedList(Zotero);
    const first = state.feeds.find((feed) => feed.unread > 0) || state.feeds[0];
    state.feedID = first ? first.id : null;
    renderFeeds();
    await loadItems();
  }

  window.addEventListener("load", () => {
    load().catch((error) => {
      const rootBox = document.getElementById("gam-feeds-root");
      rootBox.replaceChildren(h("div", error?.message || String(error), "gam-empty"));
      Zotero.logError(error);
    });
  });
})();
