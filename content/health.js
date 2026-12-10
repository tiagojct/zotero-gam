/* The health check report. It reads window.arguments[0] ({report, openNote}) and writes nothing. */
"use strict";

(function () {
  const NS = "http://www.w3.org/1999/xhtml";

  function h(tag, text, className) {
    const element = document.createElementNS(NS, tag);
    if (text) element.textContent = text;
    if (className) element.setAttribute("class", className);
    return element;
  }

  function section(root, title, count, rows) {
    const box = h("div", null, "gam-health-section");
    const head = h("div", null, "gam-health-title");
    head.append(h("span", title));
    if (count != null) head.append(h("span", ` (${count})`, "gam-health-count"));
    box.append(head);
    if (!rows.length) {
      box.append(h("div", "None.", "gam-health-none"));
    } else {
      const list = h("div", null, "gam-health-list");
      for (const row of rows) list.append(row);
      box.append(list);
    }
    root.append(box);
  }

  function textRow(text, className = "") {
    return h("div", text, `gam-health-row ${className}`.trim());
  }

  window.addEventListener("load", () => {
    const io = window.arguments[0].wrappedJSObject || window.arguments[0];
    const report = io.report;
    const root = document.getElementById("gam-health-root");
    const dialog = document.getElementById("gam-health-dialog");
    const accept = dialog.getButton("accept");
    if (accept) accept.label = "Close";

    const box = h("div", null, "gam-health");
    box.append(h("div", "gam health", "gam-health-head"));
    box.append(h("div", "Read-only. Nothing in the vault or the library changes here.", "gam-health-intro"));
    if (report.error) box.append(h("div", report.error, "gam-health-error"));
    box.append(h("div", `${report.noteCount} literature notes, ${report.linkCount} Obsidian links in this vault.`, "gam-health-intro"));

    section(box, "Orphan notes", report.orphans.length, report.orphans.map((note) => {
      const row = h("div", null, "gam-health-row");
      row.append(h("span", `${note.citekey}  `, "gam-health-title"));
      row.append(h("span", note.path, "gam-health-path"));
      const open = h("button", "Open note", "gam-health-open");
      open.type = "button";
      open.addEventListener("click", () => io.openNote(note.path));
      row.append(open);
      return row;
    }));

    section(box, "Missing note files", report.missing.length, report.missing.map((path) => textRow(path, "gam-health-path")));
    section(box, "Keys that two items share", report.duplicateKeys.length,
      report.duplicateKeys.map((entry) => textRow(`${entry.key} (${entry.count} items)`)));
    section(box, "Notes whose key is not in the library", report.unknownKeys.length,
      report.unknownKeys.map((note) => textRow(`${note.citekey}  ${note.path}`, "gam-health-path")));
    section(box, "Feeds with errors", report.feedErrors.length,
      report.feedErrors.map((feed) => textRow(`${feed.name}: ${feed.error}`, "gam-health-error")));

    root.append(box);
    window.sizeToContent();
  });
})();
