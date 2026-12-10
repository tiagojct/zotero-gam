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
    abstractPromises: new Map(),
    abstractToken: 0,
    notifierID: null,
    timer: null,
    busy: false,
    saving: false,
    refreshing: false,
    vaultListener: null,
  };
  const pending = { reload: false, index: false };
  let root = null;
  let feedListBox = null;
  let itemsPane = null;
  let itemsHead = null;
  let itemsListBox = null;
  let previewPane = null;
  let markReadButton = null;
  let markUnreadButton = null;
  let editButton = null;
  let removeButton = null;
  let refreshOneButton = null;
  let statusLabel = null;
  const toolbarButtons = [];
  const filterButtons = new Map();

  function h(tag, text, className) {
    const element = document.createElementNS(NS, tag);
    if (text) element.textContent = text;
    if (className) element.setAttribute("class", className);
    return element;
  }

  function run(action) {
    Promise.resolve().then(action).catch((error) => Zotero.logError(error));
  }

  function selectedFeed() {
    return state.feeds.find((feed) => feed.id === state.feedID) || null;
  }

  function visibleItems() {
    return api.filterByRead(state.items, state.filter);
  }

  function savedIDFor(fields) {
    return state.index ? state.index.find(fields) : null;
  }

  function savedItemFor(fields) {
    const id = savedIDFor(fields);
    return id == null ? null : Zotero.Items.get(id) || null;
  }

  function noteForItem(fields, savedItem) {
    const index = Gam.state.index;
    if (!index) return null;
    return index.noteForDoi(fields.doi)
      || (savedItem ? index.noteFor(Gam.itemInfo(savedItem)) : null)
      || null;
  }

  function buildWindow() {
    root = document.getElementById("gam-feeds-root");
    const app = h("div", null, "gam-feeds");
    app.append(h("div", "Feeds", "gam-title"));

    const toolbar = h("div", null, "gam-toolbar");
    const tool = (label, action) => {
      const button = h("button", label, "gam-tool");
      button.type = "button";
      button.addEventListener("click", () => run(action));
      toolbarButtons.push(button);
      toolbar.append(button);
      return button;
    };
    tool("Add feed…", () => addFeedCommand());
    tool("Import OPML…", () => importOpmlCommand());
    tool("Export OPML…", () => exportOpmlCommand());
    tool("Refresh all", () => refreshFeeds(state.feeds));
    refreshOneButton = tool("Refresh", () => {
      const feed = selectedFeed();
      return feed ? refreshFeeds([feed]) : null;
    });
    editButton = tool("Edit feed…", () => editFeedCommand());
    removeButton = tool("Remove feed…", () => removeFeedCommand());
    statusLabel = h("span", "", "gam-status");
    statusLabel.hidden = true;
    toolbar.append(statusLabel);
    app.append(toolbar);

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
    markReadButton.addEventListener("click", () => run(() => markAll(true)));
    markUnreadButton = h("button", "Mark all unread", "gam-action");
    markUnreadButton.type = "button";
    markUnreadButton.addEventListener("click", () => run(() => markAll(false)));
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

  function updateToolbar() {
    const hasFeed = !!selectedFeed();
    for (const button of toolbarButtons) button.disabled = state.busy;
    if (!state.busy) {
      editButton.disabled = !hasFeed;
      removeButton.disabled = !hasFeed;
      refreshOneButton.disabled = !hasFeed;
    }
  }

  function updateStatus() {
    if (!statusLabel) return;
    statusLabel.hidden = !state.refreshing;
    statusLabel.textContent = state.refreshing ? "Refreshing…" : "";
  }

  function setBusy(busy) {
    state.busy = busy;
    updateToolbar();
  }

  function renderFeeds() {
    feedListBox.replaceChildren();
    const total = api.unreadTotal(state.feeds);
    const head = document.getElementById("gam-feeds-total");
    head.textContent = total ? `Feeds (${total} unread)` : "Feeds";
    updateToolbar();
    if (!state.feeds.length) {
      feedListBox.append(h("div", "No feeds yet. Add a feed…", "gam-empty"));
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
      row.addEventListener("click", () => run(() => selectFeed(feed.id)));
      feedListBox.append(row);
    }
  }

  async function addFeedCommand() {
    if (state.busy) return;
    const data = api.feedSettings(null);
    if (!data) return;
    setBusy(true);
    try {
      const feed = await api.addFeed(Zotero, data);
      await refreshAll();
      const added = state.feeds.find((row) => row.url === data.url) || state.feeds.find((row) => row.id === feed.id);
      if (added) await selectFeed(added.id);
    } catch (error) {
      api.notify(error?.message || String(error), false);
      Zotero.logError(error);
    } finally {
      setBusy(false);
    }
  }

  async function editFeedCommand() {
    const feed = selectedFeed();
    if (!feed || state.busy) return;
    const data = api.feedSettings(feed);
    if (!data) return;
    setBusy(true);
    try {
      await api.updateFeed(Zotero, Zotero.Feeds.get(feed.id), data);
      await refreshAll();
    } catch (error) {
      api.notify(error?.message || String(error), false);
      Zotero.logError(error);
    } finally {
      setBusy(false);
    }
  }

  async function removeFeedCommand() {
    const feed = selectedFeed();
    if (!feed || state.busy) return;
    const count = (await api.feedItems(Zotero, feed.id)).length;
    const question = `Remove ${feed.name} and its ${count} item${count === 1 ? "" : "s"} from Zotero?`;
    if (!Services.prompt.confirm(window, "Remove feed", question)) return;
    setBusy(true);
    try {
      await api.removeFeed(Zotero.Feeds.get(feed.id));
      await refreshAll();
    } catch (error) {
      api.notify(error?.message || String(error), false);
      Zotero.logError(error);
    } finally {
      setBusy(false);
    }
  }

  async function refreshFeeds(feeds) {
    if (!feeds.length || state.busy) return;
    state.refreshing = true;
    updateStatus();
    setBusy(true);
    let failed = 0;
    for (const feed of feeds) {
      try {
        await api.refreshFeed(Zotero.Feeds.get(feed.id));
      } catch (error) {
        failed += 1;
        Zotero.logError(error);
      }
    }
    try {
      await refreshAll();
    } finally {
      state.refreshing = false;
      updateStatus();
      setBusy(false);
    }
    if (failed) api.notify(`${failed} feed${failed === 1 ? "" : "s"} could not be refreshed.`, false);
  }

  async function pickFile(kind, title, filterName, filter, defaultName) {
    const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
    const picker = new FilePicker();
    picker.init(window, title, kind === "save" ? picker.modeSave : picker.modeOpen);
    if (filterName) picker.appendFilter(filterName, filter);
    if (defaultName) picker.defaultString = defaultName;
    const result = await picker.show();
    return result === picker.returnOK || result === picker.returnReplace ? picker.file : null;
  }

  async function importOpmlCommand() {
    try {
      const file = await pickFile("open", "Import OPML", "OPML", "*.opml; *.xml");
      if (!file) return;
      const text = await Zotero.File.getContentsAsync(file);
      const before = state.feeds.length;
      const ok = await api.importOpml(Zotero, text);
      if (!ok) {
        api.notify("The file is not an OPML file.", false);
        return;
      }
      await refreshAll();
      const count = state.feeds.length - before;
      api.notify(`${count} feed${count === 1 ? "" : "s"} imported.`, true);
    } catch (error) {
      api.notify(error?.message || String(error), false);
      Zotero.logError(error);
    }
  }

  async function exportOpmlCommand() {
    try {
      const file = await pickFile("save", "Export OPML", "OPML", "*.opml", "feeds.opml");
      if (!file) return;
      await Zotero.File.putContentsAsync(file, api.opml(state.feeds));
      api.notify(`Feeds exported to ${file}`, true);
    } catch (error) {
      api.notify(error?.message || String(error), false);
      Zotero.logError(error);
    }
  }

  function renderItems() {
    const feed = selectedFeed();
    itemsHead.replaceChildren(h("div", feed ? feed.name : "Select a feed"));
    if (feed?.error) itemsHead.append(h("div", `Last refresh failed: ${feed.error}`, "gam-feed-error"));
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
      state.itemID = null;
      state.selectedItem = null;
      itemsListBox.replaceChildren(h("div", "No items in this filter.", "gam-empty"));
      return;
    }
    const hadFocus = itemsListBox.contains(document.activeElement);
    itemsListBox.replaceChildren();
    for (const item of visible) {
      itemsListBox.append(itemRow(item));
    }
    if (!visible.some((item) => item.id === state.itemID)) {
      state.itemID = null;
      state.selectedItem = null;
    }
    if (hadFocus) {
      const next = itemsListBox.querySelector(".gam-item-row.selected") || itemsListBox.querySelector(".gam-item-row");
      next?.focus({ preventScroll: true });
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
      run(() => toggleRead(item));
    });
    row.append(dot);

    const text = h("div", null, "gam-item-text");
    text.append(h("div", fields.title || "(no title)", "gam-item-title"));
    const meta = [fields.venue, api.displayDate(fields.date)].filter(Boolean).join(" · ");
    if (meta) text.append(h("div", meta, "gam-item-meta"));
    row.append(text);
    if (savedIDFor(fields) != null) row.append(h("span", "Saved", "gam-saved"));

    const choose = () => selectItem(item);
    row.addEventListener("click", choose);
    row.addEventListener("keydown", (event) => {
      if (event.target !== row) return;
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

  function actionButton(spec, item, primary) {
    if (!spec) return null;
    const button = h("button", spec.label, primary ? "gam-primary" : "gam-secondary");
    button.type = "button";
    button.addEventListener("click", () => run(() => runAction(spec.action, item)));
    return button;
  }

  function renderPreview(item) {
    const token = ++state.abstractToken;
    previewPane.replaceChildren();
    if (!item) {
      previewPane.append(h("div", "Select an item", "gam-empty"));
      return;
    }
    const fields = api.itemFields(item);
    const savedID = savedIDFor(fields);
    const saved = savedID != null;
    const savedItem = saved ? Zotero.Items.get(savedID) || null : null;
    const note = noteForItem(fields, savedItem);
    const buttons = api.saveButtons({ saved, hasNote: !!note, vaultReady: !!Gam.state.index });

    previewPane.append(h("div", fields.title || "(no title)", "gam-preview-title"));
    if (fields.authors.length) previewPane.append(h("div", fields.authors.join("; "), "gam-preview-authors"));
    const meta = [fields.venue, api.displayDate(fields.date)].filter(Boolean).join(" · ");
    if (meta) previewPane.append(h("div", meta, "gam-preview-meta"));
    const links = h("div", null, "gam-preview-links");
    if (fields.doi) links.append(previewLink(`https://doi.org/${encodeURI(fields.doi)}`, `doi:${fields.doi}`));
    if (/^https?:\/\//i.test(fields.url)) links.append(previewLink(fields.url, "Source"));
    if (links.childNodes.length) previewPane.append(links);

    const stateBox = h("div", null, "gam-preview-state");
    if (saved) {
      const badge = h("span", "Saved", "gam-saved");
      badge.title = "This item is in My Library.";
      stateBox.append(badge);
    }
    if (note) stateBox.append(h("div", `Note: ${note.status || "no status"}`, "gam-note-line"));
    if (stateBox.childNodes.length) previewPane.append(stateBox);

    const actions = h("div", null, "gam-preview-actions");
    const primary = actionButton(buttons.primary, item, true);
    const secondary = actionButton(buttons.secondary, item, false);
    if (primary) {
      primary.disabled = state.saving;
      actions.append(primary);
    }
    if (secondary) {
      secondary.disabled = state.saving;
      actions.append(secondary);
    }
    if (actions.childNodes.length) previewPane.append(actions);
    if (buttons.noteReason) previewPane.append(h("div", buttons.noteReason, "gam-note-reason"));

    const box = h("div", null, "gam-abstract");
    previewPane.append(box);
    const key = api.normDoi(fields.doi) || `item:${item.id}`;
    const cached = state.abstractCache.get(key);
    if (cached) {
      renderAbstract(box, cached);
      return;
    }
    let pending = state.abstractPromises.get(key);
    if (!pending) {
      pending = api.abstractFor(Zotero, fields).then((entry) => {
        state.abstractCache.set(key, entry);
        return entry;
      }).finally(() => state.abstractPromises.delete(key));
      state.abstractPromises.set(key, pending);
    }
    box.append(h("div", "Loading abstract…", "gam-empty"));
    pending.then((entry) => {
      if (token !== state.abstractToken) return;
      renderAbstract(box, entry);
    }).catch((error) => {
      if (token !== state.abstractToken) return;
      renderAbstract(box, { text: "", source: "none" });
      Zotero.logError(error);
    });
  }

  async function runAction(action, item) {
    if (state.saving) return;
    const fields = api.itemFields(item);
    if (action === "open-note") {
      const note = noteForItem(fields, savedItemFor(fields));
      if (!note || !Gam.state.index?.hasPath(note.path)) {
        api.notify("The literature note is no longer in the vault.", false);
        return;
      }
      api.openNote(note.path);
      return;
    }
    if (action === "open-item") {
      const savedItem = savedItemFor(fields);
      if (!savedItem) {
        api.notify("The item is no longer in My Library.", false);
        return;
      }
      const main = Zotero.getMainWindow();
      main.ZoteroPane.selectItem(savedItem.id);
      main.focus();
      return;
    }
    state.saving = true;
    setBusy(true);
    renderPreview(item);
    try {
      const result = await api.saveFeedItem(Gam, item, { libraryIndex: state.index, note: action !== "save" });
      if (!result.ok) {
        api.notify(`Could not save: ${result.error}`, false);
        return;
      }
      const lines = [];
      if (result.created) lines.push(`Saved to My Library: ${fields.title || "item"}`);
      if (result.note?.path) lines.push(`Note created: ${result.note.path}`);
      if (result.note?.openError) lines.push(result.note.openError);
      if (!result.created && !result.note?.path) lines.push(`Already in My Library: ${fields.title || "item"}`);
      if (result.identified === false) lines.push("Saved, but gam could not identify the new item in My Library.");
      if (result.noteError) lines.push(result.noteError);
      if (result.readError) lines.push(result.readError);
      const bad = !!result.noteError || !!result.readError || result.identified === false || !!result.note?.openError;
      api.notify(lines.join("\n"), !bad);
      await refreshAll();
    } finally {
      state.saving = false;
      setBusy(false);
      if (state.selectedItem === item) renderPreview(item);
    }
  }

  async function toggleRead(item) {
    await item.toggleRead(!item.isRead);
    await refreshAll();
  }

  async function markAll(read) {
    const feed = selectedFeed();
    if (!feed) return;
    if (read) await api.markAllRead(Zotero, feed.id);
    else await api.markAllUnread(Zotero, feed.id);
    await refreshAll();
  }

  async function loadItems() {
    const feed = selectedFeed();
    state.items = feed ? await api.feedItems(Zotero, feed.id) : [];
    const visible = visibleItems();
    if (!visible.some((item) => item.id === state.itemID)) {
      const hadSelection = state.itemID != null;
      const next = hadSelection ? null : visible[0] || null;
      state.itemID = next ? next.id : null;
      state.selectedItem = next;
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

  async function buildIndex() {
    state.index = await api.buildLibraryIndex(Zotero);
    renderItems();
    renderPreview(state.selectedItem);
  }

  async function refreshAll() {
    await reload();
    await buildIndex();
  }

  async function selectFeed(id) {
    state.feedID = id;
    state.itemID = null;
    state.selectedItem = null;
    renderFeeds();
    await loadItems();
  }

  function scheduleRefresh(event, type, ids) {
    if (type === "feed") {
      pending.reload = true;
    } else if (type === "item") {
      const list = Array.isArray(ids) ? ids : [ids];
      for (const id of list) {
        let item = null;
        try {
          item = Zotero.Items.get(id);
        } catch {
          item = null;
        }
        if (!item) {
          pending.reload = true;
          pending.index = true;
          continue;
        }
        if (item.libraryID === state.feedID) pending.reload = true;
        if (item.libraryID === Zotero.Libraries.userLibraryID) pending.index = true;
      }
    } else {
      return;
    }
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      state.timer = null;
      const work = { reload: pending.reload, index: pending.index };
      pending.reload = false;
      pending.index = false;
      run(async () => {
        if (work.reload) await reload();
        if (work.index) await buildIndex();
      });
    }, 1000);
  }

  function startNotifier() {
    state.notifierID = Zotero.Notifier.registerObserver({
      notify: (event, type, ids) => scheduleRefresh(event, type, ids),
    }, ["item", "feed"], "gam-feeds");
  }

  function vaultChanged() {
    renderItems();
    renderPreview(state.selectedItem);
  }

  function stopWindow() {
    clearTimeout(state.timer);
    state.timer = null;
    pending.reload = false;
    pending.index = false;
    if (state.notifierID) {
      try {
        Zotero.Notifier.unregisterObserver(state.notifierID);
      } catch (error) {
        Zotero.logError(error);
      }
      state.notifierID = null;
    }
    const at = Gam.onRefresh.indexOf(state.vaultListener);
    if (at >= 0) Gam.onRefresh.splice(at, 1);
    state.vaultListener = null;
  }

  async function load() {
    buildWindow();
    startNotifier();
    state.vaultListener = vaultChanged;
    Gam.onRefresh.push(state.vaultListener);
    state.feeds = await api.feedList(Zotero);
    const first = state.feeds.find((feed) => feed.unread > 0) || state.feeds[0];
    state.feedID = first ? first.id : null;
    renderFeeds();
    // Build the library index before the first item render, so a saved item does not flash
    // "Save and create note" and then show the Saved badge.
    state.index = await api.buildLibraryIndex(Zotero);
    await loadItems();
  }

  window.addEventListener("load", () => {
    load().catch((error) => {
      stopWindow();
      const rootBox = document.getElementById("gam-feeds-root");
      rootBox.replaceChildren(h("div", error?.message || String(error), "gam-empty"));
      Zotero.logError(error);
    });
  });
  window.addEventListener("unload", stopWindow, { once: true });
})();
