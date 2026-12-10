// Admin, Claude, In the pipeline (canvas board S2, approved 9 Dec 2026): a draft opens as it will look when
// published, with what the claim check found marked on the text and explained in numbered cards.
import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import {
  changedSince,
  checkableBlocks,
  findPassage,
  partHashes,
  passageText,
  splitBlocks,
  type CheckedClaim,
  type ClaimPart,
} from "@/lib/claude/claimcheck-core";
import { formatShortDate, formatTime } from "@/lib/dates";
import { getStorySources } from "@/lib/story-sources";
import { PIPELINE_CHECKS } from "./pipeline-queue";

export type ReviewStatus = "held" | "changed" | "ready" | "unchecked";

export type Finding =
  | {
      n: number;
      kind: "claim";
      part: ClaimPart;
      block: number;
      mark: string;
      title: string;
      why: string;
      sourceSays: string | null;
      suggest: boolean;
    }
  | {
      n: number;
      kind: "rewrite";
      part: ClaimPart;
      block: number;
      title: string;
      pairs: { before: string; after: string; why: string }[];
    }
  | { n: number; kind: "problem"; title: string; text: string };

export type ReviewDraft = {
  id: number;
  version: string;
  state: "waiting" | "posted";
  status: ReviewStatus;
  statusText: string;
  kind: string;
  topic: string | null;
  readMinutes: number;
  drafted: string;
  // "From ddev.com, through Drupal Planet": the site, and the feed it came through when that feed is an aggregator.
  from: { name: string; url: string; via: string | null } | null;
  // The latest check, so the screen starts afresh after Check again.
  checkId: number | null;
  checkByText: string | null;
  overdue: boolean;
  title: string;
  summary: string;
  blocks: string[];
  imageUrl: string | null;
  imageAlt: string | null;
  author: string;
  sources: {
    id: number;
    n: number;
    title: string;
    url: string;
    site: string;
    date: string | null;
    passages: { text: string; backs: string }[];
  }[];
  checkedOn: string | null;
  // Parts edited since the last check ("Not checked since the edit"). Blocks by their index now.
  changed: { headline: boolean; summary: boolean; blocks: boolean[] };
  findings: Finding[];
  // What the check was against, in one line, or null when never checked.
  against: string | null;
  backedLine: string | null;
  problem: string | null;
};

export type QueueRow = {
  id: number;
  title: string;
  status: ReviewStatus | "posted";
  statusText: string;
  when: string;
  overdue: boolean;
};

const PART_NAME = (part: ClaimPart, para: number) =>
  part === "headline"
    ? "Headline"
    : part === "summary"
      ? "Summary"
      : `Paragraph ${para}`;
const VERDICT_TITLE: Record<string, string> = {
  overstated: "says more than the source",
  missing: "is not in the source",
  contradicted: "says what the source does not",
  supported: "is not backed by a passage",
};

const failing = (c: CheckedClaim) => c.verdict !== "supported" || !c.found;

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function statusText(
  status: ReviewStatus,
  failCount: number,
  problem: string | null,
): string {
  if (status === "ready") return "Ready: every statement is backed";
  if (status === "changed") return "Changed: check again before approving";
  if (status === "unchecked") return "Not checked against the source yet";
  if (failCount)
    return `Held: ${plural(failCount, "statement is", "statements are")} not backed`;
  if (problem)
    return `Held: ${PIPELINE_CHECKS.find((c) => (c.fails as readonly string[]).includes(problem))?.label ?? "a check"} failed`;
  return "Held";
}

const latestChecks = async (ids: number[]) => {
  if (!ids.length)
    return new Map<number, typeof schema.claimCheck.$inferSelect>();
  const rows = await db
    .select()
    .from(schema.claimCheck)
    .where(inArray(schema.claimCheck.storyId, ids))
    .orderBy(desc(schema.claimCheck.checkedAt), desc(schema.claimCheck.id));
  const out = new Map<number, typeof schema.claimCheck.$inferSelect>();
  for (const r of rows) if (!out.has(r.storyId)) out.set(r.storyId, r);
  return out;
};

function statusOf(
  s: {
    title: string;
    summary: string;
    body: string;
    claudeProblem: string | null;
  },
  check: typeof schema.claimCheck.$inferSelect | undefined,
): { status: ReviewStatus; fails: number } {
  if (!check) return { status: "unchecked", fails: 0 };
  const ch = changedSince(check.hashes, partHashes(s));
  if (ch.headline || ch.summary || ch.blocks.some(Boolean))
    return { status: "changed", fails: 0 };
  const fails = check.claims.filter(failing).length;
  return {
    status: check.outcome === "passed" && !s.claudeProblem ? "ready" : "held",
    fails,
  };
}

