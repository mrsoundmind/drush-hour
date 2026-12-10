// Standing: what other people got from a member's work, per topic, with a receipt for every point.
// No overall score and no ranking. Every receipt carries a "why" sentence, written when it is made.
//   Fixed: an answer marked as the solution 20, On the record 15, an accepted correction 20, a newcomer 5.
//   Tags: weighted by the rater's own Standing once a topic has enough active raters; a colleague's tag counts a quarter.
import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReceiptKind, ReplyTag } from "@/db/schema";
import { FORMER_MEMBER_ID } from "@/lib/account";
import { formatShortDate, utcDate } from "@/lib/dates";
import { notify } from "@/lib/notify";
import { ensureProfile, firstName, personCards, signCard, type CardPayload } from "@/lib/profiles";

const { standingReceipt, reply, replyTag, subject, storySubject, story, eventSession, user, ask, askAnswer, correction, thankYouNote } =
  schema;

export const POINTS = { solution: 20, on_the_record: 15, correction: 20, newcomer: 5 } as const;

// Decision 10. Shown with the note, until the thresholds are confirmed.
export const LEVELS = [
  { name: "Expert", min: 300 },
  { name: "Trusted", min: 100 },
  { name: "Contributor", min: 20 },
  { name: "Newcomer", min: 0 },
] as const;
export type LevelName = (typeof LEVELS)[number]["name"];
export const LEVELS_NOTE = "[thresholds to confirm]";

export function levelFor(points: number): LevelName {
  return (LEVELS.find((l) => points >= l.min) ?? LEVELS[LEVELS.length - 1]).name;
}

// Tags are weighted once this many members hold Standing in the topic. [Number to confirm.]
export const ACTIVE_RATERS_MIN = 5;
// A rater's tag is worth more the more Standing they hold in the topic.
const LEVEL_WEIGHT: Record<LevelName, number> = { Newcomer: 0.5, Contributor: 1, Trusted: 1.5, Expert: 2 };
const COLLEAGUE_WEIGHT = 0.25;

export const TAG_LABELS: Record<ReplyTag, string> = {
  helped: "Helped me",
  backed: "Backed up",
  new: "New to me",
  changed: "Changed my view",
};

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
function inWords(n: number, capital = false) {
  const w = n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : String(n);
  return capital ? w[0].toUpperCase() + w.slice(1) : w;
}
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// "This week" is the last seven days, today included, in UTC: the same window for the profile and Rising.
export function weekStart(now = new Date()) {
  const d = new Date(`${utcDate(now)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return d;
}

type Topic = { id: number; name: string; slug: string };

// The topic a reply earns in: its article's main topic (the kicker when that is a topic), or its session's topic.
async function threadTopic(r: { storyId: number | null; sessionId: number | null }): Promise<Topic | null> {
  if (r.storyId) {
    const [t] = await db
      .select({ id: subject.id, name: subject.name, slug: subject.slug })
      .from(storySubject)
      .innerJoin(subject, eq(subject.id, storySubject.subjectId))
      .where(and(eq(storySubject.storyId, r.storyId), eq(subject.kind, "topic")))
      .orderBy(desc(storySubject.primary), asc(subject.id))
      .limit(1);
    if (t) return t;
  }
  if (r.sessionId) {
    const [t] = await db
      .select({ id: subject.id, name: subject.name, slug: subject.slug })
      .from(eventSession)
      .innerJoin(subject, eq(subject.id, eventSession.topicId))
      .where(eq(eventSession.id, r.sessionId))
      .limit(1);
    if (t) return t;
  }
  const [fallback] = await db
    .select({ id: subject.id, name: subject.name, slug: subject.slug })
    .from(subject)
    .where(and(eq(subject.slug, "community"), eq(subject.kind, "topic")))
    .limit(1);
  return fallback ?? null;
}

async function storyTitle(storyId: number | null) {
  if (!storyId) return null;
  const [s] = await db.select({ title: story.title, slug: story.slug }).from(story).where(eq(story.id, storyId)).limit(1);
  return s ?? null;
}

// Serialises receipt-making for one key, so two requests at once cannot both award the same thing.
async function lock(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], key: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}

async function receiptLink(userId: string, receiptId: number) {
  const profile = await ensureProfile(userId);
  return `/people/${profile.slug}#receipt-${receiptId}`;
}

// ---------------------------------------------------------------------------
// Fixed points
// ---------------------------------------------------------------------------

// An answer marked as the solution (App-Asks). Called by Mark as solution, once per question.
export async function awardSolution(askId: number) {
  const [row] = await db
    .select({
      askId: ask.id,
      title: ask.title,
      askerId: ask.userId,
      topicId: ask.topicId,
      topicName: subject.name,
      answerId: ask.solutionAnswerId,
      answererId: askAnswer.userId,
    })
    .from(ask)
    .innerJoin(subject, eq(subject.id, ask.topicId))
    .innerJoin(askAnswer, eq(askAnswer.id, ask.solutionAnswerId))
    .where(eq(ask.id, askId))
    .limit(1);
  // Answering your own question earns nothing.
  if (!row || row.answererId === row.askerId) return null;
  const asker = (await personCards([row.askerId])).get(row.askerId);
  const made = await db.transaction(async (tx) => {
    await lock(tx, `standing:solution:${askId}`);
    const [done] = await tx
      .select({ id: standingReceipt.id })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.kind, "solution"), eq(standingReceipt.askId, askId)))
      .limit(1);
    if (done) return null;
    const [r] = await tx
      .insert(standingReceipt)
      .values({
        userId: row.answererId,
        topicId: row.topicId,
        kind: "solution",
        points: POINTS.solution,
        askId,
        why: `${asker?.name ?? "The asker"} asked the question and marked your answer as the one that solved it. Each solution earns a fixed 20 points in its topic.`,
      })
      .returning();
    return r;
  });
  if (!made) return null;
  await notify({
    userId: row.answererId,
    kind: "standing",
    key: `receipt:${made.id}`,
    title: `+${POINTS.solution} in ${row.topicName}: your answer was marked as the solution`,
    body: `On ${row.title}`,
    href: await receiptLink(row.answererId, made.id),
    data: { on: { title: row.title, href: `/asks/${askId}` } },
  });
  return made;
}

