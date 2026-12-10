/* The preview dialog of "Update note metadata". It reads window.arguments[0] and sets
 * io.selected to the ids of the notes the user keeps, or leaves it null when cancelled. */
"use strict";

(function () {
  const NS = "http://www.w3.org/1999/xhtml";

  function h(tag, text, className) {
    const element = document.createElementNS(NS, tag);
    if (text) element.textContent = text;
    if (className) element.setAttribute("class", className);
    return element;
  }

  function valueText(value) {
    return Array.isArray(value) ? value.join("; ") : String(value ?? "");
  }

  window.addEventListener("load", () => {
    const io = window.arguments[0].wrappedJSObject || window.arguments[0];
    const dialog = document.getElementById("gam-update-dialog");
    const root = document.getElementById("gam-update-root");
    document.documentElement.setAttribute("title", io.title);

    const box = h("div", null, "gam-box");
    box.append(h("div", io.intro, "gam-intro"));

    const all = h("label", null, "gam-all");
    const allBox = h("input");
    allBox.type = "checkbox";
    allBox.checked = true;
    all.append(allBox, h("span", "Select all"));
    box.append(all);

    const list = h("div", null, "gam-list gam-update-list");
    const boxes = [];
    for (const row of io.rows) {
      const line = h("label", null, "gam-row gam-update-row");
      const check = h("input");
      check.type = "checkbox";
      check.checked = !row.error;
      check.disabled = !!row.error;
      boxes.push({ id: row.id, check });
      const text = h("div", null, "gam-text");
      text.append(h("div", row.path, "gam-path"));
      if (row.title) text.append(h("div", row.title, "gam-title"));
      if (row.error) {
        text.append(h("div", row.error, "gam-update-error"));
      } else {
        for (const change of row.changes) {
          const changeLine = h("div", null, "gam-change");
          changeLine.append(h("span", `${change.key}: `, "gam-change-key"));
          changeLine.append(h("span", valueText(change.old), "gam-change-old"));
          changeLine.append(h("span", " → "));
          changeLine.append(h("span", valueText(change.new), "gam-change-new"));
          text.append(changeLine);
        }
      }
      line.append(check, text);
      list.append(line);
    }
    box.append(list);
    if (!io.rows.length) list.append(h("div", "Nothing to update.", "gam-left"));
    root.append(box);

    const update = () => {
      const n = boxes.filter((b) => b.check.checked).length;
      const accept = dialog.getButton("accept");
      if (accept) {
        accept.label = `Update ${n} note${n === 1 ? "" : "s"}`;
        accept.disabled = n === 0;
      }
      allBox.checked = boxes.some((b) => b.check.checked) && boxes.filter((b) => !b.check.disabled).every((b) => b.check.checked);
    };
    list.addEventListener("change", update);
    allBox.addEventListener("change", () => {
      for (const box of boxes) if (!box.check.disabled) box.check.checked = allBox.checked;
      update();
    });
    document.addEventListener("dialogaccept", () => {
      io.selected = boxes.filter((b) => b.check.checked).map((b) => b.id);
    });
    update();
    window.sizeToContent();
  });
})();
