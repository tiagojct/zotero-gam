# Feeds: a gam reader for Zotero feeds

Date: 2026-12-09. Status: draft, for approval. Target version: 0.8.0.

Lines with "(call)" are decisions of the writer, not of the user.

## Intent

The user reads journal feeds in Zotero and wants them to work like a reading list that feeds the
vault. He asked for: the number of unread items of each feed, a clear read/unread state with a way
to hide items, a preview of the abstract, an easy way to add an item to My Library, and a marker
when the item is already there. He added one feed for testing: npj Digital Medicine, 8 items, all
unread. On 2026-12-09 he chose approach A: a gam window, not changes to Zotero's native feed list.

## What exists today (Zotero 10, checked 2026-12-09)

- A feed is a library of type "feed" with a row in `feeds` and its items in the same item tables.
  `feedItems.readTime` holds the read state; `item.isRead` reads it and `item.toggleRead(state)`
  saves it and updates the unread count of the feed. `feed.unreadCount` is a SQL count.
- Zotero's own feed view bolds a feed with unread items and bolds unread items. It shows no count
  in the feed tree, has no hide-read filter and no marker for an item that is already in the
  library. The abstract of a feed item is whatever the feed sent; for the test feed it is the
  journal name, the date and the DOI, followed by the title again.
- OpenAlex does not know the 8 items of the test feed yet (404 on 2026-12-09, the day they were
  published). Crossref has the full abstract of each one, in JATS markup. The article page also
  carries the abstract in its `dc.description` and `description` meta tags.
- "Save to My Library" is `Zotero.FeedItem.prototype.translate(libraryID)`. It loads the item URL
  in a hidden browser, runs a translator, and falls back to a clone of the feed item. The clone
  returns a small summary object, not the saved item. So after a save gam finds the saved item in
  My Library by its DOI, then by title and year (call).
- gam refuses feed libraries for Create note, Citation keys and Clean. The Note column matches by
  citekey or item key; feed items have neither. The vault index reads DOIs from the text of every
  file, but it does not index literature notes by their DOI. gam has an OpenAlex client for PDFs
  and the optional API key, but no abstract lookup.
- Zotero does not sync the read state of feed items. It is local to this computer.

## Goals

- A gam window with the feeds, the unread count of each feed, and the items of the selected feed.
- A clear read/unread state, a filter All / Unread / Read (default Unread), and Mark all read.
- A preview with title, authors, venue, date, DOI, source link and abstract.
- A "Saved" marker for items that are already in My Library.
- Save to My Library, and Save and create note, which also gives a citation key and writes the
  literature note in the vault through the existing createNote path.
- Add a feed, edit a feed, refresh one or all feeds, remove a feed, import and export OPML.
- No second store of feeds, items or read state.

## Non-goals

- Reading the full text of a paper, annotations or highlights.
- Tags, notes, keyword rules or saved filters on feeds.
- A choice of collection for the saved item; saves go to the root of My Library (call).
- Group libraries as a save target; the feed window marks and saves in My Library only (call).
- Scraping the article page for an abstract; the two metadata APIs are enough for v1 (call).
- Sync of read state across computers; Zotero does not sync it.
- Windows; the plugin already states macOS and Linux.

## Anti-goals

- A copy of the feeds, their items or the read state outside Zotero.
- An item saved, marked read or changed without a click of the user.
- A feed item field written by gam; only the read state changes, through Zotero's own API.
- An existing vault file changed or overwritten.

## Approaches

- A. A gam Feed Reader window. Chosen by the user on 2026-12-09.
- B. Columns and a context menu in Zotero's native feed list. Less code, but Zotero does not let a
  plugin put unread counts in the feed tree, hide read items, or replace the abstract text. It
  meets about half of the asks.
- C. A reader outside Zotero. Rejected: a second store of the same feeds and read state.

## The window

One non-modal window, opened by Tools > Feeds…; if it is already open, gam focuses it. A sketch:

    +----------------------------------------------------------------------------------+
    | Add feed…  Import OPML…  Export OPML…  Refresh all                               |
    +----------------+--------------------------------+--------------------------------+
    | npj Digital    | ( ) Patient interaction with  | Patient interaction with AI ... |
    | Medicine   8   |     AI based decision ...     | npj Digital Medicine · 2026-12-09|
    |                | (•) Implementation report ... | doi:10.1038/s41746-026-03527-z  |
    | The Lancet 3   | ( ) Clinical effectiveness... |                                |
    |                |                               | Abstract                       |
    |                | Unread only | All | Read       | Patient interaction with ...    |
    |                | Mark all read                 |                                |
    |                |                               | [Save and create note] [Save]   |
    +----------------+--------------------------------+--------------------------------+

