// Admin's reads and shared writes for articles (the `story` table). Every caller checks requireAdmin first.
import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { StoryStatus } from "@/db/schema";
import { logActivity } from "./activity";
import { MESSAGES, TOPICS, type TopicName } from "./article-status";
import { deleteMediaIfUnused, sweepUnusedMedia } from "./uploads";

const { story, storySubject, storySource, subject, user, claudeRun } = schema;

export const BIN_DAYS = 30;
const DAY_MS = 86_400_000;

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// A time for raw SQL. Drizzle's postgres driver takes dates as text, so a Date is sent as ISO text and cast.
function at(d: Date): SQL {
  return sql`${d.toISOString()}::timestamptz`;
}

export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// ---------------------------------------------------------------------------
// The Articles tab
// ---------------------------------------------------------------------------

export const FILTERS = ["all", "live", "scheduled", "drafts", "claude"] as const;
export type Filter = (typeof FILTERS)[number];

function filterWhere(f: Filter, now: Date): SQL | undefined {
  switch (f) {
    case "live":
      return and(eq(story.status, "published"), or(isNull(story.publishedAt), lte(story.publishedAt, now)));
    case "scheduled":
      return and(eq(story.status, "published"), sql`${story.publishedAt} > ${at(now)}`);
    case "drafts":
      return inArray(story.status, ["draft", "review", "ready"]);
    case "claude":
      return eq(story.byClaude, true);
    default:
      return undefined;
  }
}

export async function articleCounts(now: Date): Promise<Record<Filter, number>> {
  const [row] = await db
    .select({
      all: count(),
      live: sql<number>`count(*) filter (where ${story.status} = 'published' and (${story.publishedAt} is null or ${story.publishedAt} <= ${at(now)}))`.mapWith(Number),
      scheduled: sql<number>`count(*) filter (where ${story.status} = 'published' and ${story.publishedAt} > ${at(now)})`.mapWith(Number),
      drafts: sql<number>`count(*) filter (where ${story.status} in ('draft', 'review', 'ready'))`.mapWith(Number),
      claude: sql<number>`count(*) filter (where ${story.byClaude})`.mapWith(Number),
    })
    .from(story)
    .where(isNull(story.deletedAt));
  return { all: row?.all ?? 0, live: row?.live ?? 0, scheduled: row?.scheduled ?? 0, drafts: row?.drafts ?? 0, claude: row?.claude ?? 0 };
}

export const LIST_LIMIT = 100;

export async function listArticles(f: Filter, now: Date) {
  return db
    .select({
      id: story.id,
      slug: story.slug,
      title: story.title,
      status: story.status,
      publishedAt: story.publishedAt,
      createdAt: story.createdAt,
      updatedAt: story.updatedAt,
      author: story.author,
      byClaude: story.byClaude,
      claudeRunId: story.claudeRunId,
      imageUrl: story.imageUrl,
      isSample: story.isSample,
      topic: subject.name,
    })
    .from(story)
    .leftJoin(storySubject, and(eq(storySubject.storyId, story.id), eq(storySubject.primary, true)))
    .leftJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(and(isNull(story.deletedAt), filterWhere(f, now)))
    .orderBy(desc(story.updatedAt), desc(story.id))
    .limit(LIST_LIMIT);
}

export type ArticleRow = Awaited<ReturnType<typeof listArticles>>[number];

// Tab badges for the Admin frame.
export async function tabCounts(): Promise<{ articles: number; bin: number }> {
  const [row] = await db
    .select({
      articles: sql<number>`count(*) filter (where ${story.deletedAt} is null)`.mapWith(Number),
      bin: sql<number>`count(*) filter (where ${story.deletedAt} is not null)`.mapWith(Number),
    })
    .from(story);
  return { articles: row?.articles ?? 0, bin: row?.bin ?? 0 };
}

