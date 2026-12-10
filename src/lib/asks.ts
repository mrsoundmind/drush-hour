// Asks (App-Asks): members ask Drupal questions, answer and vote; the asker marks the answer that solved it,
// which earns its author 20 Standing in the question's topic.
// Held for review (decision 9): a new member's first three answers wait for an editor before anyone else sees
// them. ask_answer has no status column, so a hold is a report row with HELD_REASON, filed by nobody:
// open = held, "kept" = published, "removed" = removed. The Desk lists them with listHeldAnswers().
import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { notify } from "@/lib/notify";
import { personCards, type PersonCard } from "@/lib/profiles";
import { totalStanding } from "@/lib/standing";

const { ask, askAnswer, askVote, answerVote, askSave, subject, report, user } = schema;

// Decision 5: the composer's nine topics, each a subject of kind "topic". The first is selected by default.
export const ASK_TOPICS = [
  { slug: "drupal-cms", name: "Drupal CMS" },
  { slug: "drupal-core", name: "Drupal core" },
  { slug: "site-building", name: "Site building" },
  { slug: "theming", name: "Theming" },
  { slug: "accessibility", name: "Accessibility" },
  { slug: "migration", name: "Migration" },
  { slug: "events", name: "Events" },
  { slug: "help-wanted", name: "Help wanted" },
  { slug: "other", name: "Other" },
] as const;

export const HELD_REASON = "Held for review: a new member's first three answers in Asks";
export const HELD_LIMIT = 3;
// Members with this much Standing are no longer new, so their answers are not held. [To confirm.]
const TRUSTED_FROM = 20;

export type AskTab = "open" | "closed" | "yours";
export type AskSort = "hot" | "new" | "top";

// Make sure a composer topic exists as a topic subject, and return its id.
export async function topicIdFor(slug: string) {
  const t = ASK_TOPICS.find((x) => x.slug === slug);
  if (!t) return null;
  const [found] = await db.select({ id: subject.id, kind: subject.kind }).from(subject).where(eq(subject.slug, t.slug)).limit(1);
  if (found) return found.kind === "topic" ? found.id : null;
  const [made] = await db.insert(subject).values({ slug: t.slug, name: t.name, kind: "topic" }).onConflictDoNothing().returning({ id: subject.id });
  if (made) return made.id;
  const [again] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, t.slug)).limit(1);
  return again?.id ?? null;
}

// SQL fragments for what others may see.
// Correlated subqueries name the outer column in full: in a query on one table Drizzle writes a bare "id",
// which inside "from report r" would mean r.id.
const ASK_ID = sql.raw('"ask"."id"');
const ANSWER_ID = sql.raw('"ask_answer"."id"');
const askRemoved = sql`exists (select 1 from ${report} r where r.ask_id = ${ASK_ID} and r.status = 'removed')`;
const answerHidden = (answerIdCol: unknown) =>
  sql`exists (select 1 from ${report} r where r.ask_answer_id = ${answerIdCol} and (r.status = 'removed' or (r.status = 'open' and r.reason = ${HELD_REASON})))`;

export type AskCard = {
  id: number;
  title: string;
  body: string;
  topic: { name: string; slug: string };
  createdAt: Date;
  author: PersonCard | null;
  authorId: string;
  score: number;
  myVote: -1 | 0 | 1;
  answers: number;
  solved: boolean;
  saved: boolean;
  mine: boolean;
};

function asVote(v: number | null | undefined): -1 | 0 | 1 {
  return v === 1 ? 1 : v === -1 ? -1 : 0;
}

