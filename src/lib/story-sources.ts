// The Sources section under an article (canvas board S1, approved 9 Dec 2026): one line per source, and behind
// "Show the checked passages" the source's own sentences that back the article, cut from the stored source text
// at the offsets the claim check recorded. Never the model's wording, never the stored text in full.
import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  changedSince,
  checkableBlocks,
  partHashes,
  PASSAGES_SHOWN,
  passageText,
  type CheckedClaim,
} from "@/lib/claude/claimcheck-core";

export type SourcePassage = { text: string; backs: string };
export type StorySourceView = {
  id: number;
  n: number;
  title: string;
  url: string;
  site: string;
  date: Date | null;
  passages: SourcePassage[];
};
export type StorySourcesView = {
  sources: StorySourceView[];
  // The check passed and nothing has changed since: the green mark and the "Checked on" line show.
  checkedAt: Date | null;
};

function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// "the headline", "the summary", "paragraph 2", joined: "Backs the headline and paragraph 2".
// "Backs the headline, the summary and paragraph 2": in the order they come in the article.
const rank = (part: string) =>
  part === "the headline"
    ? -2
    : part === "the summary"
      ? -1
      : Number(part.replace(/\D/g, "")) || 0;

function backsLine(parts: string[]): string {
  const list = [...new Set(parts)].sort((a, b) => rank(a) - rank(b));
  if (list.length === 1) return `Backs ${list[0]}`;
  return `Backs ${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

export async function getStorySources(story: {
  id: number;
  title: string;
  summary: string;
  body: string;
}): Promise<StorySourcesView> {
  const [rows, [check]] = await Promise.all([
    db
      .select({
        id: schema.storySource.id,
        label: schema.storySource.label,
        url: schema.storySource.url,
        title: schema.storySource.title,
        site: schema.storySource.site,
        sourceDate: schema.storySource.sourceDate,
        text: schema.storySource.text,
      })
      .from(schema.storySource)
      .where(eq(schema.storySource.storyId, story.id))
      .orderBy(asc(schema.storySource.position), asc(schema.storySource.id)),
    db
      .select()
      .from(schema.claimCheck)
      .where(eq(schema.claimCheck.storyId, story.id))
      .orderBy(desc(schema.claimCheck.checkedAt), desc(schema.claimCheck.id))
      .limit(1),
  ]);

  // Which parts still read as they did when checked: only their claims keep their citations.
  const now = partHashes(story);
  const changed = check ? changedSince(check.hashes, now) : null;
  const paraNo = new Map(
    checkableBlocks(story.body).map((b, i) => [b.index, i + 1]),
  );
  const stillTrue = (c: CheckedClaim) => {
    if (!changed) return false;
    if (c.part === "headline") return !changed.headline;
    if (c.part === "summary") return !changed.summary;
    // A block is matched by its hash wherever it sits now, so look the claim's block up by its old hash.
    const oldHash = check!.hashes.blocks[c.block];
    const nowIndex = now.blocks.indexOf(oldHash);
    return nowIndex >= 0;
  };
  const partName = (c: CheckedClaim) => {
    if (c.part === "headline") return "the headline";
    if (c.part === "summary") return "the summary";
    const nowIndex = now.blocks.indexOf(check!.hashes.blocks[c.block]);
    return `paragraph ${paraNo.get(nowIndex) ?? nowIndex + 1}`;
  };
  const order = (c: CheckedClaim) =>
    c.part === "headline"
      ? -2
      : c.part === "summary"
        ? -1
        : now.blocks.indexOf(check!.hashes.blocks[c.block]);

  const sources: StorySourceView[] = rows.map((r, i) => {
    let passages: SourcePassage[] = [];
    if (check && r.text) {
      // The header Drush Hour puts at the top of a source's text (title, site and date, link: source-page.ts
      // withHeader) counts for the check but is not quoted to readers: the date in it is written by us.
      const at = r.text.indexOf(`${r.url}\n\n`);
      const bodyFrom = at >= 0 && at < 1000 ? at + r.url.length + 2 : 0;
      const byOffset = new Map<
        string,
        {
          start: number;
          end: number;
          ranges: [number, number][];
          parts: string[];
          first: number;
        }
      >();
      for (const c of check.claims) {
        if (
          c.source !== r.id ||
          c.verdict !== "supported" ||
          !c.found ||
          c.start === null ||
          c.end === null ||
          !stillTrue(c)
        )
          continue;
        const ranges = (c.ranges ?? [[c.start, c.end]]).filter(
          ([a]) => a >= bodyFrom,
        );
        if (!ranges.length) continue;
        const key = ranges.map(([a, b]) => `${a}-${b}`).join(",");
        const hit = byOffset.get(key) ?? {
          start: ranges[0][0],
          end: Math.max(...ranges.map(([, b]) => b)),
          ranges,
          parts: [],
          first: order(c),
        };
        hit.parts.push(partName(c));
        hit.first = Math.min(hit.first, order(c));
        byOffset.set(key, hit);
      }
      // Passages that overlap another are dropped in favour of the one backing more of the article.
      const list = [...byOffset.values()].sort(
        (a, b) => b.parts.length - a.parts.length || a.first - b.first,
      );
      const kept: typeof list = [];
      for (const p of list) {
        if (kept.some((k) => p.start < k.end && k.start < p.end)) {
          const k = kept.find((x) => p.start < x.end && x.start < p.end)!;
          k.parts.push(...p.parts);
          continue;
        }
        kept.push(p);
      }
      passages = kept
        .slice(0, PASSAGES_SHOWN)
        .sort((a, b) => a.first - b.first)
        .map((p) => ({
          text: passageText(r.text!, p.ranges),
          backs: backsLine(p.parts),
        }));
    }
    return {
      id: r.id,
      n: i + 1,
      title: r.title || r.label,
      url: r.url,
      site: r.site || siteOf(r.url),
      date: r.sourceDate,
      passages,
    };
  });

  const nothingChanged = changed
    ? !changed.headline && !changed.summary && !changed.blocks.some(Boolean)
    : false;
  return {
    sources,
    checkedAt:
      check && check.outcome === "passed" && nothingChanged
        ? check.checkedAt
        : null,
  };
}