// An editor marked a reply On the record (App-Thread, App-Desk). The thread's action sets reply.onRecordBy and
// reply.onRecordAt first, then calls this. Safe to call twice.
export async function awardOnTheRecord(replyId: number) {
  const [r] = await db
    .select({ id: reply.id, userId: reply.userId, storyId: reply.storyId, sessionId: reply.sessionId, onRecordAt: reply.onRecordAt, status: reply.status })
    .from(reply)
    .where(eq(reply.id, replyId))
    .limit(1);
  if (!r || !r.onRecordAt || r.status !== "published") return null;
  const topic = await threadTopic(r);
  if (!topic) return null;
  const made = await db.transaction(async (tx) => {
    await lock(tx, `standing:otr:${replyId}`);
    const [done] = await tx
      .select({ id: standingReceipt.id })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.kind, "on_the_record"), eq(standingReceipt.replyId, replyId)))
      .limit(1);
    if (done) return null;
    const [row] = await tx
      .insert(standingReceipt)
      .values({
        userId: r.userId,
        topicId: topic.id,
        kind: "on_the_record",
        points: POINTS.on_the_record,
        replyId,
        storyId: r.storyId,
        why: "An On the record pick is worth a fixed 15 points, whoever you are.",
      })
      .returning();
    return row;
  });
  if (!made) return null;
  const s = await storyTitle(r.storyId);
  await notify({
    userId: r.userId,
    kind: "standing",
    key: `receipt:${made.id}`,
    title: `+${POINTS.on_the_record}: an editor marked your reply On the record`,
    body: s ? `On ${s.title}.` : "",
    href: await receiptLink(r.userId, made.id),
    data: s ? { on: { title: s.title, href: `/articles/${s.slug}` } } : null,
  });
  return made;
}