async function askRows(viewerId: string | null, where?: ReturnType<typeof and>) {
  const rows = await db
    .select({
      id: ask.id,
      title: ask.title,
      body: ask.body,
      userId: ask.userId,
      createdAt: ask.createdAt,
      solutionAnswerId: ask.solutionAnswerId,
      topicName: subject.name,
      topicSlug: subject.slug,
      score: sql<number>`coalesce((select sum(v.value) from ${askVote} v where v.ask_id = ${ASK_ID}), 0)::int`,
      myVote: viewerId
        ? sql<number | null>`(select v.value from ${askVote} v where v.ask_id = ${ASK_ID} and v.user_id = ${viewerId})`
        : sql<null>`null`,
      saved: viewerId
        ? sql<boolean>`exists (select 1 from ${askSave} s where s.ask_id = ${ASK_ID} and s.user_id = ${viewerId})`
        : sql<boolean>`false`,
      answers: sql<number>`(select count(*) from ${askAnswer} aa where aa.ask_id = ${ASK_ID} and not ${answerHidden(sql`aa.id`)})::int`,
    })
    .from(ask)
    .innerJoin(subject, eq(subject.id, ask.topicId))
    .where(and(sql`not ${askRemoved}`, where))
    .orderBy(desc(ask.createdAt))
    .limit(300);
  const cards = await personCards(rows.map((r) => r.userId));
  return rows.map(
    (r): AskCard => ({
      id: r.id,
      title: r.title,
      body: r.body,
      topic: { name: r.topicName, slug: r.topicSlug },
      createdAt: r.createdAt,
      author: cards.get(r.userId) ?? null,
      authorId: r.userId,
      score: r.score,
      myVote: asVote(r.myVote),
      answers: r.answers,
      solved: r.solutionAnswerId !== null,
      saved: Boolean(r.saved),
      mine: r.userId === viewerId,
    }),
  );
}

const DAY = 24 * 60 * 60 * 1000;
// Board logic: Hot = score / (age in days + 2)^1.5; New = newest, then score; Top = score.
function sortAsks(list: AskCard[], sort: AskSort, now = Date.now()) {
  const age = (a: AskCard) => Math.max(0, Math.floor((now - a.createdAt.getTime()) / DAY));
  return [...list].sort((a, b) => {
    if (sort === "new") return age(a) - age(b) || b.score - a.score || b.createdAt.getTime() - a.createdAt.getTime();
    if (sort === "top") return b.score - a.score || b.createdAt.getTime() - a.createdAt.getTime();
    return b.score / Math.pow(age(b) + 2, 1.5) - a.score / Math.pow(age(a) + 2, 1.5) || b.createdAt.getTime() - a.createdAt.getTime();
  });
}

export async function listAsks(viewerId: string | null, tab: AskTab, sort: AskSort) {
  const all = await askRows(viewerId);
  const counts = {
    open: all.filter((a) => !a.solved).length,
    closed: all.filter((a) => a.solved).length,
    yours: viewerId ? all.filter((a) => a.mine).length : 0,
  };
  const inTab = all.filter((a) => (tab === "yours" ? a.mine : tab === "closed" ? a.solved : !a.solved));
  return { items: sortAsks(inTab, sort), counts, all };
}

// Today's "Open Asks" rail: the hottest unsolved questions.
export async function openAsks(viewerId: string | null, limit = 3) {
  const all = await askRows(viewerId, and(isNull(ask.solutionAnswerId)));
  return sortAsks(all, "hot").slice(0, limit);
}

export type AnswerView = {
  id: number;
  body: string;
  createdAt: Date;
  author: PersonCard | null;
  authorId: string;
  score: number;
  myVote: -1 | 0 | 1;
  isSolution: boolean;
  mine: boolean;
  // Held for review: only its author and editors see it.
  held: boolean;
};