const when = (d: Date) =>
  `${formatShortDate(d)}, ${formatTime(d).replace(" UTC", "")}`;

export async function reviewQueue(
  items: {
    id: number;
    state: "waiting" | "posted";
    at: Date;
    checkBy: Date | null;
  }[],
  now: Date,
): Promise<QueueRow[]> {
  const ids = items.map((i) => i.id);
  if (!ids.length) return [];
  const [stories, checks] = await Promise.all([
    db
      .select({
        id: schema.story.id,
        title: schema.story.title,
        summary: schema.story.summary,
        body: schema.story.body,
        claudeProblem: schema.story.claudeProblem,
      })
      .from(schema.story)
      .where(inArray(schema.story.id, ids)),
    latestChecks(ids),
  ]);
  return items.map((i) => {
    const s = stories.find((x) => x.id === i.id)!;
    if (i.state === "posted") {
      const overdue = Boolean(i.checkBy && i.checkBy < now);
      return {
        id: i.id,
        title: s.title,
        status: "posted" as const,
        statusText: overdue
          ? "Live · check overdue"
          : `Live · check by ${formatTime(i.checkBy!)}`,
        when: when(i.at),
        overdue,
      };
    }
    const { status, fails } = statusOf(s, checks.get(i.id));
    return {
      id: i.id,
      title: s.title,
      status,
      statusText: statusText(status, fails, s.claudeProblem).split(":")[0],
      when: when(i.at),
      overdue: false,
    };
  });
}