// An editor accepted a member's correction (App-Desk). The Desk sets correction.status = "accepted" first.
export async function awardCorrection(correctionId: number) {
  const [c] = await db
    .select({ id: correction.id, storyId: correction.storyId, status: correction.status, userId: correction.proposedByUserId })
    .from(correction)
    .where(eq(correction.id, correctionId))
    .limit(1);
  if (!c || c.status !== "accepted" || !c.userId) return null;
  const topic = await threadTopic({ storyId: c.storyId, sessionId: null });
  if (!topic) return null;
  const userId = c.userId;
  const made = await db.transaction(async (tx) => {
    await lock(tx, `standing:correction:${correctionId}`);
    const [done] = await tx
      .select({ id: standingReceipt.id })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.kind, "correction"), eq(standingReceipt.correctionId, correctionId)))
      .limit(1);
    if (done) return null;
    const [row] = await tx
      .insert(standingReceipt)
      .values({
        userId,
        topicId: topic.id,
        kind: "correction",
        points: POINTS.correction,
        correctionId,
        storyId: c.storyId,
        why: "An accepted correction is worth a fixed 20 points. It is logged on the article for everyone to see.",
      })
      .returning();
    return row;
  });
  if (!made) return null;
  const s = await storyTitle(c.storyId);
  await notify({
    userId,
    kind: "standing",
    key: `receipt:${made.id}`,
    title: `+${POINTS.correction} in ${topic.name}: your correction was accepted`,
    body: s ? `On ${s.title}.` : "",
    href: await receiptLink(userId, made.id),
    data: s ? { on: { title: s.title, href: `/articles/${s.slug}` } } : null,
  });
  return made;
}

// A newcomer who joined through a member's Standing card took part: their first reply passed review.
// Call when a newcomer's reply is published (the Desk, or the thread for members who are not held). Once per person.
export async function awardNewcomerReferral(newcomerId: string, replyId?: number) {
  const [n] = await db.select({ name: user.name, referredBy: user.referredBy }).from(user).where(eq(user.id, newcomerId)).limit(1);
  if (!n?.referredBy || n.referredBy === newcomerId) return null;
  const referrerId = n.referredBy;
  const [first] = replyId
    ? await db.select({ id: reply.id, storyId: reply.storyId, sessionId: reply.sessionId, createdAt: reply.createdAt }).from(reply).where(eq(reply.id, replyId)).limit(1)
    : await db
        .select({ id: reply.id, storyId: reply.storyId, sessionId: reply.sessionId, createdAt: reply.createdAt })
        .from(reply)
        .where(and(eq(reply.userId, newcomerId), eq(reply.status, "published")))
        .orderBy(asc(reply.createdAt))
        .limit(1);
  if (!first) return null;
  const topic = await threadTopic(first);
  if (!topic) return null;
  const newcomer = (await personCards([newcomerId])).get(newcomerId);
  const name = newcomer?.name ?? n.name;
  const made = await db.transaction(async (tx) => {
    await lock(tx, `standing:newcomer:${newcomerId}`);
    const [done] = await tx
      .select({ id: standingReceipt.id })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.kind, "newcomer"), eq(standingReceipt.newcomerId, newcomerId)))
      .limit(1);
    if (done) return null;
    const [row] = await tx
      .insert(standingReceipt)
      .values({
        userId: referrerId,
        topicId: topic.id,
        kind: "newcomer",
        points: POINTS.newcomer,
        newcomerId,
        replyId: first.id,
        storyId: first.storyId,
        why: "A newcomer who joins through your card and takes part earns you 5 points, once per person.",
      })
      .returning();
    return row;
  });
  if (!made) return null;
  await notify({
    userId: referrerId,
    kind: "standing",
    key: `receipt:${made.id}`,
    title: `+${POINTS.newcomer} in ${topic.name}: ${name} joined through your Standing card and took part`,
    body: `${firstName(name)}'s first reply passed review.`,
    href: await receiptLink(referrerId, made.id),
  });
  return made;
}

// ---------------------------------------------------------------------------
// Tags: new reply_tag rows become "tags" receipts, one per reply each time new tags arrive, in the reply's topic.
// Idempotent: a reply's tags of each kind are compared with the counts already on its receipts, so running this
// twice, or alongside another request, never counts a tag twice. Called lazily when Notifications or a profile loads.
// ---------------------------------------------------------------------------

type NewTagReceipt = { id: number; userId: string; topic: string; points: number; members: number; detail: Partial<Record<ReplyTag, number>>; storyId: number | null };

