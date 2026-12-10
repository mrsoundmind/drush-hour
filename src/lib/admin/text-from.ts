// Turns HTML, Markdown and plain text into the article body format: paragraphs separated by a blank line,
// subheads starting "## " (see src/components/story-body.tsx). Text only: no markup survives.

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  copy: "©",
  reg: "®",
  trade: "™",
  middot: "·",
  bull: "•",
  eacute: "é",
  egrave: "è",
  aacute: "á",
  oacute: "ó",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

// Blocks to body text: whitespace inside a block collapsed, blocks joined by a blank line.
function joinBlocks(blocks: string[]): string {
  return blocks
    .map((b) => b.replace(/[ \t\r\n ]+/g, " ").trim())
    .filter((b) => b && b !== "##")
    .join("\n\n");
}

export function htmlTitle(html: string): string {
  const og = /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1];
  const t = og ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  return decodeEntities(t).replace(/\s+/g, " ").trim().slice(0, 200);
}

export function htmlToBody(html: string): string {
  let h = html.replace(/<!--[\s\S]*?-->/g, " ");
  h = h.replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|form|button|select|canvas|object)\b[\s\S]*?<\/\1\s*>/gi, " ");
  // A page's own article or main area, when it marks one, holds the text worth reading.
  const inner = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(h)?.[1] ?? /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(h)?.[1];
  if (inner && inner.replace(/<[^>]+>/g, "").trim().length > 200) h = inner;
  h = h
    .replace(/<h[1-6]\b[^>]*>/gi, "\u0000## ")
    .replace(/<\/h[1-6]\s*>/gi, "\u0000")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?(p|div|section|article|main|header|aside|li|ul|ol|dl|dt|dd|tr|table|blockquote|pre|figure|figcaption|hr)\b[^>]*>/gi, "\u0000")
    .replace(/<[^>]+>/g, "");
  return joinBlocks(decodeEntities(h).split("\u0000"));
}

export function markdownToBody(md: string): string {
  const text = md.replace(/\r\n?/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const blocks: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) blocks.push(current.join(" "));
    current = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || /^```/.test(line) || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flush();
      continue;
    }
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
    if (heading) {
      flush();
      blocks.push(`## ${inlineMarkdown(heading[1])}`);
      continue;
    }
    const item = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      blocks.push(inlineMarkdown(item[1]));
      continue;
    }
    current.push(inlineMarkdown(line.replace(/^>\s?/, "")));
  }
  flush();
  return joinBlocks(blocks);
}

function inlineMarkdown(s: string): string {
  return decodeEntities(
    s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/`([^`]+)`/g, "$1"),
  );
}

export function plainToBody(text: string): string {
  return joinBlocks(text.replace(/\r\n?/g, "\n").split(/\n\s*\n/));
}