- Left: each feed with its unread count. A feed with unread items is bold. A feed with a refresh
  error shows an error mark; its tooltip holds the error.
- Middle: the items of the selected feed, newest first. Unread items are bold and carry a dot;
  read items are normal and carry no dot. The filter is All / Unread / Read, default Unread
  (call). "Mark all read" acts on the feed.
- Right: the preview. A "Saved" badge when the item is in My Library. A note line with the status
  of the literature note (to-read, reading, read) and an Open note button when there is one.
- The window follows Zotero's light and dark theme. The selection uses the system accent colour,
  as the rest of Zotero does. No new icons; text buttons.
- Empty states: no feeds ("No feeds yet. Add a feed…"), no items in the filter, no abstract.

## Behaviour

### Feeds

- The list is `Zotero.Feeds.getAll()`. The unread count is `feed.unreadCount`; gam does not compute
  its own.
- Add feed… opens Zotero's own feed settings dialog (`chrome://zotero/content/feedSettings.xhtml`),
  then creates the feed and updates it, as Zotero's Add Feed does. gam does not copy that dialog.
- Edit feed… opens the same dialog with the current settings, then saves the name, refresh
  interval and cleanup rules on the feed.
- Refresh one calls `feed.updateFeed()`; Refresh all calls it for each feed in turn, so that one
  error does not stop the others. The window shows that a refresh runs.
- Remove feed asks for confirmation with the feed name and its item count, then calls the feed's
  own erase. This deletes the feed and its items from Zotero; it does not touch My Library.
- Import OPML… uses `Zotero.Feeds.importFromOPML` after a file picker. Export OPML… writes an OPML
  2.0 file from the current feeds (name and URL) through a save dialog.
- A feed that Zotero updates in the background changes the list through the notifier.

### Items and read state

- The items are `Zotero.Items.getAll(feed.libraryID, true, false)`, sorted by date, newest first;
  items without a date go last (call).
- A click on the dot toggles read/unread with `item.toggleRead`. The row and the feed count update
  at once. A click elsewhere selects the item.
- Mark all read sets `isRead = true` for each item of the feed in one database transaction, then
  updates the feed's unread count once (call). It asks for no confirmation; the action is
  reversible with Mark all unread (call).
- The filter is a view only: it never changes the read state.

### Preview and abstract

- Title, authors (when the feed has them), publication, date, DOI link, URL and the abstract.
- The abstract is looked up by DOI in this order: OpenAlex (`abstract_inverted_index`), then
  Crossref (the JATS abstract, tags stripped), then the feed text when it is useful. The label
  says which source is shown (call).
- The lookup runs when an item is selected, once per DOI for the life of the window. A request
  that is no longer the selection is ignored when it returns (call).
- Requests go through `Zotero.HTTP.request`, so they follow Zotero's proxy settings. They send no
  API key: works and their abstracts are free metadata (call).
- Some publishers deposit no abstract in either service; the field can then be empty. HTML is
  stripped to text; gam never inserts it as HTML.

### Saved marker

- gam builds an in-memory index of My Library: regular items not in the trash, with DOI, title and
  year (call). It covers 2,647 items today; a rebuild is cheap.
- An item is saved when its DOI matches an item of My Library, ignoring case, a `doi:` or
  `https://doi.org/` prefix and trailing punctuation (call). Title and year are compared only
  when the feed item has no DOI: a DOI that matches nothing means not saved, even when a
  preprint of the same title and year is in the library (call). The DOI is the identity of the
  paper; the two versions are different items.
- The index is rebuilt when the window opens and, while it is open, a second after an item event
  in My Library (call).
- Items in the trash do not count as saved; the save action then runs again.

### Save and create note

- With a vault that has a literature folder, "Save and create note" is the primary button and
  "Save only" is the secondary button. Without a vault, the primary button is plain "Save"; the
  note actions are disabled and say why (call).
- If the item is already in My Library, gam does not translate it again. The primary button
  becomes "Create note" when the item has no note, and "Open note" when it has one (call).
- A save calls `feedItem.translate(My Library ID)`. On success, gam uses the returned item when
  it is a real Zotero item; otherwise it finds the saved item by DOI, then by title and year
  (call). Then it marks the feed item read with `toggleRead(true)` and rebuilds the library index.
- When the translate succeeded but no item can be found, the save still counts as done: gam marks
  the item read, says that the item is in My Library but that it could not identify it, and
  offers no note for it (call). It never leaves the item unread, which would invite a duplicate
  save on the next click.
- "Save and create note" then calls the existing `createNote(Gam, item)`, so the citation key, key
  collisions, the note template, the child note, the Obsidian link and the open-after-create
  setting behave exactly as in the rest of gam. If the vault is not configured, the button is
  disabled with a reason (call).
