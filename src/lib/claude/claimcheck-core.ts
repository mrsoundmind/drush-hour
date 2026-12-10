// The claim check's rules that need no database and no Claude: the strict passage match, paragraph hashes,
// the host rule, the publish rule, link matching, feed dates and robots.txt. No "server-only", so the tests
// (claimcheck-core.test.ts, run with `npx tsx --test`) can load it.
//
// Ported from Surak (~/Documents/ai-economy-radar/src/signals/webcheck.ts, `words` and `quoteInText`), with one
// change: the match also says where in the source the passage starts and ends, so the article page can show the
// source's own words, cut from the stored text, never the model's copy of them.
import { createHash } from "node:crypto";

// How much of a passage must appear, in order, for it to count as found (Surak's QUOTE_MATCH_SHARE).
export { QUOTE_MATCH_SHARE, PASSAGE_WORDS } from "./passage-match";
// Source text kept for the check and for the passages, per source.
export const SOURCE_CHARS = 12_000;
// Under this much text a fetched page is not worth checking against: the feed text is used instead.
export const MIN_PAGE_CHARS = 300;
// On the article page: at most this many passages per source, each cut to this many words.
export const PASSAGES_SHOWN = 4;

export const CLAIM_VERDICTS = ["supported", "overstated", "contradicted", "missing"] as const;
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number];
export const VERDICT_WORDS: Record<ClaimVerdict, string> = {
  supported: "Backed by the source",
  overstated: "Says more than the source",
  contradicted: "The source says otherwise",
  missing: "Not in the source",
};

export const CLAIM_PARTS = ["headline", "summary", "body"] as const;
export type ClaimPart = (typeof CLAIM_PARTS)[number];

// One claim, as stored on a claim_check row. `block` is the body block's index (see splitBlocks), -1 for the
// headline and summary. `start` and `end` are character offsets into the source's stored text, set only when
// code found the passage there.
export type CheckedClaim = {
  part: ClaimPart;
  block: number;
  claim: string;
  verdict: ClaimVerdict;
  source: number | null;
  passage: string;
  why: string;
  found: boolean;
  start: number | null;
  end: number | null;
  // Each exact piece of the passage, in source order (one piece for most claims).
  ranges?: [number, number][];
};

// A rewrite Claude made of a failing part. `applied`: the re-check backed it, so the article now reads `after`.
// Not applied: the part still failed, the article keeps `before`, and the editor sees both.
export type ClaimRewrite = { part: ClaimPart; block: number; before: string; after: string; why: string; applied: boolean };

// ---------------------------------------------------------------------------- words

export { findPassage, passageText, wordSpans, words, type Found } from "./passage-match";

// ---------------------------------------------------------------------------- the article's blocks

// The body is one string: blocks separated by a blank line, a subhead is a block starting "## "
// (src/components/story-body.tsx). The editor's in-place edit splits and joins it the same way.
import { isSubhead, joinBlocks, splitBlocks } from "./passage-match";

export { isSubhead, joinBlocks, splitBlocks };

export function checkableBlocks(body: string): { index: number; text: string }[] {
  const blocks = splitBlocks(body);
  const out: { index: number; text: string }[] = [];
  for (let i = 0; i < blocks.length; i++) {
    if (/^##\s+over to you\b/i.test(blocks[i])) break;
    if (!isSubhead(blocks[i])) out.push({ index: i, text: blocks[i] });
  }
  return out;
}

export function textHash(text: string): string {
  return createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);
}

export type PartHashes = { headline: string; summary: string; blocks: string[] };

export function partHashes(a: { title: string; summary: string; body: string }): PartHashes {
  return { headline: textHash(a.title), summary: textHash(a.summary), blocks: splitBlocks(a.body).map(textHash) };
}

// Which parts changed since the check: those show "Not checked since the edit" and lose their citations.
export function changedSince(
  checked: PartHashes,
  now: PartHashes,
): { headline: boolean; summary: boolean; blocks: boolean[] } {
  const seen = new Set(checked.blocks);
  return {
    headline: checked.headline !== now.headline,
    summary: checked.summary !== now.summary,
    // A block counts as unchanged when the same text was checked, wherever it sits now.
    blocks: now.blocks.map((h) => !seen.has(h)),
  };
}