export async function getAsk(id: number, viewer: { id: string; role: "member" | "editor" } | null) {
  const [row] = await askRows(viewer?.id ?? null, and(eq(ask.id, id)));
  if (!row) return null;
  const [{ solutionAnswerId }] = await db.select({ solutionAnswerId: ask.solutionAnswerId }).from(ask).where(eq(ask.id, id));
  const answers = await db
    .select({
      id: askAnswer.id,
      body: askAnswer.body,
      userId: askAnswer.userId,
      createdAt: askAnswer.createdAt,
      score: sql<number>`coalesce((select sum(v.value) from ${answerVote} v where v.answer_id = ${ANSWER_ID}), 0)::int`,
      myVote: viewer
        ? sql<number | null>`(select v.value from ${answerVote} v where v.answer_id = ${ANSWER_ID} and v.user_id = ${viewer.id})`
        : sql<null>`null`,
      removed: sql<boolean>`exists (select 1 from ${report} r where r.ask_answer_id = ${ANSWER_ID} and r.status = 'removed')`,
      held: sql<boolean>`exists (select 1 from ${report} r where r.ask_answer_id = ${ANSWER_ID} and r.status = 'open' and r.reason = ${HELD_REASON})`,
    })
    .from(askAnswer)
    .where(eq(askAnswer.askId, id))
    .orderBy(asc(askAnswer.createdAt));
  const visible = answers.filter((a) => !a.removed && (!a.held || a.userId === viewer?.id || viewer?.role === "editor"));
  const cards = await personCards(visible.map((a) => a.userId));
  const recent = Date.now() - 60 * 60 * 1000;
  const views = visible.map(
    (a): AnswerView => ({
      id: a.id,
      body: a.body,
      createdAt: a.createdAt,
      author: cards.get(a.userId) ?? null,
      authorId: a.userId,
      score: a.score,
      myVote: asVote(a.myVote),
      isSolution: a.id === solutionAnswerId,
      mine: a.userId === viewer?.id,
      held: Boolean(a.held),
    }),
  );
  // The solution first, then the viewer's own new answer, then by score.
  const rank = (a: AnswerView) => (a.isSolution ? 0 : a.mine && a.createdAt.getTime() > recent ? 1 : 2);
  views.sort((a, b) => rank(a) - rank(b) || b.score - a.score || a.createdAt.getTime() - b.createdAt.getTime());
  return { ask: row, answers: views, answerCount: views.filter((a) => !a.held).length };
}

// Should a new answer from this member wait for an editor? Editors and members with Standing are not held;
// everyone else is held until three of their answers have been published.
export async function shouldHoldAnswer(userId: string) {
  const [u] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId)).limit(1);
  if (!u || u.role === "editor") return false;
  if ((await totalStanding(userId)) >= TRUSTED_FROM) return false;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(askAnswer)
    .where(and(eq(askAnswer.userId, userId), sql`not ${answerHidden(ANSWER_ID)}`));
  return (row?.n ?? 0) < HELD_LIMIT;
}

export async function holdAnswer(answerId: number) {
  await db.insert(report).values({ askAnswerId: answerId, reason: HELD_REASON });
}

// "{name} answered your question", to the asker. Not for your own answer.
export async function notifyAnswer(answerId: number) {
  const [row] = await db
    .select({ id: askAnswer.id, askId: ask.id, title: ask.title, askerId: ask.userId, answererId: askAnswer.userId })
    .from(askAnswer)
    .innerJoin(ask, eq(ask.id, askAnswer.askId))
    .where(eq(askAnswer.id, answerId))
    .limit(1);
  if (!row || row.askerId === row.answererId) return;
  const who = (await personCards([row.answererId])).get(row.answererId);
  await notify({
    userId: row.askerId,
    kind: "answer",
    key: `answer:${row.id}`,
    title: `${who?.name ?? "A member"} answered your question`,
    body: `On ${row.title} If it solves it, mark it as the solution.`,
    href: `/asks/${row.askId}#answer-${row.id}`,
    data: {
      ask: row.title,
      actor: who ? { name: who.name, slug: who.slug, byline: who.byline, tick: who.tick?.title ?? null } : null,
      actions: [{ label: "Open Asks", href: `/asks/${row.askId}#answer-${row.id}` }],
    },
  });
}

// The Desk's queue of held answers, oldest first.
export async function listHeldAnswers() {
  const rows = await db
    .select({
      reportId: report.id,
      answerId: askAnswer.id,
      body: askAnswer.body,
      userId: askAnswer.userId,
      createdAt: askAnswer.createdAt,
      askId: ask.id,
      askTitle: ask.title,
    })
    .from(report)
    .innerJoin(askAnswer, eq(askAnswer.id, report.askAnswerId))
    .innerJoin(ask, eq(ask.id, askAnswer.askId))
    .where(and(eq(report.status, "open"), eq(report.reason, HELD_REASON)))
    .orderBy(asc(askAnswer.createdAt));
  const cards = await personCards(rows.map((r) => r.userId));
  return rows.map((r) => ({ ...r, author: cards.get(r.userId) ?? null }));
}