// At a glance, beside every Admin tab.
export async function glance(now: Date) {
  const today = startOfUtcDay(now);
  const [s] = await db
    .select({
      liveToday: sql<number>`count(*) filter (where ${story.deletedAt} is null and ${story.status} = 'published' and ${story.publishedAt} >= ${at(today)} and ${story.publishedAt} <= ${at(now)})`.mapWith(Number),
      liveTodaySample: sql<boolean>`coalesce(bool_or(${story.isSample}) filter (where ${story.deletedAt} is null and ${story.status} = 'published' and ${story.publishedAt} >= ${at(today)} and ${story.publishedAt} <= ${at(now)}), false)`,
      waiting: sql<number>`count(*) filter (where ${story.deletedAt} is null and ${story.status} = 'review')`.mapWith(Number),
      waitingSample: sql<boolean>`coalesce(bool_or(${story.isSample}) filter (where ${story.deletedAt} is null and ${story.status} = 'review'), false)`,
      bin: sql<number>`count(*) filter (where ${story.deletedAt} is not null)`.mapWith(Number),
      binSample: sql<boolean>`coalesce(bool_or(${story.isSample}) filter (where ${story.deletedAt} is not null), false)`,
    })
    .from(story);
  const [r] = await db.select({ n: count() }).from(claudeRun).where(gte(claudeRun.startedAt, today));
  return {
    liveToday: s?.liveToday ?? 0,
    waiting: s?.waiting ?? 0,
    runsToday: r?.n ?? 0,
    bin: s?.bin ?? 0,
    // Only when a number counts seeded sample rows.
    sample: Boolean((s?.liveToday && s.liveTodaySample) || (s?.waiting && s.waitingSample) || (s?.bin && s.binSample)),
  };
}

// ---------------------------------------------------------------------------
// One article, for the Edit form
// ---------------------------------------------------------------------------

export async function getArticle(id: number) {
  const [row] = await db.select().from(story).where(and(eq(story.id, id), isNull(story.deletedAt))).limit(1);
  if (!row) return null;
  const [topic] = await db
    .select({ name: subject.name })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(and(eq(storySubject.storyId, id), eq(storySubject.primary, true)))
    .limit(1);
  const [source] = await db
    .select({ url: storySource.url })
    .from(storySource)
    .where(eq(storySource.storyId, id))
    .orderBy(asc(storySource.position), asc(storySource.id))
    .limit(1);
  return { ...row, topic: topic?.name ?? null, sourceUrl: source?.url ?? "" };
}

export type Article = NonNullable<Awaited<ReturnType<typeof getArticle>>>;

// ---------------------------------------------------------------------------
// Shared writes
// ---------------------------------------------------------------------------

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

// A slug from the headline, unique across every article, binned ones included.
export async function uniqueSlug(title: string, exceptId?: number, q: Db | Tx = db): Promise<string> {
  const base = slugify(title.replace(/\[|\]/g, "")) || "article";
  const taken = await q
    .select({ id: story.id, slug: story.slug })
    .from(story)
    .where(or(eq(story.slug, base), sql`${story.slug} like ${`${base}-%`}`));
  const others = new Set(taken.filter((t) => t.id !== exceptId).map((t) => t.slug));
  if (!others.has(base)) return base;
  for (let n = 2; ; n++) if (!others.has(`${base}-${n}`)) return `${base}-${n}`;
}

export function readMinutes(body: string) {
  return Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 220));
}

export function sourceLabel(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 80);
  }
}

// The subject row for one of the six Write topics. Made on first use when the seed did not include it.
export async function topicSubjectId(name: string, q: Db | Tx = db): Promise<number | null> {
  const known = TOPICS.find((t) => t.name === name);
  const [found] = await q
    .select({ id: subject.id })
    .from(subject)
    .where(and(eq(subject.kind, "topic"), eq(subject.name, name)))
    .limit(1);
  if (found) return found.id;
  if (!known) return null;
  await q.insert(subject).values({ slug: known.slug, name: known.name, kind: "topic" }).onConflictDoNothing();
  const [made] = await q.select({ id: subject.id }).from(subject).where(eq(subject.slug, known.slug)).limit(1);
  return made?.id ?? null;
}

// The primary subject is the kicker. Other tags stay as they are.
// Changing the topic takes the article off the old topic. Other subjects the Desk linked (people, modules) stay.
export async function setPrimaryTopic(q: Db | Tx, storyId: number, subjectId: number) {
  const oldTopics = q
    .select({ id: subject.id })
    .from(subject)
    .where(and(eq(subject.kind, "topic"), sql`${subject.id} <> ${subjectId}`));
  await q
    .delete(storySubject)
    .where(and(eq(storySubject.storyId, storyId), eq(storySubject.primary, true), inArray(storySubject.subjectId, oldTopics)));
  await q.update(storySubject).set({ primary: false }).where(eq(storySubject.storyId, storyId));
  await q
    .insert(storySubject)
    .values({ storyId, subjectId, primary: true })
    .onConflictDoUpdate({ target: [storySubject.storyId, storySubject.subjectId], set: { primary: true } });
}