export async function reviewDraft(
  id: number,
  now: Date,
): Promise<ReviewDraft | null> {
  const [s] = await db
    .select()
    .from(schema.story)
    .where(and(eq(schema.story.id, id), isNull(schema.story.deletedAt)));
  if (!s) return null;
  const [checks, topicRow, srcRows, sourcesView, feeds] = await Promise.all([
    latestChecks([id]),
    db
      .select({ name: schema.subject.name })
      .from(schema.storySubject)
      .innerJoin(
        schema.subject,
        eq(schema.subject.id, schema.storySubject.subjectId),
      )
      .where(
        and(
          eq(schema.storySubject.storyId, id),
          eq(schema.storySubject.primary, true),
        ),
      )
      .limit(1),
    db
      .select()
      .from(schema.storySource)
      .where(eq(schema.storySource.storyId, id))
      .orderBy(asc(schema.storySource.position), asc(schema.storySource.id)),
    getStorySources(s),
    db
      .select({
        name: schema.claudeSource.name,
        hosts: schema.claudeSource.hosts,
      })
      .from(schema.claudeSource),
  ]);
  const check = checks.get(id);
  const posted = s.status === "published";
  const { status, fails } = statusOf(s, check);
  const now2 = partHashes(s);
  const changed = check
    ? changedSince(check.hashes, now2)
    : { headline: false, summary: false, blocks: now2.blocks.map(() => false) };
  const blocks = splitBlocks(s.body);
  const paraNo = new Map(
    checkableBlocks(s.body).map((b, i) => [b.index, i + 1]),
  );
  // A claim's block index is where the block sat when checked; find where that text sits now.
  const nowIndex = (c: CheckedClaim) =>
    c.part === "body" && check
      ? now2.blocks.indexOf(check.hashes.blocks[c.block])
      : -1;

  const findings: Finding[] = [];
  let n = 0;
  if (check) {
    for (const c of check.claims.filter(failing)) {
      const at = nowIndex(c);
      if (c.part === "body" && at < 0) continue; // the paragraph was edited: "Not checked since the edit" says so
      if (c.part === "headline" && changed.headline) continue;
      if (c.part === "summary" && changed.summary) continue;
      const src = srcRows.find((r) => r.id === c.source);
      // What the source says: only ever the source's own words, found again in its stored text.
      let sourceSays: string | null = null;
      if (src?.text && c.passage) {
        const hit = c.ranges?.length
          ? { ranges: c.ranges }
          : findPassage(c.passage, src.text);
        if (hit) sourceSays = passageText(src.text, hit.ranges);
      }
      findings.push({
        n: ++n,
        kind: "claim",
        part: c.part,
        block: at,
        mark: c.claim,
        title: `${PART_NAME(c.part, paraNo.get(at) ?? at + 1)} ${VERDICT_TITLE[c.verdict] ?? "is not backed"}`,
        why:
          c.why ||
          "The check could not find a passage in the source that says this.",
        sourceSays,
        suggest: c.part === "headline" || c.part === "summary",
      });
    }
    const byPart = new Map<
      string,
      {
        part: ClaimPart;
        block: number;
        pairs: { before: string; after: string; why: string }[];
      }
    >();
    for (const r of check.rewrites.filter((x) => x.applied)) {
      const at =
        r.part === "body"
          ? now2.blocks.indexOf(check.hashes.blocks[r.block])
          : -1;
      const key = r.part === "body" ? `body:${at}` : r.part;
      const g = byPart.get(key) ?? { part: r.part, block: at, pairs: [] };
      g.pairs.push({ before: r.before, after: r.after, why: r.why });
      byPart.set(key, g);
    }
    for (const g of byPart.values()) {
      findings.push({
        n: ++n,
        kind: "rewrite",
        part: g.part,
        block: g.block,
        title: `Claude rewrote ${g.part === "headline" ? "the headline" : g.part === "summary" ? "the summary" : `paragraph ${paraNo.get(g.block) ?? g.block + 1}`}`,
        pairs: g.pairs,
      });
    }
  }
  if (s.claudeProblem) {
    const chip = PIPELINE_CHECKS.find((c) =>
      (c.fails as readonly string[]).includes(s.claudeProblem!),
    );
    findings.push({
      n: ++n,
      kind: "problem",
      title: chip ? `${chip.label}: failed` : "A check failed",
      text: s.claudeProblem,
    });
  }

  const first = srcRows[0];
  const feed = first ? feeds.find((f) => f.name === first.label) : undefined;
  const viaAggregator = Boolean(feed?.hosts.includes("*"));
  const bodyClaims = check ? check.claims.filter((c) => c.part === "body") : [];
  const bodyParas = check ? [...new Set(bodyClaims.map((c) => c.block))] : [];
  const backedParas = bodyParas.filter((b) =>
    bodyClaims.filter((c) => c.block === b).every((c) => !failing(c)),
  );
  let backedLine: string | null = null;
  if (check && bodyParas.length) {
    backedLine =
      backedParas.length === bodyParas.length
        ? `All ${plural(bodyParas.length, "body paragraph is", "body paragraphs are")} backed by passages from the source.`
        : `${backedParas.length} of ${plural(bodyParas.length, "body paragraph is", "body paragraphs are")} backed by passages from the source.`;
    if (!s.claudeProblem)
      backedLine +=
        " Other checks passed: the link is on the source's site, not a repeat, the headline fits, no promotional words.";
  }

  return {
    id: s.id,
    version: s.updatedAt.toISOString(),
    state: posted ? "posted" : "waiting",
    status,
    statusText: statusText(status, fails, s.claudeProblem),
    kind: s.kind,
    topic: topicRow[0]?.name ?? null,
    readMinutes: s.readMinutes,
    drafted: when(posted && s.publishedAt ? s.publishedAt : s.createdAt),
    from: first
      ? {
          name: viaAggregator ? first.site || first.label : first.label,
          url: first.url,
          via: viaAggregator ? first.label : null,
        }
      : null,
    checkId: check?.id ?? null,
    checkByText:
      posted && s.publishedAt
        ? formatTime(new Date(s.publishedAt.getTime() + 60 * 60_000))
        : null,
    overdue: Boolean(
      posted &&
      s.publishedAt &&
      s.publishedAt.getTime() + 60 * 60_000 < now.getTime(),
    ),
    title: s.title,
    summary: s.summary,
    blocks,
    imageUrl: s.imageUrl,
    imageAlt: s.imageAlt,
    author: s.author,
    sources: sourcesView.sources.map((x) => ({
      ...x,
      date: x.date ? formatShortDate(x.date) : null,
    })),
    checkedOn: sourcesView.checkedAt
      ? formatShortDate(sourcesView.checkedAt)
      : null,
    changed,
    findings,
    against: check
      ? first
        ? `Every statement was compared with ${first.textKind === "feed" ? `the ${first.site || "source"} feed's text` : `the page on ${first.site || "the source's site"}`}, read on ${formatShortDate(first.fetchedAt ?? check.checkedAt)}.`
        : "Checked."
      : null,
    backedLine,
    problem: s.claudeProblem,
  };
}

// Items Claude read and did not draft today, with the reason (the relevance step and the intake rules).
export async function passedOver(now: Date) {
  const since = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return db
    .select({
      title: schema.claudeSeen.title,
      link: schema.claudeSeen.link,
      reason: schema.claudeSeen.reason,
      source: schema.claudeSource.name,
      seenAt: schema.claudeSeen.seenAt,
    })
    .from(schema.claudeSeen)
    .innerJoin(
      schema.claudeSource,
      eq(schema.claudeSource.id, schema.claudeSeen.sourceId),
    )
    .where(
      and(
        eq(schema.claudeSeen.state, "skipped"),
        gte(schema.claudeSeen.seenAt, since),
      ),
    )
    .orderBy(desc(schema.claudeSeen.seenAt))
    .limit(30);
}
