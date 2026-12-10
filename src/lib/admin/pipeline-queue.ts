// Admin, Claude, "In the pipeline": what Claude has drafted that a person hasn't checked yet. Drafts waiting for an
// editor (status "review"), and posts that went live by themselves and wait for an editor's check within the hour.
// The same posts the Desk shows; deciding one here or there decides it in both.
import "server-only";
import { and, asc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";

const { story, storySource, storySubject, subject } = schema;

// An editor checks a post Claude made by itself within this long.
export const CHECK_WITHIN_MINUTES = 60;

// The pipeline's checks, in the order it runs them (src/lib/claude/pipeline.ts, check()). It stops at the first one
// that fails, so the checks after a failure were not run.
export const PIPELINE_CHECKS = [
  { label: "Headline fits", fails: ["The headline is missing or too long."] },
  {
    label: "Plain words",
    fails: ["The draft uses an em dash.", "The draft uses promotional words."],
  },
  {
    label: "Links to the source",
    fails: [
      "The item has no working link.",
      "The link does not go to the source's own site.",
      "The link does not use https.",
      "The link is not on this source's own site.",
    ],
  },
  {
    label: "Publisher allowed",
    fails: ["The link is from a publisher Drush Hour does not use."],
  },
  {
    label: "Not a repeat",
    fails: [
      "An article with this link exists already.",
      "An article with this headline was written in the last 30 days.",
    ],
  },
] as const;

export type PipelineItem = {
  id: number;
  state: "waiting" | "posted";
  kind: string;
  title: string;
  summary: string;
  body: string;
  imageUrl: string | null;
  imageAlt: string | null;
  topic: string | null;
  at: Date;
  checkBy: Date | null;
  source: { label: string; url: string } | null;
  problem: string | null;
  isSample: boolean;
};

export async function inPipeline(now: Date): Promise<PipelineItem[]> {
  const rows = await db
    .select()
    .from(story)
    .where(
      and(
        eq(story.byClaude, true),
        isNull(story.deletedAt),
        or(
          eq(story.status, "review"),
          and(
            eq(story.status, "published"),
            lte(story.publishedAt, now),
            isNull(story.checkedAt),
          ),
        ),
      ),
    )
    .orderBy(asc(story.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [sources, topics] = await Promise.all([
    db
      .select()
      .from(storySource)
      .where(inArray(storySource.storyId, ids))
      .orderBy(asc(storySource.position), asc(storySource.id)),
    db
      .select({ storyId: storySubject.storyId, name: subject.name })
      .from(storySubject)
      .innerJoin(subject, eq(subject.id, storySubject.subjectId))
      .where(
        and(inArray(storySubject.storyId, ids), eq(storySubject.primary, true)),
      ),
  ]);
  const items: PipelineItem[] = rows.map((r) => {
    const posted = r.status === "published";
    const src = sources.find((s) => s.storyId === r.id);
    return {
      id: r.id,
      state: posted ? "posted" : "waiting",
      kind: r.kind,
      title: r.title,
      summary: r.summary,
      body: r.body,
      imageUrl: r.imageUrl,
      imageAlt: r.imageAlt,
      topic: topics.find((t) => t.storyId === r.id)?.name ?? null,
      at: posted && r.publishedAt ? r.publishedAt : r.createdAt,
      checkBy:
        posted && r.publishedAt
          ? new Date(r.publishedAt.getTime() + CHECK_WITHIN_MINUTES * 60_000)
          : null,
      source: src ? { label: src.label, url: src.url } : null,
      problem: r.claudeProblem,
      isSample: r.isSample,
    };
  });
  // Live posts first, the one whose check is due soonest at the top; then drafts, newest first.
  return [
    ...items
      .filter((i) => i.state === "posted")
      .sort((a, b) => a.checkBy!.getTime() - b.checkBy!.getTime()),
    ...items
      .filter((i) => i.state === "waiting")
      .sort((a, b) => b.at.getTime() - a.at.getTime()),
  ];
}