export async function recordTagReceipts(opts: { userId?: string } = {}): Promise<number> {
  const made = await db.transaction(async (tx): Promise<NewTagReceipt[]> => {
    await lock(tx, "standing:tags");
    const tags = await tx
      .select({
        replyId: replyTag.replyId,
        raterId: replyTag.userId,
        tag: replyTag.tag,
        createdAt: replyTag.createdAt,
        authorId: reply.userId,
        storyId: reply.storyId,
        sessionId: reply.sessionId,
      })
      .from(replyTag)
      .innerJoin(reply, eq(reply.id, replyTag.replyId))
      .where(
        and(
          eq(reply.status, "published"),
          // Your own tags on your own reply count for nothing.
          ne(replyTag.userId, reply.userId),
          // A deleted member's replies move to the former-member placeholder, which earns no Standing.
          ne(reply.userId, FORMER_MEMBER_ID),
          opts.userId ? eq(reply.userId, opts.userId) : undefined,
        ),
      )
      .orderBy(desc(replyTag.createdAt));
    if (tags.length === 0) return [];

    const replyIds = [...new Set(tags.map((t) => t.replyId))];
    const prior = await tx
      .select({ replyId: standingReceipt.replyId, detail: standingReceipt.detail })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.kind, "tags"), inArray(standingReceipt.replyId, replyIds)));

    const out: NewTagReceipt[] = [];
    const topicCache = new Map<string, Topic | null>();
    for (const replyId of replyIds) {
      const mine = tags.filter((t) => t.replyId === replyId);
      const done: Partial<Record<ReplyTag, number>> = {};
      for (const p of prior.filter((p) => p.replyId === replyId)) {
        for (const [k, v] of Object.entries(p.detail ?? {})) done[k as ReplyTag] = (done[k as ReplyTag] ?? 0) + (v ?? 0);
      }
      // The newest tags of each kind beyond what earlier receipts counted.
      const fresh = (["helped", "backed", "new", "changed"] as ReplyTag[]).flatMap((k) => {
        const ofKind = mine.filter((t) => t.tag === k);
        return ofKind.slice(0, Math.max(0, ofKind.length - (done[k] ?? 0)));
      });
      if (fresh.length === 0) continue;

      const { authorId, storyId, sessionId } = mine[0];
      const cacheKey = `${storyId ?? ""}:${sessionId ?? ""}`;
      if (!topicCache.has(cacheKey)) topicCache.set(cacheKey, await threadTopic({ storyId, sessionId }));
      const topic = topicCache.get(cacheKey);
      if (!topic) continue;

      // Standing of every member in this topic, for the raters' weights and the "enough active raters" test.
      const sums = await tx
        .select({ userId: standingReceipt.userId, points: sql<number>`sum(${standingReceipt.points})::int` })
        .from(standingReceipt)
        .where(eq(standingReceipt.topicId, topic.id))
        .groupBy(standingReceipt.userId);
      const standingOf = new Map(sums.map((s) => [s.userId, s.points]));
      const activeRaters = sums.filter((s) => s.points > 0).length;
      const weighted = activeRaters >= ACTIVE_RATERS_MIN;

      const people = await tx
        .select({ id: user.id, companyId: user.companyId, verified: user.workEmailVerifiedAt })
        .from(user)
        .where(inArray(user.id, [authorId, ...new Set(fresh.map((t) => t.raterId))]));
      const author = people.find((p) => p.id === authorId);
      const colleague = (raterId: string) => {
        const r = people.find((p) => p.id === raterId);
        return Boolean(author?.companyId && author.verified && r?.companyId === author.companyId && r.verified);
      };

      let total = 0;
      let fromColleagues = 0;
      for (const t of fresh) {
        const w = weighted ? LEVEL_WEIGHT[levelFor(standingOf.get(t.raterId) ?? 0)] : 1;
        const c = colleague(t.raterId);
        if (c) fromColleagues++;
        total += w * (c ? COLLEAGUE_WEIGHT : 1);
      }
      const points = Math.round(total);
      // Too little to round up to a point yet: these tags wait and count with the next ones.
      if (points < 1) continue;

      const detail: Partial<Record<ReplyTag, number>> = {};
      for (const t of fresh) detail[t.tag] = (detail[t.tag] ?? 0) + 1;
      const n = fresh.length;
      const sentence = weighted
        ? `${topic.name} has enough active raters, so each tag is weighted by the rater's own Standing in the topic. ${inWords(n, true)} ${plural(n, "tag", "tags")} came to ${points} ${plural(points, "point", "points")}.`
        : `${topic.name} does not have enough active raters yet, so each tag counts one point. ${inWords(n, true)} ${plural(n, "tag", "tags")} came to ${points} ${plural(points, "point", "points")}.`;
      const colleagueLine =
        fromColleagues === 0
          ? " None came from a colleague; a colleague's tag would count a quarter."
          : ` ${inWords(fromColleagues, true)} came from ${plural(fromColleagues, "a colleague", "colleagues")}, so ${plural(fromColleagues, "it", "they")} counted a quarter.`;

      const [row] = await tx
        .insert(standingReceipt)
        .values({ userId: authorId, topicId: topic.id, kind: "tags", points, replyId, storyId, detail, why: sentence + colleagueLine })
        .returning({ id: standingReceipt.id });
      out.push({ id: row.id, userId: authorId, topic: topic.name, points, members: new Set(fresh.map((t) => t.raterId)).size, detail, storyId });
    }
    return out;
  });

  for (const r of made) {
    const s = await storyTitle(r.storyId);
    await notify({
      userId: r.userId,
      kind: "standing",
      key: `receipt:${r.id}`,
      title: `+${r.points} in ${r.topic}: ${r.members} ${plural(r.members, "member", "members")} tagged your reply`,
      body: s ? `On ${s.title}` : "",
      href: await receiptLink(r.userId, r.id),
      data: { tags: r.detail, ...(s ? { on: { title: s.title, href: `/articles/${s.slug}` } } : {}) },
    });
  }
  return made.length;
}

