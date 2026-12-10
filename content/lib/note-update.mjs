// Update the frontmatter of an existing literature note from Zotero metadata.
// Pure module: no Zotero or browser globals. The body is never touched.

import { parseFrontmatter } from "./frontmatter.mjs";
import { yamlString } from "./template.mjs";
import { yearOf } from "./citekey.mjs";

const ORDER = ["title", "authors", "year", "venue", "doi"];

function authorName(c) {
  if (c?.lastName) return c.firstName ? `${c.lastName}, ${c.firstName}` : c.lastName;
  return c?.name ?? "";
}

function asList(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return value ? [String(value)] : [];
}

function text(value) {
  return value == null ? "" : String(value);
}

/** The fields of a note that come from the Zotero item JSON. */
export function itemFields(data) {
  const authors = (data?.creators ?? [])
    .filter((c) => c.creatorType === "author")
    .map(authorName)
    .filter(Boolean);
  return {
    title: text(data?.title),
    authors,
    year: yearOf(data),
    venue: text(data?.publicationTitle || data?.bookTitle || data?.publisher),
    doi: text(data?.DOI),
  };
}

function sameScalar(key, oldValue, newValue) {
  const oldText = text(oldValue).trim();
  const newText = text(newValue).trim();
  return key === "doi" ? oldText.toLowerCase() === newText.toLowerCase() : oldText === newText;
}

function sameList(oldValue, newValue) {
  return oldValue.length === newValue.length && oldValue.every((v, i) => v === newValue[i]);
}

function hasFrontmatter(source) {
  const lines = String(source ?? "").split(/\r?\n/);
  return lines[0].trim() === "---" && lines.findIndex((l, i) => i > 0 && l.trim() === "---") > 0;
}

/**
 * The fields whose non-empty Zotero value differs from the note. Returns [{key, old, new}]
 * in the order title, authors, year, venue, doi. old is a string, or a list for authors.
 */
export function frontmatterChanges(source, fields) {
  if (!hasFrontmatter(source)) return [];
  const { data } = parseFrontmatter(source);
  const current = {
    title: text(data.title),
    authors: asList(data.authors),
    year: text(data.year),
    venue: text(data.venue),
    doi: text(data.doi),
  };
  const changes = [];
  for (const key of ORDER) {
    if (key === "authors") {
      const next = asList(fields?.authors);
      if (!next.length || sameList(current.authors, next)) continue;
      changes.push({ key, old: current.authors, new: next });
      continue;
    }
    const next = text(fields?.[key]).trim();
    if (!next || sameScalar(key, current[key], next)) continue;
    changes.push({ key, old: current[key], new: next });
  }
  return changes;
}

function scalarLine(key, value) {
  return `${key}: ${key === "year" && /^\d{4}$/.test(value) ? value : yamlString(value)}`;
}

/**
 * Rewrite only the changed frontmatter fields. Unknown keys, their order, the body and the line
 * ending style stay as they are. Returns {text, changes}; a file without frontmatter is unchanged.
 */
export function updateFrontmatter(source, fields) {
  const input = String(source ?? "");
  const changes = frontmatterChanges(input, fields);
  if (!changes.length) return { text: input, changes: [] };

  const eol = input.includes("\r\n") ? "\r\n" : "\n";
  const lines = input.split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  const before = lines.slice(1, end);

  for (const change of changes) {
    const { key } = change;
    const index = before.findIndex((line) => new RegExp(`^${key}\\s*:`).test(line));
    if (key === "authors") {
      const block = ["authors:", ...change.new.map((a) => `  - ${yamlString(a)}`)];
      if (index < 0) {
        before.push(...block);
        continue;
      }
      let stop = index + 1;
      while (stop < before.length && /^\s*-\s/.test(before[stop])) stop += 1;
      before.splice(index, stop - index, ...block);
      continue;
    }
    const line = scalarLine(key, change.new);
    if (index < 0) before.push(line);
    else before[index] = line;
  }

  return {
    text: [lines[0], ...before, ...lines.slice(end)].join(eol),
    changes,
  };
}
