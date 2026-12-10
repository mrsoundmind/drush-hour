import "server-only";
import { io } from "next/cache";
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { EditionSlot, FollowKind } from "@/db/schema";
import { addDays, lockMoment, utcDate } from "@/lib/dates";

const { story, storySubject, subject, follow, edition, editionItem, storySource, correction, archiveQuestion } = schema;

export type StoryCardData = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  kind: string;
  author: string;
  status: string;
  readMinutes: number;
  publishedAt: Date | null;
  isSample: boolean;
  kicker: { slug: string; name: string } | null;
  subjectIds: number[];
  // The article image (1200 x 628) and its alt text, when there is one.
  imageUrl: string | null;
  imageAlt: string | null;
  // "AI-drafted", or "AI-drafted, checked by an editor" once checked.
  byClaude: boolean;
  checked: boolean;
  // Published replies, and how many people named in the article replied.
  replyCount: number;
  peopleReplyCount: number;
};

async function cardsFor(ids: number[]): Promise<Map<number, StoryCardData>> {
  const out = new Map<number, StoryCardData>();
  if (ids.length === 0) return out;
  // Articles in the Bin are hidden everywhere.
  const rows = await db.select().from(story).where(and(inArray(story.id, ids), isNull(story.deletedAt)));
  const subs = await db
    .select({ storyId: storySubject.storyId, subjectId: subject.id, slug: subject.slug, name: subject.name, primary: storySubject.primary })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(inArray(storySubject.storyId, ids));
  const replyCounts = await db
    .select({
      storyId: schema.reply.storyId,
      n: sql<number>`count(*)::int`,
      // Outer columns written out as "reply"."…": in a one-table select Drizzle prints ${schema.reply.storyId} as a bare
      // "story_id", which the subquery would read as its own column, so every replier would count.
      people: sql<number>`count(distinct "reply"."user_id") filter (where exists (
        select 1 from ${storySubject} ss join ${subject} s on s.id = ss.subject_id
        where ss.story_id = "reply"."story_id" and s.user_id = "reply"."user_id"))::int`,
    })
    .from(schema.reply)
    .where(and(inArray(schema.reply.storyId, ids), eq(schema.reply.status, "published")))
    .groupBy(schema.reply.storyId);
  for (const r of rows) {
    const mine = subs.filter((s) => s.storyId === r.id);
    const k = mine.find((s) => s.primary) ?? mine[0];
    const rc = replyCounts.find((c) => c.storyId === r.id);
    out.set(r.id, {
      id: r.id,
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      kind: r.kind,
      author: r.author,
      status: r.status,
      readMinutes: r.readMinutes,
      publishedAt: r.publishedAt,
      isSample: r.isSample,
      kicker: k ? { slug: k.slug, name: k.name } : null,
      subjectIds: mine.map((s) => s.subjectId),
      imageUrl: r.imageUrl,
      imageAlt: r.imageAlt,
      byClaude: r.byClaude,
      checked: r.checkedAt !== null,
      replyCount: rc?.n ?? 0,
      peopleReplyCount: rc?.people ?? 0,
    });
  }
  return out;
}