// ---------------------------------------------------------------------------
// Reading Standing
// ---------------------------------------------------------------------------

export type TopicStanding = {
  topicId: number;
  name: string;
  slug: string;
  points: number;
  level: LevelName;
  weekPoints: number;
  weekReceipts: number;
  monthReceipts: number;
  lastEarned: Date;
};

export async function standingByTopic(userId: string, opts: { since?: Date } = {}): Promise<TopicStanding[]> {
  const now = new Date();
  // Raw SQL gets ISO strings: the driver passes Date values through untouched.
  const week = weekStart(now).toISOString();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const rows = await db
    .select({
      topicId: standingReceipt.topicId,
      name: subject.name,
      slug: subject.slug,
      points: sql<number>`sum(${standingReceipt.points})::int`,
      weekPoints: sql<number>`coalesce(sum(${standingReceipt.points}) filter (where ${standingReceipt.createdAt} >= ${week}::timestamptz), 0)::int`,
      weekReceipts: sql<number>`count(*) filter (where ${standingReceipt.createdAt} >= ${week}::timestamptz)::int`,
      monthReceipts: sql<number>`count(*) filter (where ${standingReceipt.createdAt} >= ${month}::timestamptz)::int`,
      lastEarned: sql<Date>`max(${standingReceipt.createdAt})`,
    })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(and(eq(standingReceipt.userId, userId), opts.since ? gte(standingReceipt.createdAt, opts.since) : undefined))
    .groupBy(standingReceipt.topicId, subject.name, subject.slug)
    .orderBy(desc(sql`sum(${standingReceipt.points})`));
  return rows
    .filter((r) => r.points > 0)
    .map((r) => ({ ...r, lastEarned: new Date(r.lastEarned), level: levelFor(r.points) }));
}

// The name card's sub line: top topic and level, or "New member".
export async function standingLine(userId: string) {
  const [top] = await standingByTopic(userId);
  return top ? `${top.name} · ${top.level}` : "New member";
}

export type Receipt = {
  id: number;
  kind: ReceiptKind;
  points: number;
  topic: string;
  why: string;
  createdAt: Date;
  detail: Partial<Record<ReplyTag, number>> | null;
  link: { title: string; href: string } | null;
  newcomerName: string | null;
};

function receiptQuery() {
  return db
    .select({
      id: standingReceipt.id,
      userId: standingReceipt.userId,
      kind: standingReceipt.kind,
      points: standingReceipt.points,
      topic: subject.name,
      why: standingReceipt.why,
      createdAt: standingReceipt.createdAt,
      detail: standingReceipt.detail,
      storyTitle: story.title,
      storySlug: story.slug,
      storyDeleted: story.deletedAt,
      askId: standingReceipt.askId,
      askTitle: ask.title,
      newcomerId: standingReceipt.newcomerId,
      replyId: standingReceipt.replyId,
    })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .leftJoin(story, eq(story.id, standingReceipt.storyId))
    .leftJoin(ask, eq(ask.id, standingReceipt.askId));
}

