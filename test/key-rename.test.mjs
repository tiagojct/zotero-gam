import { test } from "node:test";
import assert from "node:assert/strict";
import { renameRefs, renamePlan, renameNoteCitekey } from "../content/lib/key-rename.mjs";

test("renameRefs changes the citation syntaxes and keeps aliases and brackets", () => {
  const text = "See [[old]], [[old|Alias]], [[old#Head]], [[older]], @old, [@old], [@{old}], @older, [[new]].";
  const result = renameRefs(text, "old", "new");
  assert.deepEqual(result, {
    text: "See [[new]], [[new|Alias]], [[new#Head]], [[older]], @new, [@new], [@{new}], @older, [[new]].",
    count: 6,
  });
});

test("renameRefs keeps a punctuation mark after a Pandoc citation", () => {
  assert.deepEqual(renameRefs("As shown [@old] and @old.", "old", "new"), {
    text: "As shown [@new] and @new.", count: 2,
  });
});

test("renameRefs does not change a plain word or a longer key", () => {
  assert.deepEqual(renameRefs("old is not [[older]] or @older.", "old", "new"), {
    text: "old is not [[older]] or @older.", count: 0,
  });
});

test("renamePlan returns only the files that change", () => {
  const plan = renamePlan([
    { path: "a.md", text: "[[old]]" },
    { path: "b.md", text: "[[other]]" },
    { path: "c.md", text: "@old and [[old|Alias]]" },
  ], "old", "new");
  assert.deepEqual(plan.map((row) => [row.path, row.count]), [["a.md", 1], ["c.md", 2]]);
  assert.equal(plan[1].text, "@new and [[new|Alias]]");
});

test("renameNoteCitekey changes only the frontmatter citekey", () => {
  const text = "---\ntitle: T\ncitekey: old\n---\ncitekey: old\n";
  const result = renameNoteCitekey(text, "old", "new");
  assert.equal(result.count, 1);
  assert.equal(result.text, "---\ntitle: T\ncitekey: new\n---\ncitekey: old\n");
});