// An editor publishes a held answer, or removes it with a note. The asker hears about a published answer then.
export async function decideHeldAnswer(answerId: number, decision: "publish" | "remove", editorId: string, note?: string) {
  const [held] = await db
    .update(report)
    .set({
      status: decision === "publish" ? "kept" : "removed",
      decidedBy: editorId,
      decidedAt: new Date(),
      decisionNote: note || null,
    })
    .where(and(eq(report.askAnswerId, answerId), eq(report.status, "open"), eq(report.reason, HELD_REASON)))
    .returning({ id: report.id });
  if (held && decision === "publish") await notifyAnswer(answerId);
  if (held && decision === "remove") {
    // The author is told, with a way to appeal (MO-03).
    const [row] = await db
      .select({ userId: askAnswer.userId, askId: ask.id, title: ask.title })
      .from(askAnswer)
      .innerJoin(ask, eq(ask.id, askAnswer.askId))
      .where(eq(askAnswer.id, answerId))
      .limit(1);
    if (row) {
      const appeal = `/appeals/new?answer=${answerId}`;
      await notify({
        userId: row.userId,
        kind: "report_outcome",
        key: `held-answer:${answerId}:${held.id}`,
        title: "An editor did not publish your answer in Asks",
        body: `On ${row.title}.${note ? ` Their note: ${note}` : ""} You can appeal, and another editor will look at it.`,
        href: appeal,
        data: { answerId, actions: [{ label: "Appeal this decision", href: appeal }, { label: "Open", href: `/asks/${row.askId}` }] },
      });
    }
  }
  return Boolean(held);
}

// Toggle a vote: pressing the same arrow again removes it.
export async function setVote(kind: "ask" | "answer", id: number, userId: string, value: 1 | -1) {
  if (kind === "ask") {
    const [cur] = await db.select({ value: askVote.value }).from(askVote).where(and(eq(askVote.askId, id), eq(askVote.userId, userId))).limit(1);
    if (cur?.value === value) {
      await db.delete(askVote).where(and(eq(askVote.askId, id), eq(askVote.userId, userId)));
      return 0;
    }
    await db
      .insert(askVote)
      .values({ askId: id, userId, value })
      .onConflictDoUpdate({ target: [askVote.askId, askVote.userId], set: { value } });
    return value;
  }
  const [cur] = await db
    .select({ value: answerVote.value })
    .from(answerVote)
    .where(and(eq(answerVote.answerId, id), eq(answerVote.userId, userId)))
    .limit(1);
  if (cur?.value === value) {
    await db.delete(answerVote).where(and(eq(answerVote.answerId, id), eq(answerVote.userId, userId)));
    return 0;
  }
  await db
    .insert(answerVote)
    .values({ answerId: id, userId, value })
    .onConflictDoUpdate({ target: [answerVote.answerId, answerVote.userId], set: { value } });
  return value;
}

// A member's own questions, newest first (the profile's Asks tab).
export async function asksBy(userId: string) {
  return askRows(null, and(eq(ask.userId, userId)));
}

// For the Recent asks rail: titles and counts of the questions a browser remembers.
export async function askSummaries(ids: number[]) {
  if (ids.length === 0) return [];
  const rows = await askRows(null, and(inArray(ask.id, ids)));
  return rows;
}

export async function answerVisibleToAll(answerId: number) {
  const [row] = await db
    .select({ id: askAnswer.id, askId: askAnswer.askId, userId: askAnswer.userId, hidden: answerHidden(ANSWER_ID).mapWith(Boolean) })
    .from(askAnswer)
    .where(eq(askAnswer.id, answerId))
    .limit(1);
  return row ?? null;
}