// The Write form edits the first source. Any further sources from the Desk are kept.
export async function setFirstSource(q: Db | Tx, storyId: number, url: string | null) {
  const [first] = await q
    .select({ id: storySource.id, url: storySource.url })
    .from(storySource)
    .where(eq(storySource.storyId, storyId))
    .orderBy(asc(storySource.position), asc(storySource.id))
    .limit(1);
  if (!url) {
    if (first) await q.delete(storySource).where(eq(storySource.id, first.id));
    return;
  }
  if (first) {
    if (first.url !== url) await q.update(storySource).set({ url, label: sourceLabel(url) }).where(eq(storySource.id, first.id));
  } else {
    await q.insert(storySource).values({ storyId, url, label: sourceLabel(url), position: 0 });
  }
}

export async function hasSource(storyId: number): Promise<boolean> {
  const rows = await db.select({ id: storySource.id }).from(storySource).where(eq(storySource.storyId, storyId)).limit(1);
  return rows.length > 0;
}

// What stops an article going live. The same rules on the list and on the form.
export function publishProblem(a: { title: string; summary: string; body: string; imageUrl: string | null; imageAlt: string | null }, sourced: boolean): string | null {
  if (!a.title.trim()) return MESSAGES.headline;
  if (a.imageUrl && !a.imageAlt?.trim()) return MESSAGES.alt;
  if (!sourced) return MESSAGES.source;
  if (!a.summary.trim()) return MESSAGES.summary;
  if (!a.body.trim()) return MESSAGES.body;
  return null;
}

export async function storyTitle(id: number): Promise<{ id: number; title: string; status: StoryStatus; publishedAt: Date | null; updatedAt: Date; deletedAt: Date | null; imageUrl: string | null } | null> {
  const [row] = await db
    .select({ id: story.id, title: story.title, status: story.status, publishedAt: story.publishedAt, updatedAt: story.updatedAt, deletedAt: story.deletedAt, imageUrl: story.imageUrl })
    .from(story)
    .where(eq(story.id, id))
    .limit(1);
  return row ?? null;
}

export function isTopicName(v: string): v is TopicName {
  return TOPICS.some((t) => t.name === v);
}

// ---------------------------------------------------------------------------
// The Bin: kept for 30 days, then deleted for good.
// ---------------------------------------------------------------------------

export async function binList(now: Date) {
  const rows = await db
    .select({
      id: story.id,
      title: story.title,
      imageUrl: story.imageUrl,
      isSample: story.isSample,
      deletedAt: story.deletedAt,
      deletedById: story.deletedBy,
      deletedBy: user.name,
      topic: subject.name,
    })
    .from(story)
    .leftJoin(user, eq(user.id, story.deletedBy))
    .leftJoin(storySubject, and(eq(storySubject.storyId, story.id), eq(storySubject.primary, true)))
    .leftJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(isNotNull(story.deletedAt))
    .orderBy(desc(story.deletedAt));
  return rows.map((r) => {
    const gone = r.deletedAt ? now.getTime() - r.deletedAt.getTime() : 0;
    return { ...r, daysLeft: Math.max(0, BIN_DAYS - Math.floor(gone / DAY_MS)) };
  });
}

// Deletes for good what has been in the Bin for 30 days. Runs when the Bin opens.
export async function purgeBin(now: Date) {
  const cutoff = new Date(now.getTime() - BIN_DAYS * DAY_MS);
  const old = await db
    .select({ id: story.id, title: story.title, imageUrl: story.imageUrl })
    .from(story)
    .where(and(isNotNull(story.deletedAt), lt(story.deletedAt, cutoff)));
  for (const s of old) {
    await db.delete(story).where(and(eq(story.id, s.id), isNotNull(story.deletedAt)));
    await logActivity({ userId: null, what: `deleted "${s.title}" for good after ${BIN_DAYS} days in the Bin.` });
    await deleteMediaIfUnused(s.imageUrl);
  }
  await sweepUnusedMedia();
  return old.length;
}
