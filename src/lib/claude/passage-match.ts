// Finding a passage in a text, word by word (Surak's quoteInText). No server code here: the Admin review screen
// uses it in the browser to place the marks on the article. claimcheck-core re-exports all of it.
export const QUOTE_MATCH_SHARE = 0.9;
// The longest passage shown under an article, in words.
export const PASSAGE_WORDS = 35;

// ---------------------------------------------------------------------------- words

type Word = { w: string; start: number; end: number };

function norm(token: string): string {
  return token.normalize("NFKC").toLowerCase();
}

// Words with where they sit in the original text. Anything that is not a letter or a digit separates words,
// so curly and straight quotes, dashes and apostrophes all count the same.
export function wordSpans(text: string): Word[] {
  const out: Word[] = [];
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const start = m.index ?? 0;
    out.push({ w: norm(m[0]), start, end: start + m[0].length });
  }
  return out;
}

export function words(text: string): string[] {
  return wordSpans(text).map((x) => x.w);
}

// Where `passage` sits in `text`, or null. Under 5 words the words must match exactly and in a row. From 5 words,
// 90% of the passage's words must appear in order within a window 1.5 times its length, allowing one skipped word
// at a time (Surak's quoteInText). A claim that rests on several places in the source (items of a list, a heading
// and a paragraph) may give up to 3 exact pieces joined by "..."; each piece of 2 words or more must be found.
// Returns each piece's offsets in source order, so what is shown is always the source's own text.
export type Found = { start: number; end: number; ranges: [number, number][] };

export function findPassage(passage: string, text: string): Found | null {
  const p = wordSpans(text);
  const pieces = passage
    .split(/\.\.\.|…/)
    .map((x) => words(x))
    .filter((x) => x.length > 0);
  if (!pieces.length || !p.length || pieces.length > 3) return null;
  if (pieces.length > 1 && pieces.some((q) => q.length < 2)) return null;
  const ranges: [number, number][] = [];
  for (const q of pieces) {
    const hit = findWords(q, p, 0);
    if (!hit) return null;
    ranges.push([p[hit.first].start, p[hit.last].end]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return { start: ranges[0][0], end: Math.max(...ranges.map((r) => r[1])), ranges };
}

// The first place at or after word `from` where the words `q` are found, as word indexes.
function findWords(q: string[], p: Word[], from: number): { first: number; last: number } | null {
  if (q.length < 5) {
    for (let i = from; i + q.length <= p.length; i++) {
      if (q.every((w, j) => p[i + j].w === w)) return { first: i, last: i + q.length - 1 };
    }
    return null;
  }
  const need = Math.ceil(q.length * QUOTE_MATCH_SHARE);
  const firsts = new Set(q.slice(0, 3));
  const span = Math.ceil(q.length * 1.5);
  for (let i = from; i < p.length; i++) {
    if (!firsts.has(p[i].w)) continue;
    let k = q.indexOf(p[i].w);
    let matched = 0;
    let last = i;
    for (let j = i; j < Math.min(p.length, i + span) && k < q.length; j++) {
      if (p[j].w === q[k]) {
        matched++;
        k++;
        last = j;
      } else if (k + 1 < q.length && p[j].w === q[k + 1]) {
        matched++;
        k += 2;
        last = j;
      }
    }
    if (matched >= need) return { first: i, last };
  }
  return null;
}

// A passage for the article page: the source's own text in the recorded ranges, pieces joined by " … ", cut to
// PASSAGE_WORDS words in all.
export function passageText(source: string, ranges: [number, number][], maxWords = PASSAGE_WORDS): string {
  let left = maxWords;
  const out: string[] = [];
  for (const [start, end] of ranges) {
    if (left <= 0) break;
    const raw = source.slice(start, end).replace(/\s+/g, " ").trim();
    const spans = wordSpans(raw);
    if (spans.length <= left) {
      out.push(raw);
      left -= spans.length;
    } else {
      out.push(`${raw.slice(0, spans[left - 1].end).trim()}…`);
      left = 0;
    }
  }
  return out.join(" … ");
}


// ---------------------------------------------------------------------------- the article's blocks

// An article's body as blocks: paragraphs split on blank lines, and every "## " line a block of its own, even when
// a paragraph follows it on the next line. The article page, the claim check and the Admin review all use this.
export function splitBlocks(body: string): string[] {
  const out: string[] = [];
  for (const block of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let para: string[] = [];
    for (const line of block.split("\n")) {
      if (/^##\s/.test(line.trim())) {
        if (para.join("").trim()) out.push(para.join("\n").trim());
        para = [];
        out.push(line.trim());
      } else para.push(line);
    }
    if (para.join("").trim()) out.push(para.join("\n").trim());
  }
  return out;
}

export function joinBlocks(blocks: string[]): string {
  return blocks
    .map((b) => b.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

export const isSubhead = (block: string) => block.startsWith("## ");