type ReceiptQueryRow = Awaited<ReturnType<ReturnType<typeof receiptQuery>["where"]>>[number];

// Each receipt links to what earned it: the newcomer's profile, the question, or the reply on its article.
async function toReceipts(rows: ReceiptQueryRow[]): Promise<(Receipt & { userId: string })[]> {
  const newcomers = await personCards(rows.map((r) => r.newcomerId));
  return rows.map((r) => {
    const nc = r.newcomerId ? newcomers.get(r.newcomerId) : undefined;
    let link: Receipt["link"] = null;
    if (r.kind === "newcomer" && nc?.slug) {
      link = { title: `${firstName(nc.name)}'s first reply passed review on ${formatShortDate(r.createdAt).replace(/ \d{4}$/, "")}`, href: `/people/${nc.slug}` };
    } else if (r.askId && r.askTitle) {
      link = { title: r.askTitle, href: `/asks/${r.askId}` };
    } else if (r.storySlug && r.storyTitle && !r.storyDeleted) {
      link = { title: r.storyTitle, href: `/articles/${r.storySlug}${r.replyId ? `#reply-${r.replyId}` : ""}` };
    }
    return {
      id: r.id,
      userId: r.userId,
      kind: r.kind,
      points: r.points,
      topic: r.topic,
      why: r.why,
      createdAt: r.createdAt,
      detail: r.detail ?? null,
      link,
      newcomerName: nc?.name ?? null,
    };
  });
}

export async function receiptsFor(userId: string, opts: { since?: Date; limit?: number } = {}): Promise<Receipt[]> {
  const rows = await receiptQuery()
    .where(and(eq(standingReceipt.userId, userId), opts.since ? gte(standingReceipt.createdAt, opts.since) : undefined))
    .orderBy(desc(standingReceipt.createdAt), desc(standingReceipt.id))
    .limit(opts.limit ?? 500);
  return toReceipts(rows);
}

export async function receiptCount(userId: string, since?: Date) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(standingReceipt)
    .where(and(eq(standingReceipt.userId, userId), since ? gte(standingReceipt.createdAt, since) : undefined));
  return row?.n ?? 0;
}

export type Marks = { onRecord: number; corrections: number; solutions: number; notes: number };

export async function marksFor(userId: string, since?: Date): Promise<Marks> {
  const [[k], [n]] = await Promise.all([
    db
      .select({
        onRecord: sql<number>`count(*) filter (where ${standingReceipt.kind} = 'on_the_record')::int`,
        corrections: sql<number>`count(*) filter (where ${standingReceipt.kind} = 'correction')::int`,
        solutions: sql<number>`count(*) filter (where ${standingReceipt.kind} = 'solution')::int`,
      })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.userId, userId), since ? gte(standingReceipt.createdAt, since) : undefined)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(thankYouNote)
      .where(and(eq(thankYouNote.toUserId, userId), since ? gte(thankYouNote.createdAt, since) : undefined)),
  ]);
  return { onRecord: k?.onRecord ?? 0, corrections: k?.corrections ?? 0, solutions: k?.solutions ?? 0, notes: n?.n ?? 0 };
}