export async function followedSubjectIds(userId: string): Promise<number[]> {
  const rows = await db.select({ id: follow.subjectId }).from(follow).where(eq(follow.userId, userId));
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------------------------
// Today (MD-02): finite, ordered by editors and by follows, ends with "You're caught up".
// ---------------------------------------------------------------------------

export type TodayEdition = {
  date: string;
  isToday: boolean;
  title: string;
  intro: string;
  lead: StoryCardData | null;
  // movedUp: the member's follows put this pick above where the editors placed it.
  picks: (StoryCardData & { followed: boolean; movedUp: boolean })[];
  fromFollows: StoryCardData[];
  thisDay: StoryCardData | null;
  followCount: number;
};

const FROM_FOLLOWS_LIMIT = 5;

export async function getTodayEdition(viewerId: string | null): Promise<TodayEdition | null> {
  await io();
  const today = utcDate();
  const [ed] = await db
    .select()
    .from(edition)
    .where(and(eq(edition.status, "published"), sql`${edition.date} <= ${today}`))
    .orderBy(desc(edition.date))
    .limit(1);
  if (!ed) return null;

  const items = await db.select().from(editionItem).where(eq(editionItem.editionId, ed.id)).orderBy(asc(editionItem.position));
  const cards = await cardsFor(items.map((i) => i.storyId));
  const bySlot = (slot: EditionSlot) => items.filter((i) => i.slot === slot).map((i) => cards.get(i.storyId)!).filter(Boolean);

  const followed = viewerId ? new Set(await followedSubjectIds(viewerId)) : new Set<number>();
  const overlap = (c: StoryCardData) => c.subjectIds.filter((id) => followed.has(id)).length;

  // Editors choose the stories; a member's follows decide which of the picks come first.
  const picks = bySlot("pick")
    .map((c, i) => ({ c, i, score: overlap(c) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ c, i, score }, shown) => ({ ...c, followed: score > 0, movedUp: score > 0 && shown < i }));

  // Stories since the previous edition locked that match the member's follows and that editors did not pick.
  let fromFollows: StoryCardData[] = [];
  if (followed.size > 0) {
    const inEdition = items.map((i) => i.storyId);
    const since = lockMoment(addDays(ed.date, -1));
    const rows = await db
      .selectDistinct({ id: story.id, publishedAt: story.publishedAt })
      .from(story)
      .innerJoin(storySubject, eq(storySubject.storyId, story.id))
      .where(
        and(
          eq(story.status, "published"),
          isNull(story.deletedAt),
          gte(story.publishedAt, since),
          lte(story.publishedAt, new Date()),
          inArray(storySubject.subjectId, [...followed]),
          inEdition.length ? sql`${story.id} NOT IN ${inEdition}` : undefined,
        ),
      );
    const extra = await cardsFor(rows.map((r) => r.id));
    fromFollows = [...extra.values()]
      .sort((a, b) => overlap(b) - overlap(a) || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
      .slice(0, FROM_FOLLOWS_LIMIT);
  }

  return {
    date: ed.date,
    isToday: ed.date === today,
    title: ed.title,
    intro: ed.intro,
    lead: bySlot("lead")[0] ?? null,
    picks,
    fromFollows,
    thisDay: bySlot("this_day")[0] ?? null,
    followCount: followed.size,
  };
}

// ---------------------------------------------------------------------------
// Story page
// ---------------------------------------------------------------------------

export async function getStory(slug: string, opts: { includeUnpublished: boolean }) {
  await io();
  const [row] = await db.select().from(story).where(eq(story.slug, slug)).limit(1);
  if (!row || row.deletedAt) return null;
  // A story in tomorrow's published edition carries a future date and stays hidden until then.
  const live = row.status === "published" && row.publishedAt !== null && row.publishedAt <= new Date();
  if (!live && !opts.includeUnpublished) return null;
  const subjects = await db
    .select({ id: subject.id, slug: subject.slug, name: subject.name, kind: subject.kind, primary: storySubject.primary, role: storySubject.role, userId: subject.userId })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(eq(storySubject.storyId, row.id))
    .orderBy(desc(storySubject.primary), asc(subject.name));
  const sources = await db.select().from(storySource).where(eq(storySource.storyId, row.id)).orderBy(asc(storySource.position));
  // Only accepted corrections are part of the article. Proposed and declined ones wait on the Desk.
  const corrections = await db
    .select()
    .from(correction)
    .where(and(eq(correction.storyId, row.id), eq(correction.status, "accepted")))
    .orderBy(asc(correction.createdAt));
  return { ...row, subjects, sources, corrections };
}

// ---------------------------------------------------------------------------
// Follows (MD-01)
// ---------------------------------------------------------------------------

export const KIND_ORDER: { kind: FollowKind; title: string; note: string }[] = [
  { kind: "topic", title: "Topics", note: "Articles in these topics come first in your 07:00 edition." },
  { kind: "version", title: "Your Drupal", note: "Releases and end-of-life news for the versions you run." },
  { kind: "module", title: "Projects you use", note: "Release news for these joins your edition." },
  { kind: "person", title: "People", note: "Articles that name them come to you. Following someone never changes their Standing." },
  { kind: "company", title: "Companies", note: "Articles that name them come to you. Companies have no Standing and no ranking." },
  { kind: "event", title: "Events", note: "Articles about them come to you." },
];

export async function getFollowBoard(userId: string) {
  const all = await db.select().from(subject).orderBy(asc(subject.id));
  const mine = new Set(await followedSubjectIds(userId));
  return KIND_ORDER.map((k) => ({
    ...k,
    subjects: all.filter((s) => s.kind === k.kind).map((s) => ({ ...s, followed: mine.has(s.id) })),
  }));
}

// ---------------------------------------------------------------------------
// Search (AA-04: only the person searching sees their searches)
// ---------------------------------------------------------------------------

export async function getQuestion(id: number, userId: string) {
  const [row] = await db
    .select()
    .from(archiveQuestion)
    .where(and(eq(archiveQuestion.id, id), eq(archiveQuestion.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function getMyQuestions(userId: string) {
  return db
    .select({ id: archiveQuestion.id, question: archiveQuestion.question, covered: archiveQuestion.covered, answer: archiveQuestion.answer, createdAt: archiveQuestion.createdAt })
    .from(archiveQuestion)
    .where(eq(archiveQuestion.userId, userId))
    .orderBy(desc(archiveQuestion.createdAt))
    .limit(10);
}

// AA-05: editors see searches with no answer yet, without the name of the person who searched.
export async function getUnansweredQuestions() {
  return db
    .select({ id: archiveQuestion.id, question: archiveQuestion.question, createdAt: archiveQuestion.createdAt })
    .from(archiveQuestion)
    .where(eq(archiveQuestion.covered, false))
    .orderBy(desc(archiveQuestion.createdAt))
    .limit(20);
}

// ---------------------------------------------------------------------------
// Desk (screen 13): building tomorrow's edition
// ---------------------------------------------------------------------------

export async function getOrCreateEdition(date: string) {
  const [existing] = await db.select().from(edition).where(eq(edition.date, date)).limit(1);
  if (existing) return existing;
  const [created] = await db.insert(edition).values({ date }).onConflictDoNothing().returning();
  if (created) return created;
  const [row] = await db.select().from(edition).where(eq(edition.date, date)).limit(1);
  return row;
}

export async function getDesk() {
  await io();
  const today = utcDate();
  const tomorrow = addDays(today, 1);
  const ed = await getOrCreateEdition(tomorrow);
  const items = await db.select().from(editionItem).where(eq(editionItem.editionId, ed.id)).orderBy(asc(editionItem.position));

  // Candidates: stories ready to run, and stories published in the last three days.
  const recentSince = new Date(Date.now() - 3 * 24 * 3600 * 1000);
  const candidateRows = await db
    .select({ id: story.id })
    .from(story)
    .where(and(isNull(story.deletedAt), or(eq(story.status, "ready"), and(eq(story.status, "published"), gte(story.publishedAt, recentSince)))))
    .orderBy(asc(story.status), desc(story.publishedAt));

  // "This day in Drupal": published stories from the same day and month in an earlier year, else older stories.
  const md = tomorrow.slice(5);
  const thisDayRows = await db
    .select({ id: story.id, sameDay: sql<boolean>`to_char(${story.publishedAt} AT TIME ZONE 'UTC', 'MM-DD') = ${md}` })
    .from(story)
    .where(and(eq(story.status, "published"), isNull(story.deletedAt), lt(story.publishedAt, new Date(`${today}T00:00:00Z`)), sql`${story.publishedAt} < now() - interval '1 year'`))
    .orderBy(desc(sql`to_char(${story.publishedAt} AT TIME ZONE 'UTC', 'MM-DD') = ${md}`), desc(story.publishedAt));

  const drafts = await db
    .select({ id: story.id, slug: story.slug, title: story.title, status: story.status, author: story.author, updatedAt: story.updatedAt })
    .from(story)
    .where(and(ne(story.status, "published"), isNull(story.deletedAt)))
    .orderBy(desc(story.updatedAt));

  const cards = await cardsFor([...new Set([...candidateRows.map((r) => r.id), ...thisDayRows.map((r) => r.id), ...items.map((i) => i.storyId)])]);
  const [todayEd] = await db.select().from(edition).where(eq(edition.date, today)).limit(1);

  return {
    edition: ed,
    items,
    candidates: candidateRows.map((r) => cards.get(r.id)!).filter(Boolean),
    thisDay: thisDayRows.map((r) => ({ ...cards.get(r.id)!, sameDay: r.sameDay })).filter((c) => c.id),
    drafts,
    todayEdition: todayEd ?? null,
    subjects: await db.select({ slug: subject.slug, name: subject.name, kind: subject.kind }).from(subject).orderBy(asc(subject.kind), asc(subject.name)),
  };
}