// ---------------------------------------------------------------------------- links and hosts

const TRACKING = /^(utm_[a-z]+|fbclid|gclid|mc_cid|mc_eid|_hsenc|_hsmi|ref_src)$/i;

// A link without tracking parameters, fragment or trailing slash, so the same post arriving through two feeds
// (Dries Buytaert's blog directly and through Planet) counts once.
export function sameLinkKey(raw: string): string {
  try {
    const u = new URL(raw.trim());
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    const s = u.toString();
    return s.endsWith("/") ? s.slice(0, -1) : s;
  } catch {
    return raw.trim();
  }
}

export const bareHostname = (host: string) => host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");

// A host is blocked when it is a blocked publisher's host or one of its subdomains.
export function isBlockedHost(host: string, blocked: string[]): boolean {
  const h = bareHostname(host);
  return blocked.some((b) => {
    const x = bareHostname(b);
    return x && (h === x || h.endsWith(`.${x}`));
  });
}

export const HOST_MESSAGES = {
  noLink: "The item has no working link.",
  notHttps: "The link does not use https.",
  notOwnSite: "The link is not on this source's own site.",
  blocked: "The link is from a publisher Drush Hour does not use.",
} as const;

// The host rule: https, never a blocked publisher (whatever the source says), and on the source's allowed hosts,
// or any host when the source's list is "*" (aggregators such as Planet). An empty list means the feed's own host.
export function hostProblem(link: string, source: { url: string; hosts: string[] }, blocked: string[]): string | null {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return HOST_MESSAGES.noLink;
  }
  if (isBlockedHost(u.hostname, blocked)) return HOST_MESSAGES.blocked;
  if (u.protocol !== "https:") return HOST_MESSAGES.notHttps;
  if (source.hosts.includes("*")) return null;
  let own = "";
  try {
    own = new URL(source.url).hostname;
  } catch {}
  const allowed = (source.hosts.length ? source.hosts : [own]).map(bareHostname);
  return allowed.includes(bareHostname(u.hostname)) ? null : HOST_MESSAGES.notOwnSite;
}

// ---------------------------------------------------------------------------- the publish rule

export type SourceHandling = "editor" | "auto";

// An article posts by itself only when all of these hold. Anything else goes to an editor.
export function maySelfPublish(a: {
  handling: SourceHandling;
  kindSwitchOn: boolean;
  problem: string | null;
  outcome: "passed" | "held" | null;
  forecast: boolean;
}): boolean {
  return a.handling === "auto" && a.kindSwitchOn && a.problem === null && a.outcome === "passed" && !a.forecast;
}

// The claim check's verdict on a list of claims: passed only when there is at least one claim and every one is
// backed by a passage that code found in the source.
export function outcomeOf(claims: CheckedClaim[]): "passed" | "held" {
  return claims.length > 0 && claims.every((c) => c.verdict === "supported" && c.found) ? "passed" : "held";
}

// ---------------------------------------------------------------------------- dates

// A feed date, or null when there is none or it cannot be read (never "Invalid Date").
export function feedDate(raw: string | null | undefined): Date | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------- robots.txt

// Is `path` allowed for us by this robots.txt? The group for our own agent name, else the "*" group. The longest
// matching rule wins, and Allow wins a tie. Supports "*" and "$" in rules. An empty Disallow allows everything.
export function robotsAllows(robots: string, path: string, agent = "drushhour"): boolean {
  type Group = { agents: string[]; rules: { allow: boolean; pattern: string }[] };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (key === "disallow" && value === "") continue;
      current.rules.push({ allow: key === "allow", pattern: value });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.toLowerCase().includes(a)));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; len: number } | null = null;
  for (const g of chosen) {
    for (const r of g.rules) {
      if (!robotsRuleMatches(r.pattern, path)) continue;
      const len = r.pattern.length;
      if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
    }
  }
  return best ? best.allow : true;
}

function robotsRuleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp(`^${body.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}${anchored ? "$" : ""}`);
  return re.test(path);
}