- A failed translate leaves the item unread, writes nothing, and shows the error in a notice
  (call). A note that cannot be written after a successful save says so and leaves the saved item
  in the library; the next click on "Create note" retries (call).
- Saving targets My Library, not a collection (call).

### Events and lifetime

- The window listens to the Zotero notifier while it is open: feed `unreadCountUpdated`,
  `statusChanged`, `modify`, `add` and `remove` reload the feed list; item events in feed
  libraries reload the item list when they touch the selected feed. Events are debounced (call).
- One window only. A second Tools > Feeds… focuses the open window (call).
- The window closes on the plugin's shutdown. It holds no timers after unload (call).

### Errors

- Feed refresh error: shown on the feed row and in the preview of the feed, with Zotero's message.
- OpenAlex failure: the preview says the abstract is not available and shows the feed text if it
  is useful. Offline is not an error dialog.
- OPML import: an invalid file gives one notice; a valid file reports the number of new feeds.
- Missing vault: the note actions are disabled and say why; saving still works.

## Code

- `content/lib/feeds.mjs` (new, pure, Node tests): DOI and title normalization, the library index
  and its `find`, the read filter, the total unread, the OpenAlex inverted index to text, the
  Crossref JATS abstract to text, the cleanup and usefulness test of a feed abstract, the button
  state for the save area, and the OPML text.
- `content/feeds.mjs` (new, Zotero-facing): `listFeeds`, `feedItems`, `buildLibraryIndex`,
  `abstractFor` (OpenAlex, then Crossref, then the feed), `saveFeedItem`, `markAllRead`, feed
  add/edit/remove helpers and OPML import/export. No DOM.
- `content/ui/feeds-window.mjs` (new): opens and focuses the window and passes Gam in
  `window.arguments`.
- `content/feeds.xhtml`, `content/feeds.js`, `content/feeds.css` (new): the window. The script
  renders from the adapter; all text goes in with `textContent`.
- `content/lib/index.mjs`: a literature note also carries its `doi`; notes are indexed by DOI in
  a new `noteForDoi(doi)`. `noteFor` and the Note column do not change: the DOI lookup is for the
  feed window only (call). `citedIn` removes the note matched by DOI as well, for correctness.
- `content/gam.mjs`: a `feedWindow` reference, the menu hook, and the cleanup.
- `content/ui/menu.mjs`: Tools > Feeds….
- `locale/en-US/gam.ftl`: the menu string and the window title.
- `README.md`: a Feeds section, including that read state is local and that saves go to My Library.
- `test/feeds.test.mjs` (new) and additions to `test/index.test.mjs` (DOI notes).

## Tests

Pure tests, no Zotero:

- DOI normalization: case, `doi:`, `https://doi.org/`, trailing full stop, empty.
- Title normalization: case, punctuation, HTML entities, whitespace, accents.
- Library index: DOI match, title and year match for an item without a DOI, no title match when
  the DOI is present but unknown (the preprint case), no match on another year, trash left out,
  duplicate DOIs, an item without a DOI.
- Read filter: All, Unread, Read; the counts agree with the rows.
- Total unread: no feeds, feeds with zero, several feeds.
- Abstract: inverted index to text with gaps; a null index; Crossref JATS to text; OpenAlex
  preferred; Crossref used when OpenAlex has nothing; feed text kept when it is useful;
  boilerplate rejected; HTML stripped, entities decoded.
- Buttons: vault and no vault, saved and not saved, note and no note.
- OPML: escaping of `&`, `<`, `"`; no feeds; round trip through a parser in the test.
- Index: a note found by DOI only through `noteForDoi`; `noteFor` unchanged; `citedIn` does not
  count the note itself; DOI matching does not remove a citekey match.

Adapter tests with fakes (as the menu and clean tests do):

- A saved item is found by DOI and the feed item is marked read.
- The returned Zotero item is used when translate returns one.
- A translate that succeeds with nothing to identify still marks the item read, reports it and
  calls no note function.
- An item already in the library is not translated again.
- A failed translate leaves the item unread and calls no note function.
- Save and create note calls the note function once, with the saved item.
- Mark all read changes every unread item and updates the count once.

Manual checks on the test feed and a second feed: light and dark, empty states, no vault, OPML
round trip, a feed with a bad URL, and a save that the translator cannot scrape.

## Release

Version 0.8.0: manifest.json, updates.json, README, then the tag and the build as the release
section of AGENTS.md says.

## Left to the builder

- Exact widths, spacing and CSS; the window's default size.
- The file picker calls and the wording of notices.
- Whether the item list needs a scroll position memory beyond the life of the window (call: no).
