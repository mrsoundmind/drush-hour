// Drush Hour's own picture cards, drawn as SVG: the 1200 x 628 title card for an article Claude drafts (MD-05: every
// article has an image, also its share preview), and the plain topic card an editor can pick instead. Pure functions
// with every piece of text escaped, so the seed can draw them too; src/lib/claude/banner.ts saves them.
const LOOKS: Record<
  string,
  { from: string; to: string; label: string; accent: string }
> = {
  Security: {
    from: "#0F172A",
    to: "#1E293B",
    label: "SECURITY ADVISORY",
    accent: "#FBBF24",
  },
  Release: {
    from: "#4F46E5",
    to: "#312E81",
    label: "RELEASE",
    accent: "#C7D2FE",
  },
  Event: { from: "#0F766E", to: "#134E4A", label: "EVENT", accent: "#99F6E4" },
  Forecast: {
    from: "#6D28D9",
    to: "#3B0764",
    label: "FORECAST",
    accent: "#DDD6FE",
  },
  Report: {
    from: "#4F46E5",
    to: "#1E1B4B",
    label: "DRUPAL NEWS",
    accent: "#C7D2FE",
  },
};

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && `${line} ${word}`.length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

export function bannerSvg({
  kind,
  headline,
  source,
}: {
  kind: string;
  headline: string;
  source: string;
}): string {
  const look = LOOKS[kind] ?? LOOKS.Report;
  let size = 60;
  let lines = wrap(headline, 30);
  if (lines.length > 4) {
    size = 48;
    lines = wrap(headline, 38);
  }
  if (lines.length > 5) lines = [...lines.slice(0, 4), `${lines[4]}…`];
  const lineHeight = Math.round(size * 1.18);
  const top = 314 - ((lines.length - 1) * lineHeight) / 2 + size / 3;
  const text = lines
    .map(
      (l, i) =>
        `<text x="72" y="${Math.round(top + i * lineHeight)}">${esc(l)}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 628" width="1200" height="628" font-family="Inter, system-ui, sans-serif">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${look.from}"/><stop offset="1" stop-color="${look.to}"/></linearGradient></defs>
<rect width="1200" height="628" fill="url(#g)"/>
<rect x="72" y="72" width="12" height="40" rx="3" fill="${look.accent}"/>
<text x="100" y="104" font-size="28" font-weight="700" letter-spacing="3" fill="${look.accent}">${look.label}</text>
<g font-size="${size}" font-weight="800" fill="#FFFFFF">${text}</g>
<text x="72" y="566" font-size="26" font-weight="600" fill="#FFFFFF" fill-opacity="0.75">${esc(source)}</text>
<text x="1128" y="566" font-size="26" font-weight="800" text-anchor="end" fill="#FFFFFF">Drush Hour</text>
</svg>
`;
}

// The plain topic card (Admin, Claude, Change picture): the topic's colour, a small DRUSH HOUR label, the topic large.
const TOPIC_COLOURS: Record<string, { from: string; to: string }> = {
  "Drupal CMS": { from: "#2563EB", to: "#1E3A8A" },
  "Drupal core": { from: "#4F46E5", to: "#312E81" },
  Security: { from: "#0F172A", to: "#334155" },
  "Drupal Association": { from: "#0E7490", to: "#164E63" },
  Community: { from: "#B45309", to: "#78350F" },
  Events: { from: "#0F766E", to: "#134E4A" },
};

export function topicCardSvg(topic: string): string {
  const c = TOPIC_COLOURS[topic] ?? TOPIC_COLOURS["Drupal core"];
  const lines = wrap(topic, 18).slice(0, 3);
  const size = lines.length > 2 ? 88 : 108;
  const lineHeight = Math.round(size * 1.1);
  const top = 340 - ((lines.length - 1) * lineHeight) / 2 + size / 3;
  const text = lines
    .map(
      (l, i) =>
        `<text x="72" y="${Math.round(top + i * lineHeight)}">${esc(l)}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 628" width="1200" height="628" font-family="Inter, system-ui, sans-serif">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.from}"/><stop offset="1" stop-color="${c.to}"/></linearGradient></defs>
<rect width="1200" height="628" fill="url(#g)"/>
<text x="72" y="104" font-size="28" font-weight="800" letter-spacing="4" fill="#FFFFFF" fill-opacity="0.85">DRUSH HOUR</text>
<g font-size="${size}" font-weight="800" fill="#FFFFFF">${text}</g>
</svg>
`;
}

export function topicCardAlt(topic: string): string {
  return `Drush Hour card: ${topic}`;
}

export function bannerAlt(kind: string, headline: string): string {
  return `Title card, ${(LOOKS[kind] ?? LOOKS.Report).label.toLowerCase()}: ${headline}`;
}