// Points per day for the last seven days, oldest first, for the profile's chart.
export async function dailyPoints(userId: string) {
  const now = new Date();
  const start = weekStart(now);
  const rows = await db
    .select({ day: sql<string>`to_char(${standingReceipt.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, points: sql<number>`sum(${standingReceipt.points})::int` })
    .from(standingReceipt)
    .where(and(eq(standingReceipt.userId, userId), gte(standingReceipt.createdAt, start)))
    .groupBy(sql`1`);
  const byDay = new Map(rows.map((r) => [r.day, r.points]));
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const key = utcDate(d);
    return { date: key, label: short.format(d), long: weekday.format(d), points: byDay.get(key) ?? 0 };
  });
}

export type Recap = {
  month: string; // "2026-11"
  label: string; // "November 2026"
  points: number;
  receipts: number;
  topics: { name: string; points: number; receipts: number }[];
  biggest: { points: number; kind: ReceiptKind; topic: string; createdAt: Date } | null;
};

// Monthly recaps for finished months, newest first. A recap arrives on the first of each month.
export async function monthlyRecaps(userId: string, count = 2): Promise<Recap[]> {
  const now = new Date();
  const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
  const rows = await db
    .select({ points: standingReceipt.points, kind: standingReceipt.kind, topic: subject.name, createdAt: standingReceipt.createdAt })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(and(eq(standingReceipt.userId, userId), gte(standingReceipt.createdAt, from), lt(standingReceipt.createdAt, thisMonth)));
  const label = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const out: Recap[] = [];
  for (let i = 1; i <= count; i++) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = start.toISOString().slice(0, 7);
    const mine = rows.filter((r) => r.createdAt.toISOString().slice(0, 7) === key);
    if (mine.length === 0) continue;
    const topics = new Map<string, { name: string; points: number; receipts: number }>();
    for (const r of mine) {
      const t = topics.get(r.topic) ?? { name: r.topic, points: 0, receipts: 0 };
      t.points += r.points;
      t.receipts += 1;
      topics.set(r.topic, t);
    }
    const biggest = [...mine].sort((a, b) => b.points - a.points)[0];
    out.push({
      month: key,
      label: label.format(start),
      points: mine.reduce((n, r) => n + r.points, 0),
      receipts: mine.length,
      topics: [...topics.values()].sort((a, b) => b.points - a.points),
      biggest: biggest ? { points: biggest.points, kind: biggest.kind, topic: biggest.topic, createdAt: biggest.createdAt } : null,
    });
  }
  return out;
}

// "Your November in Standing is ready": made once, the first time the member looks after the month ends.
export async function ensureLastMonthRecap(userId: string) {
  const [last] = await monthlyRecaps(userId, 1);
  if (!last) return;
  const top = last.topics[0];
  const profile = await ensureProfile(userId);
  await notify({
    userId,
    kind: "recap",
    key: `recap:${last.month}`,
    title: `Your ${last.label.split(" ")[0]} in Standing is ready`,
    body: `+${last.points} Standing from ${last.receipts} ${plural(last.receipts, "receipt", "receipts")}. Top topic: ${top?.name ?? ""}. It stays on your profile.`,
    href: `/people/${profile.slug}#month-${last.month}`,
  });
}

// ---------------------------------------------------------------------------
// Rising in {topic}: the five members who earned most in a topic this week (Today's rail).
// "New" marks someone earning in the topic for the first time this week.
// ---------------------------------------------------------------------------

export type RisingRow = { userId: string; name: string; slug: string | null; initials: string; byline: string; points: number; isNew: boolean; subjectId: number | null };

export async function risingInTopic(topicId: number, limit = 5): Promise<RisingRow[]> {
  const since = weekStart();
  const rows = await db
    .select({
      userId: standingReceipt.userId,
      points: sql<number>`sum(${standingReceipt.points})::int`,
      earlier: sql<number>`(select count(*) from ${standingReceipt} r2 where r2.user_id = ${sql.raw('"standing_receipt"."user_id"')} and r2.topic_id = ${topicId} and r2.created_at < ${since.toISOString()}::timestamptz)::int`,
    })
    .from(standingReceipt)
    .where(and(eq(standingReceipt.topicId, topicId), gte(standingReceipt.createdAt, since)))
    .groupBy(standingReceipt.userId)
    .having(sql`sum(${standingReceipt.points}) > 0`)
    .orderBy(desc(sql`sum(${standingReceipt.points})`), asc(standingReceipt.userId))
    .limit(limit);
  const cards = await personCards(rows.map((r) => r.userId));
  const subjects = rows.length
    ? await db
        .select({ id: subject.id, userId: subject.userId })
        .from(subject)
        .where(and(eq(subject.kind, "person"), inArray(subject.userId, rows.map((r) => r.userId))))
    : [];
  return rows.map((r) => {
    const c = cards.get(r.userId);
    return {
      userId: r.userId,
      name: c?.name ?? "Member",
      slug: c?.slug ?? null,
      initials: c?.initials ?? "?",
      byline: c?.byline ?? "",
      points: r.points,
      isNew: r.earlier === 0,
      subjectId: subjects.find((s) => s.userId === r.userId)?.id ?? null,
    };
  });
}

