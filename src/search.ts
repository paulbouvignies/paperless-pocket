// Paperless full-text search only matches whole words: "ident" does not find "identité".
// Plain searches are rewritten so that each word also matches the words it starts.

// Words ignored by the Paperless index (English list of its search engine). Inside a rewritten
// query they would match nothing and empty the result.
const IGNORED = new Set(
  "an and are as at be by can for from have if in is it may not of on or tbd that the this to us we when will with yet you your".split(" "),
);

// Quotes, wildcards, fields, exclusions, groups…: the user knows the syntax, leave it alone.
const ADVANCED = /["*?:()[\]{}~^<>]|(^|\s)[-+]|\b(AND|OR|NOT|ANDNOT|ANDMAYBE|TO)\b/;

export function expandQuery(q: string) {
  if (ADVANCED.test(q)) return q;
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}_.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter((w) => w.length > 1 && !IGNORED.has(w));
  // Two letters start too many words: they must match exactly.
  return words.map((w) => (w.length > 2 ? `(${w} OR ${w}*)` : w)).join(" ") || q;
}

/** Back to the words, for the offline search, which already matches parts of words. */
export const collapseQuery = (q: string) => q.replace(/\((\S+) OR \1\*\)/g, "$1");
