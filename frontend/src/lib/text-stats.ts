/** Counting for any language. */

// Written without spaces between words, so the browser's dictionary is needed.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

export function listWords(text: string): string[] {
  if (UNSPACED.test(text) && typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)].filter((s) => s.isWordLike).map((s) => s.segment);
  }
  return text.match(/\S*[\p{L}\p{N}]\S*/gu) ?? []; // the same rule word processors use
}

/** Letters as people see them: "नि" and "👨‍👩‍👧" each count once. */
function letters(text: string): number {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(text)) return text.replace(/\r\n/g, "\n").length;
  if (typeof Intl.Segmenter !== "function") return [...text].length;
  let n = 0;
  for (const _ of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) n++;
  return n;
}

export function textStats(text: string) {
  const words = listWords(text);
  const sentences = text.split(/[.!?।॥。！？]+(?=\s|$|[^\d\s])|\n+/u).filter((s) => /[\p{L}\p{N}]/u.test(s)).length;
  return {
    words: words.length,
    characters: letters(text),
    noSpaces: letters(text.replace(/\s/g, "")),
    sentences,
    paragraphs: text.split(/\n\s*\n|\n/).filter((p) => p.trim()).length,
    /** Minutes at 238 words (silent) and 150 words (aloud) a minute. */
    reading: words.length / 238,
    speaking: words.length / 150,
  };
}

const COMMON = new Set("a an and are as at be been but by can did do for from had has have he her his i if in into is it its me my no not of on or our she so that the their them then there these they this to was we were what when which who will with would you your".split(" "));

export function topWords(text: string, limit = 8): { word: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const raw of listWords(text)) {
    const word = raw.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, "");
    if (word.length > 1 && !COMMON.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts].map(([word, count]) => ({ word, count })).filter((w) => w.count > 1).sort((a, b) => b.count - a.count).slice(0, limit);
}

export const TEXT_ACTIONS: { label: string; run: (t: string) => string }[] = [
  { label: "UPPER CASE", run: (t) => t.toUpperCase() },
  { label: "lower case", run: (t) => t.toLowerCase() },
  { label: "Title Case", run: (t) => t.toLowerCase().replace(/(^|[\s"“(\-/])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) },
  { label: "Sentence case", run: (t) => t.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\bi\b/g, "I") },
  { label: "Remove extra spaces", run: (t) => t.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim() },
  { label: "Join lines", run: (t) => t.replace(/([^\n])\n(?!\n)/g, "$1 ").replace(/ {2,}/g, " ") },
];