// Which topic Today's Rising shows a member: their own top topic, else the followed topic with most activity
// this week, else the busiest topic this week.
export async function risingTopicFor(viewerId: string | null): Promise<{ id: number; name: string; slug: string } | null> {
  if (viewerId) {
    const [top] = await standingByTopic(viewerId);
    if (top) return { id: top.topicId, name: top.name, slug: top.slug };
  }
  const since = weekStart();
  const busiest = await db
    .select({ id: subject.id, name: subject.name, slug: subject.slug, points: sql<number>`sum(${standingReceipt.points})::int` })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(gte(standingReceipt.createdAt, since))
    .groupBy(subject.id, subject.name, subject.slug)
    .orderBy(desc(sql`sum(${standingReceipt.points})`));
  if (viewerId && busiest.length) {
    const followed = await db.select({ id: schema.follow.subjectId }).from(schema.follow).where(eq(schema.follow.userId, viewerId));
    const hit = busiest.find((b) => followed.some((f) => f.id === b.id));
    if (hit) return { id: hit.id, name: hit.name, slug: hit.slug };
  }
  return busiest[0] ? { id: busiest[0].id, name: busiest[0].name, slug: busiest[0].slug } : null;
}

// /rising: every topic with Standing earned this week, busiest first, for the page's topic choice.
export async function risingTopicsThisWeek(): Promise<{ id: number; name: string; slug: string; points: number; members: number }[]> {
  return db
    .select({
      id: subject.id,
      name: subject.name,
      slug: subject.slug,
      points: sql<number>`sum(${standingReceipt.points})::int`,
      members: sql<number>`count(distinct ${standingReceipt.userId})::int`,
    })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(gte(standingReceipt.createdAt, weekStart()))
    .groupBy(subject.id, subject.name, subject.slug)
    .having(sql`sum(${standingReceipt.points}) > 0`)
    .orderBy(desc(sql`sum(${standingReceipt.points})`), asc(subject.name));
}

// This week's receipts in one topic for the given members, newest first: what each point on /rising was for.
export async function weekReceiptsInTopic(topicId: number, userIds: string[]): Promise<Map<string, Receipt[]>> {
  const out = new Map<string, Receipt[]>();
  if (userIds.length === 0) return out;
  const rows = await receiptQuery()
    .where(and(eq(standingReceipt.topicId, topicId), inArray(standingReceipt.userId, userIds), gte(standingReceipt.createdAt, weekStart())))
    .orderBy(desc(standingReceipt.createdAt), desc(standingReceipt.id));
  for (const r of await toReceipts(rows)) {
    const list = out.get(r.userId) ?? [];
    list.push(r);
    out.set(r.userId, list);
  }
  return out;
}

// This week's points per member, for a company's "People here".
export async function weekTopTopic(userIds: string[]) {
  const out = new Map<string, { topic: string; points: number }>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({ userId: standingReceipt.userId, topic: subject.name, points: sql<number>`sum(${standingReceipt.points})::int` })
    .from(standingReceipt)
    .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
    .where(and(inArray(standingReceipt.userId, userIds), gte(standingReceipt.createdAt, weekStart())))
    .groupBy(standingReceipt.userId, subject.name)
    .orderBy(desc(sql`sum(${standingReceipt.points})`));
  for (const r of rows) if (!out.has(r.userId) && r.points > 0) out.set(r.userId, { topic: r.topic, points: r.points });
  return out;
}

// Total Standing per member across topics, for deciding whether a member is still new (Asks answers held for review).
export async function totalStanding(userId: string) {
  const [row] = await db
    .select({ n: sql<number>`coalesce(sum(${standingReceipt.points}), 0)::int` })
    .from(standingReceipt)
    .where(eq(standingReceipt.userId, userId));
  return row?.n ?? 0;
}


// ---------------------------------------------------------------------------
// The Standing card (App-Share): the last 12 months per topic and the marks, signed on the server.
// ---------------------------------------------------------------------------

export type StandingCard = { payload: CardPayload; token: string; topics: TopicStanding[]; marks: Marks; issued: string };

export async function standingCard(userId: string, slug: string, name: string): Promise<StandingCard> {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const [topics, marks] = await Promise.all([standingByTopic(userId, { since }), marksFor(userId, since)]);
  const issued = utcDate();
  const payload: CardPayload = {
    s: slug,
    n: name,
    d: issued,
    t: topics.slice(0, 3).map((t) => [t.name, t.points, t.level]),
    m: [marks.onRecord, marks.corrections, marks.solutions, marks.notes],
  };
  return { payload, token: signCard(payload), topics, marks, issued };
}
