// The Desk's review queues (App-Desk): new members' held replies, reports, proposed corrections, role checks,
// and AI-drafted posts that went live by themselves. A person makes every decision; each one is logged with its
// reason, and the member it affects is told. An editor can undo their own decision for half an hour.
import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/admin/activity";
import { awardNewcomerReferral } from "@/lib/standing";
import { formatShortDate, formatTime } from "@/lib/dates";
import type { Triage } from "@/db/schema";
import { splitReason } from "@/components/report/reasons";
import { RULES } from "@/components/thread/rules";
import { HELD_REASON, notifyAnswer } from "@/lib/asks";
import { sendMail } from "@/lib/mail-transport";
import { notify } from "@/lib/notify";
import { HELD_FIRST, type PersonView, articleTopic, getPeople, notifyReplyPublished, publishedReplyCount } from "@/lib/thread";

const { reply, report, story, storySource, subject, correction, roleCheck, standingReceipt, notification, securityAdvisory, eventSession, sponsorBid, ask, askAnswer, archiveQuestion, appeal, user } =
  schema;

export { REPORT_REASONS, RULES, type ReportReason } from "@/components/thread/rules";

export const UNDO_MINUTES = 30;
const CORRECTION_POINTS = 20;

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

export function waiting(since: Date, now: Date) {
  const min = Math.max(1, Math.round((now.getTime() - since.getTime()) / 60000));
  if (min < 60) return `Waiting ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `Waiting ${h} h`;
  return `Waiting ${Math.round(h / 24)} days`;
}

export type Done = { head: string; msg: string; at: Date };
export type Result = { ok: true; head: string; msg: string } | { ok: false; error: string };
type Editor = { id: string; name: string };

const fail = (error: string): Result => ({ ok: false, error });
const recent = (now: Date) => new Date(now.getTime() - UNDO_MINUTES * 60000);

// ---------------------------------------------------------------------------
// Queue items
// ---------------------------------------------------------------------------

type On = { title: string; href: string | null };

// AI triage (MO-02): Claude's suggestion and its reason. Shown on the card; an editor decides, nothing acts on it.
export type TriageView = { verdict: Triage; reason: string | null } | null;

export type HeldItem = {
  kind: "held";
  id: number;
  createdAt: Date;
  body: string;
  author: PersonView;
  // "New member, 1 of 3 held for review".
  position: number;
  on: On;
  inReplyTo: string | null;
  triage: TriageView;
  done: Done | null;
};

export type ReportItem = {
  kind: "report";
  // The reported reply.
  id: number;
  createdAt: Date;
  reporters: number;
  reasons: string[];
  // Notes the reporters added, without who wrote them.
  notes: string[];
  body: string;
  replyAt: Date;
  author: PersonView;
  on: On;
  triage: TriageView;
  done: Done | null;
};

// Reports on anything but a thread reply: an Asks question or answer, a profile or company page, a search answer,
// or any page by its link. Reports on the same thing are one card.
export type OtherReportItem = {
  kind: "otherReport";
  // The first report on the card; decisions and Undo apply to every report on the same thing.
  id: number;
  createdAt: Date;
  reporters: number;
  reasons: string[];
  notes: string[];
  // "a question in Asks".
  what: string;
  title: string;
  href: string | null;
  external: boolean;
  // What was posted, for questions, answers and search answers.
  content: { body: string; author: string | null } | null;
  // Questions and answers in Asks can be removed under a rule from here; anything else is changed where it lives.
  canRemove: boolean;
  triage: TriageView;
  done: Done | null;
};

export type CorrectionItem = {
  kind: "correction";
  id: number;
  createdAt: Date;
  text: string;
  proposedTitle: string | null;
  sourceLabel: string | null;
  sourceUrl: string | null;
  proposer: { name: string; profileSlug: string | null; inArticle: boolean } | null;
  article: { id: number; title: string; slug: string };
  done: Done | null;
};

export type RoleItem = { kind: "role"; id: number; createdAt: Date; role: string; checkedAgainst: string; evidenceUrl: string | null; member: PersonView; done: Done | null };

export type AiItem = {
  kind: "ai";
  id: number;
  createdAt: Date;
  title: string;
  slug: string;
  storyKind: string;
  advisory: { advisoryId: string; project: string; risk: string; affected: string; fixed: string; url: string; publishedAt: Date } | null;
  sources: { label: string; url: string }[];
  done: Done | null;
};

export type AppealItem = {
  kind: "appeal";
  id: number;
  createdAt: Date;
  member: PersonView;
  text: string;
  item: AppealView;
  // "Decided first by [name]". Another editor should take an appeal if they can.
  firstBy: { id: string | null; name: string };
  done: Done | null;
};

export type QueueItem = HeldItem | ReportItem | OtherReportItem | CorrectionItem | RoleItem | AiItem | AppealItem;

async function onFor(rows: { storyId: number | null; sessionId: number | null }[]): Promise<(r: { storyId: number | null; sessionId: number | null }) => On> {
  const storyIds = [...new Set(rows.flatMap((r) => (r.storyId ? [r.storyId] : [])))];
  const sessionIds = [...new Set(rows.flatMap((r) => (r.sessionId ? [r.sessionId] : [])))];
  const stories = storyIds.length ? await db.select({ id: story.id, title: story.title, slug: story.slug }).from(story).where(inArray(story.id, storyIds)) : [];
  const sessions = sessionIds.length ? await db.select({ id: eventSession.id, title: eventSession.title }).from(eventSession).where(inArray(eventSession.id, sessionIds)) : [];
  return (r) => {
    if (r.storyId) {
      const s = stories.find((x) => x.id === r.storyId);
      return { title: s?.title ?? "[Article removed]", href: s ? `/articles/${s.slug}` : null };
    }
    const se = sessions.find((x) => x.id === r.sessionId);
    return { title: se ? `${se.title} (live session)` : "[Session removed]", href: null };
  };
}

function heldDone(status: string, name: string, remaining: number, note: string | null, at: Date): Done {
  if (status === "published")
    return {
      head: "Published.",
      msg: remaining > 0 ? `${name}'s next ${inWords(remaining)} ${remaining === 1 ? "reply still comes" : "replies still come"} here first.` : `${name}'s replies now go live straight away.`,
      at,
    };
  if (status === "sent_back") return { head: "Sent back with a note.", msg: "Nothing was published.", at };
  return { head: `Removed${note?.match(/^Rule (\d+)/) ? ` under rule ${note.match(/^Rule (\d+)/)![1]}` : ""}.`, msg: `${name} was told the rule and can appeal.`, at };
}

export async function getQueue(editorId: string, now: Date) {
  const cutoff = recent(now);

  // New members' held replies, and the ones this editor decided in the last half hour (not through a report).
  const heldRows = await db
    .select()
    .from(reply)
    .where(
      or(
        eq(reply.status, "held"),
        and(
          eq(reply.reviewedBy, editorId),
          gt(reply.reviewedAt, cutoff),
          sql`not exists (select 1 from ${report} where ${report.replyId} = ${reply.id} and ${report.decidedAt} = ${reply.reviewedAt})`,
        ),
      ),
    )
    .orderBy(asc(reply.createdAt));

  // Reports: open ones, and the ones this editor decided in the last half hour.
  const reportRows = await db
    .select()
    .from(report)
    .where(
      and(
        // A held answer in Asks is a report row filed by nobody; those wait in "Held answers in Asks" instead.
        ne(report.reason, HELD_REASON),
        or(eq(report.status, "open"), and(eq(report.decidedBy, editorId), gt(report.decidedAt, cutoff))),
      ),
    )
    .orderBy(asc(report.createdAt));
  const reportedReplyIds = [...new Set(reportRows.flatMap((r) => (r.replyId ? [r.replyId] : [])))];
  const reportedReplies = reportedReplyIds.length ? await db.select().from(reply).where(inArray(reply.id, reportedReplyIds)) : [];

  const parentIds = heldRows.flatMap((r) => (r.parentId ? [r.parentId] : []));
  const parents = parentIds.length ? await db.select({ id: reply.id, userId: reply.userId }).from(reply).where(inArray(reply.id, parentIds)) : [];
  const people = await getPeople([...heldRows.map((r) => r.userId), ...reportedReplies.map((r) => r.userId), ...parents.map((p) => p.userId)]);
  const on = await onFor([...heldRows, ...reportedReplies]);

  const held: HeldItem[] = [];
  const publishedBefore = new Map<string, number>();
  for (const id of new Set(heldRows.map((r) => r.userId))) publishedBefore.set(id, await publishedReplyCount(id));
  const heldSeen = new Map<string, number>();
  for (const r of heldRows) {
    const author = people.get(r.userId);
    if (!author) continue;
    const n = (heldSeen.get(r.userId) ?? 0) + (r.status === "held" ? 1 : 0);
    heldSeen.set(r.userId, n);
    const published = publishedBefore.get(r.userId) ?? 0;
    const parent = r.parentId ? parents.find((p) => p.id === r.parentId) : undefined;
    held.push({
      kind: "held",
      id: r.id,
      createdAt: r.createdAt,
      body: r.body,
      author,
      position: Math.min(HELD_FIRST, r.status === "held" ? published + n : published),
      on: on(r),
      inReplyTo: parent ? (people.get(parent.userId)?.name ?? null) : null,
      triage: r.triage ? { verdict: r.triage, reason: r.triageReason } : null,
      done: r.status === "held" ? null : heldDone(r.status, author.name, Math.max(0, HELD_FIRST - published), r.reviewNote, r.reviewedAt ?? now),
    });
  }

  const reports: (ReportItem | OtherReportItem)[] = [];
  for (const replyId of reportedReplyIds) {
    const r = reportedReplies.find((x) => x.id === replyId);
    const author = r ? people.get(r.userId) : undefined;
    if (!r || !author) continue;
    const open = reportRows.filter((x) => x.replyId === replyId && x.status === "open");
    const decided = reportRows.filter((x) => x.replyId === replyId && x.status !== "open");
    // Open reports come first; a decided group shows only when nothing on that reply is open again.
    const group = open.length ? open : decided.filter((x) => x.decidedAt?.getTime() === decided.at(-1)?.decidedAt?.getTime());
    if (!group.length) continue;
    const first = group[0];
    let done: Done | null = null;
    if (!open.length) {
      const n = group.length;
      done =
        first.status === "removed"
          ? { head: `Removed under rule ${first.rule ?? "[number]"}.`, msg: `${author.name} was told the rule and can appeal.`, at: first.decidedAt ?? now }
          : { head: "Kept up.", msg: `${n === 1 ? "The reporter was" : n === 2 ? "Both reporters were" : `All ${inWords(n)} reporters were`} told it doesn't break a rule.`, at: first.decidedAt ?? now };
    }
    const parts = group.map((x) => splitReason(x.reason));
    reports.push({
      kind: "report",
      id: replyId,
      createdAt: first.createdAt,
      reporters: new Set(group.map((x) => x.reporterId ?? x.reporterEmail ?? `anon:${x.id}`)).size,
      reasons: [...new Set(parts.map((x) => x.phrase))],
      notes: parts.flatMap((x) => (x.note ? [x.note] : [])),
      body: r.body,
      replyAt: r.createdAt,
      author,
      on: on(r),
      triage: triageOf(group) ?? (r.triage ? { verdict: r.triage, reason: r.triageReason } : null),
      done,
    });
  }
  reports.push(...(await otherReports(reportRows.filter((x) => !x.replyId), now)));

  // Proposed corrections.
  const corrRows = await db
    .select({ c: correction, title: story.title, slug: story.slug })
    .from(correction)
    .innerJoin(story, eq(story.id, correction.storyId))
    .where(or(eq(correction.status, "proposed"), and(eq(correction.decidedBy, editorId), gt(correction.decidedAt, cutoff), isNotNull(correction.proposedByUserId))))
    .orderBy(asc(correction.createdAt));
  const proposers = new Map<number, PersonView>();
  for (const row of corrRows) {
    if (!row.c.proposedByUserId) continue;
    const p = (await getPeople([row.c.proposedByUserId], { storyId: row.c.storyId, articleDate: null })).get(row.c.proposedByUserId);
    if (p) proposers.set(row.c.id, p);
  }
  const corrections: CorrectionItem[] = corrRows.map(({ c, title, slug }) => {
    const p = proposers.get(c.id);
    const name = p?.name ?? c.proposedBy ?? "The member";
    let done: Done | null = null;
    if (c.status === "accepted")
      done = {
        head: "Accepted.",
        msg: `${c.decisionNote?.startsWith("Headline was: ") ? `The headline now says "${title}", the` : "The"} change is logged on the article, and ${name} earns Standing for it.`,
        at: c.decidedAt ?? now,
      };
    if (c.status === "declined") done = { head: "Declined.", msg: `${name} was told why. The article is unchanged.`, at: c.decidedAt ?? now };
    return {
      kind: "correction",
      id: c.id,
      createdAt: c.createdAt,
      text: c.text,
      proposedTitle: c.proposedTitle,
      sourceLabel: c.sourceLabel,
      sourceUrl: c.sourceUrl,
      proposer: p ? { name: p.name, profileSlug: p.profileSlug, inArticle: p.inArticle } : c.proposedBy ? { name: c.proposedBy, profileSlug: null, inArticle: false } : null,
      article: { id: c.storyId, title, slug },
      done,
    };
  });

  // Role checks.
  const roleRows = await db
    .select()
    .from(roleCheck)
    .where(or(eq(roleCheck.status, "pending"), and(eq(roleCheck.decidedBy, editorId), gt(roleCheck.decidedAt, cutoff))))
    .orderBy(asc(roleCheck.createdAt));
  const members = await getPeople(roleRows.map((r) => r.userId));
  const roles: RoleItem[] = roleRows.flatMap((r) => {
    const m = members.get(r.userId);
    if (!m) return [];
    const done: Done | null =
      r.status === "confirmed"
        ? { head: "Confirmed.", msg: `The green tick now shows after ${m.name}'s name, with what was checked and when.`, at: r.decidedAt ?? now }
        : r.status === "declined"
          ? { head: "Not confirmed.", msg: `${m.name} was told what would prove it.`, at: r.decidedAt ?? now }
          : null;
    return [{ kind: "role" as const, id: r.id, createdAt: r.createdAt, role: r.role, checkedAgainst: r.checkedAgainst, evidenceUrl: r.evidenceUrl, member: m, done }];
  });

  // AI-drafted posts that went live by themselves and wait for an editor's "Looks right".
  const aiRows = await db
    .select()
    .from(story)
    .where(
      and(
        eq(story.byClaude, true),
        eq(story.status, "published"),
        isNull(story.deletedAt),
        lte(story.publishedAt, now),
        or(isNull(story.checkedAt), and(eq(story.checkedBy, editorId), gt(story.checkedAt, cutoff))),
      ),
    )
    .orderBy(asc(story.publishedAt));
  const aiIds = aiRows.map((s) => s.id);
  const advisories = aiIds.length
    ? await db
        .select({ a: securityAdvisory, project: subject.name })
        .from(securityAdvisory)
        .innerJoin(subject, eq(subject.id, securityAdvisory.subjectId))
        .where(inArray(securityAdvisory.storyId, aiIds))
    : [];
  const aiSources = aiIds.length ? await db.select().from(storySource).where(inArray(storySource.storyId, aiIds)).orderBy(asc(storySource.position)) : [];
  const ai: AiItem[] = aiRows.map((s) => {
    const adv = advisories.find((a) => a.a.storyId === s.id);
    return {
      kind: "ai",
      id: s.id,
      createdAt: s.publishedAt ?? s.createdAt,
      title: s.title,
      slug: s.slug,
      storyKind: s.kind,
      advisory: adv
        ? { advisoryId: adv.a.advisoryId, project: adv.project, risk: adv.a.risk, affected: adv.a.affectedVersions, fixed: adv.a.fixedVersion, url: adv.a.url, publishedAt: adv.a.publishedAt }
        : null,
      sources: aiSources.filter((x) => x.storyId === s.id).map((x) => ({ label: x.label, url: x.url })),
      done: s.checkedAt ? { head: "Checked.", msg: "The post now reads AI-drafted, checked by an editor.", at: s.checkedAt } : null,
    };
  });

  return {
    feed: ai as QueueItem[],
    // Most urgent first within Checks: corrections change what an article says, then new members waiting, then roles.
    checks: [...corrections, ...held, ...roles] as QueueItem[],
    reports: reports as QueueItem[],
    appeals: (await appealQueue(editorId, now)) as QueueItem[],
  };
}

type ReportRow = typeof report.$inferSelect;

function triageOf(rows: ReportRow[]): TriageView {
  const t = [...rows].reverse().find((x) => x.triage);
  return t?.triage ? { verdict: t.triage, reason: t.triageReason } : null;
}

// What a report that is not on a thread reply is about: one key per reported thing.
function targetKey(x: Pick<ReportRow, "id" | "askId" | "askAnswerId" | "subjectId" | "archiveQuestionId" | "url">) {
  if (x.askId) return `ask:${x.askId}`;
  if (x.askAnswerId) return `answer:${x.askAnswerId}`;
  if (x.subjectId) return `subject:${x.subjectId}`;
  if (x.archiveQuestionId) return `archive:${x.archiveQuestionId}`;
  if (x.url) return `url:${x.url}`;
  return `report:${x.id}`;
}

// The same reported thing, as a where clause on report.
function sameTarget(x: ReportRow) {
  if (x.askId) return eq(report.askId, x.askId);
  if (x.askAnswerId) return eq(report.askAnswerId, x.askAnswerId);
  if (x.subjectId) return eq(report.subjectId, x.subjectId);
  if (x.archiveQuestionId) return eq(report.archiveQuestionId, x.archiveQuestionId);
  if (x.url) return and(eq(report.url, x.url), isNull(report.askId), isNull(report.askAnswerId), isNull(report.subjectId), isNull(report.replyId));
  return eq(report.id, x.id);
}

async function otherReports(rows: ReportRow[], now: Date): Promise<OtherReportItem[]> {
  const ids = (pick: (x: ReportRow) => number | null) => [...new Set(rows.flatMap((x) => (pick(x) ? [pick(x)!] : [])))];
  const askIds = ids((x) => x.askId);
  const answerIds = ids((x) => x.askAnswerId);
  const subjectIds = ids((x) => x.subjectId);
  const archiveIds = ids((x) => x.archiveQuestionId);
  const asks = askIds.length ? await db.select({ id: ask.id, title: ask.title, body: ask.body, userId: ask.userId }).from(ask).where(inArray(ask.id, askIds)) : [];
  const answers = answerIds.length
    ? await db
        .select({ id: askAnswer.id, body: askAnswer.body, userId: askAnswer.userId, askId: ask.id, title: ask.title })
        .from(askAnswer)
        .innerJoin(ask, eq(ask.id, askAnswer.askId))
        .where(inArray(askAnswer.id, answerIds))
    : [];
  const subjects = subjectIds.length ? await db.select({ id: subject.id, name: subject.name, slug: subject.slug, kind: subject.kind }).from(subject).where(inArray(subject.id, subjectIds)) : [];
  const archives = archiveIds.length ? await db.select({ id: archiveQuestion.id, question: archiveQuestion.question }).from(archiveQuestion).where(inArray(archiveQuestion.id, archiveIds)) : [];
  const authors = await getPeople([...asks.map((a) => a.userId), ...answers.map((a) => a.userId)]);

  const groups = new Map<string, ReportRow[]>();
  for (const x of rows) groups.set(targetKey(x), [...(groups.get(targetKey(x)) ?? []), x]);

  const out: OtherReportItem[] = [];
  for (const all of groups.values()) {
    const open = all.filter((x) => x.status === "open");
    const decided = all.filter((x) => x.status !== "open");
    const group = open.length ? open : decided.filter((x) => x.decidedAt?.getTime() === decided.at(-1)?.decidedAt?.getTime());
    if (!group.length) continue;
    const first = group[0];
    let what = "a page";
    let title = first.url ?? "A page";
    let href: string | null = null;
    let content: OtherReportItem["content"] = null;
    let canRemove = false;
    if (first.askId) {
      const a = asks.find((x) => x.id === first.askId);
      what = "a question in Asks";
      title = a?.title ?? "[Question deleted]";
      href = a ? `/asks/${a.id}` : null;
      content = a ? { body: a.body, author: authors.get(a.userId)?.name ?? null } : null;
      canRemove = Boolean(a);
    } else if (first.askAnswerId) {
      const a = answers.find((x) => x.id === first.askAnswerId);
      what = "an answer in Asks";
      title = a ? `Answer on: ${a.title}` : "[Answer deleted]";
      href = a ? `/asks/${a.askId}#answer-${a.id}` : null;
      content = a ? { body: a.body, author: authors.get(a.userId)?.name ?? null } : null;
      canRemove = Boolean(a);
    } else if (first.subjectId) {
      const sj = subjects.find((x) => x.id === first.subjectId);
      what = sj?.kind === "company" ? "a company page" : "a profile";
      title = sj?.name ?? "[Page deleted]";
      href = sj ? (sj.kind === "company" ? `/companies/${sj.slug}` : `/people/${sj.slug}`) : null;
    } else if (first.archiveQuestionId) {
      const q = archives.find((x) => x.id === first.archiveQuestionId);
      what = "a search answer";
      title = q?.question ?? "[Search deleted]";
      content = null;
    } else if (first.url) {
      what = "a page";
      title = first.url;
      href = first.url;
    }
    const parts = group.map((x) => splitReason(x.reason));
    let done: Done | null = null;
    if (!open.length) {
      const n = new Set(group.map((x) => x.reporterId ?? x.reporterEmail ?? x.id)).size;
      const told = n === 1 ? "The reporter was told." : `All ${inWords(n)} reporters were told.`;
      done =
        first.status === "removed"
          ? { head: `Removed under rule ${first.rule ?? "[number]"}.`, msg: `Its author was told the rule and can appeal. ${told}`, at: first.decidedAt ?? now }
          : first.status === "kept"
            ? { head: "Kept up.", msg: told, at: first.decidedAt ?? now }
            : { head: "Dealt with.", msg: told, at: first.decidedAt ?? now };
    }
    out.push({
      kind: "otherReport",
      id: first.id,
      createdAt: first.createdAt,
      reporters: new Set(group.map((x) => x.reporterId ?? x.reporterEmail ?? `anon:${x.id}`)).size,
      reasons: [...new Set(parts.map((x) => x.phrase))],
      notes: parts.flatMap((x) => (x.note ? [x.note] : [])),
      what,
      title,
      href,
      external: Boolean(href && /^https?:\/\//i.test(href)),
      content,
      canRemove,
      triage: triageOf(group),
      done,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The desk today: decisions and the median wait
// ---------------------------------------------------------------------------

export async function deskToday(now: Date) {
  const start = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const waits: number[] = [];
  const add = (rows: { from: Date | null; to: Date | null }[]) => {
    for (const r of rows) if (r.from && r.to) waits.push((r.to.getTime() - r.from.getTime()) / 60000);
    return rows.length;
  };
  let decided = 0;
  // A reply removed after reports carries reviewedAt too, so it counts once, here.
  decided += add(await db.select({ from: reply.createdAt, to: reply.reviewedAt }).from(reply).where(gt(reply.reviewedAt, start)));
  const reportRows = await db
    .select({ from: report.createdAt, to: report.decidedAt, replyId: report.replyId, id: report.id, status: report.status })
    .from(report)
    .where(and(gt(report.decidedAt, start), ne(report.status, "open")));
  add(reportRows.filter((r) => r.status !== "removed" || r.replyId === null));
  decided += new Set(reportRows.filter((r) => r.replyId === null).map((r) => r.id)).size;
  decided += new Set(reportRows.filter((r) => r.replyId !== null && r.status === "kept").map((r) => r.replyId)).size;
  decided += add(await db.select({ from: correction.createdAt, to: correction.decidedAt }).from(correction).where(and(gt(correction.decidedAt, start), ne(correction.status, "proposed"))));
  decided += add(await db.select({ from: roleCheck.createdAt, to: roleCheck.decidedAt }).from(roleCheck).where(and(gt(roleCheck.decidedAt, start), ne(roleCheck.status, "pending"))));
  decided += add(await db.select({ from: story.publishedAt, to: story.checkedAt }).from(story).where(gt(story.checkedAt, start)));
  decided += add(await db.select({ from: appeal.createdAt, to: appeal.decidedAt }).from(appeal).where(and(gt(appeal.decidedAt, start), ne(appeal.status, "open"))));
  const [bids] = await db.select({ n: sql<number>`count(*)::int` }).from(sponsorBid).where(gt(sponsorBid.reviewedAt, start));
  decided += bids?.n ?? 0;
  waits.sort((a, b) => a - b);
  const mid = waits.length ? (waits.length % 2 ? waits[(waits.length - 1) / 2] : (waits[waits.length / 2 - 1] + waits[waits.length / 2]) / 2) : null;
  return { decided, medianWait: mid === null ? null : mid < 60 ? `${Math.max(1, Math.round(mid))} min` : `${Math.round(mid / 60)} h` };
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------

const ruleNote = (rule: number, note: string) => `Rule ${rule}: ${RULES.find((r) => r.n === rule)?.text ?? ""}${note ? ` ${note}` : ""}`;

// Every removal notice and every declined decision links to the appeal form with the item (MO-03).
export const appealHref = (t: "reply" | "ask" | "answer" | "role", id: number) => `/appeals/new?${t}=${id}`;
const appealActions = (t: "reply" | "ask" | "answer" | "role", id: number, open?: string | null) => [
  { label: "Appeal this decision", href: appealHref(t, id) },
  ...(open ? [{ label: "Open", href: open }] : []),
];

function siteUrl() {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
}

// Reporters who were signed out gave an email address: tell them by email. A failed send never blocks the decision.
async function emailReporters(rows: { reporterId: string | null; reporterEmail: string | null }[], subjectLine: string, text: string) {
  const to = [...new Set(rows.flatMap((x) => (!x.reporterId && x.reporterEmail ? [x.reporterEmail] : [])))];
  const domain = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
  for (const email of to) {
    try {
      await sendMail({
        to: email,
        from: `Drush Hour <desk@${domain}>`,
        subject: subjectLine,
        text: `${text}\n\nThank you for reporting it. The community rules: ${siteUrl()}/community-rules\n\nYou are getting this one email because you sent a report to Drush Hour.`,
        devUrl: `${siteUrl()}/community-rules`,
      });
    } catch (error) {
      console.error("[moderation] could not email a reporter", error);
    }
  }
}

export async function decideHeld(editor: Editor, replyId: number, decision: "publish" | "send_back" | "remove", note: string, rule: number | null): Promise<Result> {
  if (decision === "send_back" && !note) return fail("Write the note first. The member reads it.");
  if (decision === "remove" && !rule) return fail("Choose the rule it breaks.");
  const now = new Date();
  const status = decision === "publish" ? "published" : decision === "send_back" ? "sent_back" : "removed";
  const reviewNote = decision === "remove" ? ruleNote(rule!, note) : note || null;
  const [r] = await db
    .update(reply)
    .set({ status, reviewNote, reviewedBy: editor.id, reviewedAt: now, updatedAt: now })
    .where(and(eq(reply.id, replyId), eq(reply.status, "held")))
    .returning();
  if (!r) return fail("Another editor has already decided this reply.");
  const author = (await getPeople([r.userId])).get(r.userId);
  const name = author?.name ?? "The member";
  const onRow = (await onFor([r]))(r);
  const href = onRow.href ? `${onRow.href}#reply-${r.id}` : null;

  if (decision === "publish") {
    await notifyReplyPublished(r.id);
    // A newcomer who joined through someone's Standing card took part: their referrer earns it, once.
    await awardNewcomerReferral(r.userId, r.id);
    const remaining = Math.max(0, HELD_FIRST - (await publishedReplyCount(r.userId)));
    await logActivity({ userId: editor.id, what: `published a new member's reply by ${name} on "${onRow.title}".`, storyId: r.storyId });
    return { ok: true, ...heldDone("published", name, remaining, null, now) };
  }
  if (decision === "send_back") {
    await notify({
      userId: r.userId,
      kind: "report_outcome",
      key: `held:${r.id}:${now.getTime()}`,
      title: "An editor sent your reply back",
      body: `On ${onRow.title}. Their note: ${note} Nothing was published. You can post it again once it is changed.`,
      href,
      data: { replyId: r.id, decision },
    });
    await logActivity({ userId: editor.id, what: `sent back a new member's reply by ${name} on "${onRow.title}", with a note: ${note}`, storyId: r.storyId });
    return { ok: true, head: "Sent back with a note.", msg: "Nothing was published." };
  }
  await notify({
    userId: r.userId,
    kind: "report_outcome",
    key: `held:${r.id}:${now.getTime()}`,
    title: `Your reply was removed under rule ${rule}`,
    body: `On ${onRow.title}. ${reviewNote} You can appeal, and another editor will look at it.`,
    href: appealHref("reply", r.id),
    data: { replyId: r.id, decision, rule, actions: appealActions("reply", r.id, onRow.href) },
  });
  await logActivity({ userId: editor.id, what: `removed a new member's reply by ${name} under rule ${rule}. The poster was told why.${note ? ` Note: ${note}` : ""}`, storyId: r.storyId });
  return { ok: true, head: `Removed under rule ${rule}.`, msg: `${name} was told the rule and can appeal.` };
}

export async function decideReplyReports(editor: Editor, replyId: number, decision: "remove" | "keep", note: string, rule: number | null): Promise<Result> {
  if (decision === "remove" && !rule) return fail("Choose the rule it breaks.");
  const now = new Date();
  const open = await db.select().from(report).where(and(eq(report.replyId, replyId), eq(report.status, "open")));
  if (!open.length) return fail("Another editor has already decided these reports.");
  const [r] = await db.select().from(reply).where(eq(reply.id, replyId)).limit(1);
  if (!r) return fail("That reply no longer exists.");
  const author = (await getPeople([r.userId])).get(r.userId);
  const name = author?.name ?? "The member";
  const onRow = (await onFor([r]))(r);

  const decided = await db
    .update(report)
    .set({ status: decision === "remove" ? "removed" : "kept", rule: decision === "remove" ? rule : null, decisionNote: note || null, decidedBy: editor.id, decidedAt: now })
    .where(and(eq(report.replyId, replyId), eq(report.status, "open")))
    .returning();
  const reason = [...new Set(decided.map((x) => x.reason))].join(" and ");
  const hours = Math.max(1, Math.round((now.getTime() - Math.min(...decided.map((x) => x.createdAt.getTime()))) / 3600000));

  if (decision === "remove") {
    await db
      .update(reply)
      .set({ status: "removed", reviewNote: ruleNote(rule!, note), reviewedBy: editor.id, reviewedAt: now, updatedAt: now })
      .where(eq(reply.id, replyId));
    await notify({
      userId: r.userId,
      kind: "report_outcome",
      key: `removed:${r.id}:${now.getTime()}`,
      title: `Your reply was removed under rule ${rule}`,
      body: `On ${onRow.title}. ${ruleNote(rule!, note)} You can appeal, and another editor will look at it.`,
      href: appealHref("reply", r.id),
      data: { replyId: r.id, rule, actions: appealActions("reply", r.id, onRow.href) },
    });
  }
  await notify(
    decided.flatMap((x) =>
      x.reporterId
        ? [
            {
              userId: x.reporterId,
              kind: "report_outcome" as const,
              key: `report:${x.id}:${now.getTime()}`,
              title: decision === "remove" ? "A reply you reported was removed" : "A reply you reported was kept up",
              body:
                decision === "remove"
                  ? `Reason given to its author: ${x.reason}, under rule ${rule}. Handled by a moderator in ${hours} ${hours === 1 ? "hour" : "hours"}. The author can appeal.`
                  : `An editor found it doesn't break a rule.${note ? ` ${note}` : ""}`,
              href: onRow.href,
              data: { reportId: x.id, replyId },
            },
          ]
        : [],
    ),
  );
  await emailReporters(
    decided,
    decision === "remove" ? "A reply you reported was removed" : "A reply you reported was kept up",
    decision === "remove"
      ? `An editor removed the reply you reported on "${onRow.title}", under rule ${rule}: ${RULES.find((x) => x.n === rule)?.text ?? ""} Its author can appeal.`
      : `An editor read the reply you reported on "${onRow.title}" and found it does not break a rule.${note ? ` ${note}` : ""}`,
  );
  const n = new Set(decided.map((x) => x.reporterId ?? x.reporterEmail ?? x.id)).size;
  if (decision === "remove") {
    await logActivity({ userId: editor.id, what: `removed a reply by ${name} under rule ${rule}, after ${inWords(n)} ${n === 1 ? "report" : "reports"} as ${reason}. The poster was told why.${note ? ` Note: ${note}` : ""}`, storyId: r.storyId });
    return { ok: true, head: `Removed under rule ${rule}.`, msg: `${name} was told the rule and can appeal.` };
  }
  await logActivity({ userId: editor.id, what: `kept up a reply by ${name} that ${inWords(n)} ${n === 1 ? "member" : "members"} reported as ${reason}.${note ? ` Note: ${note}` : ""}`, storyId: r.storyId });
  return { ok: true, head: "Kept up.", msg: `${n === 1 ? "The reporter was" : n === 2 ? "Both reporters were" : `All ${inWords(n)} reporters were`} told it doesn't break a rule.` };
}

export async function decideOtherReport(editor: Editor, reportId: number, decision: "remove" | "fixed" | "keep", note: string, rule: number | null): Promise<Result> {
  const now = new Date();
  const [x] = await db.select().from(report).where(and(eq(report.id, reportId), isNull(report.replyId), ne(report.reason, HELD_REASON))).limit(1);
  if (!x) return fail("That report is no longer on the Desk.");
  const open = await db
    .select()
    .from(report)
    .where(and(sameTarget(x), eq(report.status, "open"), isNull(report.replyId), ne(report.reason, HELD_REASON)));
  if (!open.length) return fail("Another editor has already decided this report.");
  if (decision === "remove" && !(x.askId || x.askAnswerId)) return fail("Change or remove it where it lives, then mark it dealt with.");
  if (decision === "remove" && !rule) return fail("Choose the rule it breaks.");

  // What was reported, and who posted it (questions and answers in Asks).
  let label = "something you reported";
  let ownerId: string | null = null;
  let where: string | null = x.url && x.url.startsWith("/") ? x.url : null;
  if (x.askId) {
    const [a] = await db.select({ title: ask.title, userId: ask.userId }).from(ask).where(eq(ask.id, x.askId)).limit(1);
    if (!a && decision === "remove") return fail("That question no longer exists.");
    label = a ? `the question "${a.title}"` : "a question";
    ownerId = a?.userId ?? null;
    where = `/asks/${x.askId}`;
  } else if (x.askAnswerId) {
    const [a] = await db.select({ askId: ask.id, title: ask.title, userId: askAnswer.userId }).from(askAnswer).innerJoin(ask, eq(ask.id, askAnswer.askId)).where(eq(askAnswer.id, x.askAnswerId)).limit(1);
    if (!a && decision === "remove") return fail("That answer no longer exists.");
    label = a ? `an answer on "${a.title}"` : "an answer";
    ownerId = a?.userId ?? null;
    where = a ? `/asks/${a.askId}` : null;
  } else if (x.subjectId) {
    const [sj] = await db.select({ name: subject.name, slug: subject.slug, kind: subject.kind }).from(subject).where(eq(subject.id, x.subjectId)).limit(1);
    label = sj ? `the ${sj.kind === "company" ? "company page" : "profile"} of ${sj.name}` : "a page";
    where = sj ? (sj.kind === "company" ? `/companies/${sj.slug}` : `/people/${sj.slug}`) : null;
  } else if (x.url) label = `the page ${x.url}`;

  const status = decision === "remove" ? "removed" : decision === "fixed" ? "fixed" : "kept";
  const decided = await db
    .update(report)
    .set({ status, rule: decision === "remove" ? rule : null, decisionNote: note || null, decidedBy: editor.id, decidedAt: now })
    .where(and(inArray(report.id, open.map((r) => r.id)), eq(report.status, "open")))
    .returning();
  if (!decided.length) return fail("Another editor has already decided this report.");

  if (decision === "remove" && ownerId) {
    const t = x.askId ? "ask" : "answer";
    const id = (x.askId ?? x.askAnswerId)!;
    await notify({
      userId: ownerId,
      kind: "report_outcome",
      key: `removed-${t}:${id}:${now.getTime()}`,
      title: `Your ${t === "ask" ? "question" : "answer"} in Asks was removed under rule ${rule}`,
      body: `${t === "ask" ? label.replace(/^the question/, "Your question") : label.replace(/^an answer/, "Your answer")}. ${ruleNote(rule!, note)} You can appeal, and another editor will look at it.`,
      href: appealHref(t, id),
      data: { reportId: x.id, rule, actions: appealActions(t, id) },
    });
  }
  const headline = decision === "remove" ? "Something you reported was removed" : decision === "fixed" ? "Something you reported was dealt with" : "Something you reported was kept up";
  const told =
    decision === "remove"
      ? `An editor removed ${label} under rule ${rule}: ${RULES.find((r) => r.n === rule)?.text ?? ""} Its author can appeal.`
      : decision === "fixed"
        ? `An editor dealt with your report of ${label}.${note ? ` ${note}` : ""}`
        : `An editor read your report of ${label} and found it doesn't break a rule.${note ? ` ${note}` : ""}`;
  await notify(
    decided.flatMap((r) =>
      r.reporterId
        ? [{ userId: r.reporterId, kind: "report_outcome" as const, key: `report:${r.id}:${now.getTime()}`, title: headline, body: told, href: decision === "remove" ? null : where, data: { reportId: r.id } }]
        : [],
    ),
  );
  await emailReporters(decided, headline, told);
  const n = new Set(decided.map((r) => r.reporterId ?? r.reporterEmail ?? r.id)).size;
  const reason = [...new Set(decided.map((r) => splitReason(r.reason).phrase))].join(" and ");
  await logActivity({
    userId: editor.id,
    what: `${decision === "remove" ? `removed ${label} under rule ${rule}` : decision === "fixed" ? `dealt with ${label}` : `kept up ${label}`}, after ${inWords(n)} ${n === 1 ? "report" : "reports"} as ${reason}.${note ? ` Note: ${note}` : ""}`,
  });
  const reporters = n === 1 ? "The reporter was told." : `All ${inWords(n)} reporters were told.`;
  if (decision === "remove") return { ok: true, head: `Removed under rule ${rule}.`, msg: `Its author was told the rule and can appeal. ${reporters}` };
  return decision === "fixed" ? { ok: true, head: "Dealt with.", msg: reporters } : { ok: true, head: "Kept up.", msg: reporters };
}

export async function decideCorrection(editor: Editor, correctionId: number, decision: "accept" | "decline", note: string): Promise<Result> {
  if (decision === "decline" && !note) return fail("Write the reason first. The member who proposed it reads it.");
  const now = new Date();
  const [c] = await db.select().from(correction).where(eq(correction.id, correctionId)).limit(1);
  if (!c || c.status !== "proposed") return fail("Another editor has already decided this correction.");
  const [s] = await db.select({ id: story.id, title: story.title, slug: story.slug }).from(story).where(eq(story.id, c.storyId)).limit(1);
  if (!s) return fail("That article no longer exists.");
  const p = c.proposedByUserId ? (await getPeople([c.proposedByUserId])).get(c.proposedByUserId) : undefined;
  const name = p?.name ?? c.proposedBy ?? "The member";
  const href = `/articles/${s.slug}#corrections`;

  if (decision === "decline") {
    const [done] = await db
      .update(correction)
      .set({ status: "declined", decisionNote: note, decidedBy: editor.id, decidedAt: now })
      .where(and(eq(correction.id, c.id), eq(correction.status, "proposed")))
      .returning({ id: correction.id });
    if (!done) return fail("Another editor has already decided this correction.");
    if (c.proposedByUserId)
      await notify({
        userId: c.proposedByUserId,
        kind: "report_outcome",
        key: `correction:${c.id}:${now.getTime()}`,
        title: "Your correction was declined",
        body: `On ${s.title}. The editor's reason: ${note}`,
        href,
        data: { correctionId: c.id },
      });
    await logActivity({ userId: editor.id, what: `declined a correction from ${name} on "${s.title}". Reason: ${note}`, storyId: s.id });
    return { ok: true, head: "Declined.", msg: `${name} was told why. The article is unchanged.` };
  }

  const newTitle = c.proposedTitle && c.proposedTitle.trim() !== s.title ? c.proposedTitle.trim() : null;
  const receipt = await db.transaction(async (tx) => {
    const [done] = await tx
      .update(correction)
      .set({ status: "accepted", decidedBy: editor.id, decidedAt: now, decisionNote: newTitle ? `Headline was: ${s.title}` : null, proposedBy: c.proposedBy ?? p?.name ?? null })
      .where(and(eq(correction.id, c.id), eq(correction.status, "proposed")))
      .returning({ id: correction.id });
    if (!done) return "taken" as const;
    if (newTitle) await tx.update(story).set({ title: newTitle, updatedAt: now }).where(eq(story.id, s.id));
    if (!c.proposedByUserId) return null;
    const topic = await articleTopic(s.id);
    if (!topic) return null;
    const [row] = await tx
      .insert(standingReceipt)
      .values({
        userId: c.proposedByUserId,
        topicId: topic.id,
        kind: "correction",
        points: CORRECTION_POINTS,
        correctionId: c.id,
        storyId: s.id,
        why: `Your correction to "${s.title}" was accepted by an editor and logged on the article.`,
      })
      .returning({ id: standingReceipt.id });
    return { id: row.id, topic: topic.name };
  });
  if (receipt === "taken") return fail("Another editor has already decided this correction.");
  if (c.proposedByUserId)
    await notify({
      userId: c.proposedByUserId,
      kind: "standing",
      key: receipt ? `receipt:${receipt.id}` : `correction:${c.id}:${now.getTime()}`,
      title: receipt ? `+${CORRECTION_POINTS} in ${receipt.topic}: your correction was accepted` : "Your correction was accepted",
      body: `On ${newTitle ?? s.title}. It is logged on the article.`,
      href,
      data: { correctionId: c.id, receiptId: receipt?.id ?? null },
    });
  await logActivity({ userId: editor.id, what: `accepted a correction from ${name} on "${s.title}"${newTitle ? `; the headline now reads "${newTitle}"` : ""}.`, storyId: s.id });
  return {
    ok: true,
    head: "Accepted.",
    msg: `${newTitle ? `The headline now says "${newTitle}", the` : "The"} change is logged on the article${c.proposedByUserId ? `, and ${name} earns Standing for it` : ""}.`,
  };
}

export async function decideRole(editor: Editor, id: number, decision: "confirm" | "decline", note: string): Promise<Result> {
  if (decision === "decline" && !note) return fail("Say what would prove it. The member reads it.");
  const now = new Date();
  const [r] = await db
    .update(roleCheck)
    .set({ status: decision === "confirm" ? "confirmed" : "declined", note: note || null, decidedBy: editor.id, decidedAt: now })
    .where(and(eq(roleCheck.id, id), eq(roleCheck.status, "pending")))
    .returning();
  if (!r) return fail("Another editor has already decided this role check.");
  const m = (await getPeople([r.userId])).get(r.userId);
  const name = m?.name ?? "The member";
  await notify({
    userId: r.userId,
    kind: "report_outcome",
    key: `role:${r.id}:${now.getTime()}`,
    title: decision === "confirm" ? `Your role is confirmed: ${r.role}` : `We could not confirm your role: ${r.role}`,
    body:
      decision === "confirm"
        ? `The green tick now shows after your name, with what was checked: ${r.checkedAgainst}, on ${formatShortDate(now)}.`
        : `What would prove it: ${note} If you think this is wrong, you can appeal, and another editor will look at it.`,
    href: decision === "confirm" ? (m?.profileSlug ? `/people/${m.profileSlug}` : null) : appealHref("role", r.id),
    data: { roleCheckId: r.id, ...(decision === "confirm" ? {} : { actions: appealActions("role", r.id, m?.profileSlug ? `/people/${m.profileSlug}` : null) }) },
  });
  if (decision === "confirm") {
    await logActivity({ userId: editor.id, what: `confirmed ${name}, ${r.role}.` });
    return { ok: true, head: "Confirmed.", msg: `The green tick now shows after ${name}'s name, with what was checked and when.` };
  }
  await logActivity({ userId: editor.id, what: `could not confirm ${name}, ${r.role}. ${name} was told what would prove it: ${note}` });
  return { ok: true, head: "Not confirmed.", msg: `${name} was told what would prove it.` };
}

export async function markChecked(editor: Editor, storyId: number): Promise<Result> {
  const now = new Date();
  const [s] = await db
    .update(story)
    .set({ checkedBy: editor.id, checkedAt: now })
    .where(and(eq(story.id, storyId), eq(story.byClaude, true), isNull(story.checkedAt), isNull(story.deletedAt)))
    .returning({ id: story.id, title: story.title });
  if (!s) return fail("Another editor has already checked this post.");
  await logActivity({ userId: editor.id, what: `checked "${s.title}". It now reads AI-drafted, checked by an editor.`, storyId: s.id });
  return { ok: true, head: "Checked.", msg: "The post now reads AI-drafted, checked by an editor." };
}

// ---------------------------------------------------------------------------
// Undo: an editor's own decision, within half an hour. The notices it sent are taken back.
// ---------------------------------------------------------------------------

async function dropNotices(keys: string[]) {
  if (keys.length) await db.delete(notification).where(inArray(notification.key, keys));
}

export type UndoKind = "held" | "report" | "otherReport" | "correction" | "role" | "ai";

export async function undoDecision(editor: Editor, kind: UndoKind, id: number): Promise<Result> {
  const cutoff = recent(new Date());
  const tooLate = fail(`Only your own decisions from the last ${UNDO_MINUTES} minutes can be undone here.`);

  if (kind === "held") {
    const [r] = await db.select().from(reply).where(eq(reply.id, id)).limit(1);
    if (!r || r.status === "held" || r.reviewedBy !== editor.id || !r.reviewedAt || r.reviewedAt <= cutoff) return tooLate;
    await db.update(reply).set({ status: "held", reviewNote: null, reviewedBy: null, reviewedAt: null }).where(eq(reply.id, id));
    await dropNotices([`held:${id}:${r.reviewedAt.getTime()}`, `reply:${id}`]);
    await logActivity({ userId: editor.id, what: "undid a decision on a new member's reply. It is waiting on the Desk again.", storyId: r.storyId });
    return { ok: true, head: "Undone.", msg: "The reply is waiting on the Desk again." };
  }
  if (kind === "report") {
    const rows = await db
      .select()
      .from(report)
      .where(and(eq(report.replyId, id), eq(report.decidedBy, editor.id), gt(report.decidedAt, cutoff), ne(report.status, "open")));
    if (!rows.length) return tooLate;
    const at = rows[0].decidedAt!;
    const group = rows.filter((x) => x.decidedAt?.getTime() === at.getTime());
    await db.update(report).set({ status: "open", rule: null, decisionNote: null, decidedBy: null, decidedAt: null }).where(inArray(report.id, group.map((x) => x.id)));
    const [r] = await db.select().from(reply).where(eq(reply.id, id)).limit(1);
    if (r && r.status === "removed" && r.reviewedAt?.getTime() === at.getTime()) {
      await db.update(reply).set({ status: "published", reviewNote: null, reviewedBy: null, reviewedAt: null }).where(eq(reply.id, id));
    }
    await dropNotices([...group.map((x) => `report:${x.id}:${at.getTime()}`), `removed:${id}:${at.getTime()}`]);
    await logActivity({ userId: editor.id, what: "undid a decision on a reported reply. The reports are open again.", storyId: r?.storyId ?? null });
    return { ok: true, head: "Undone.", msg: "The reports are open again." };
  }
  if (kind === "otherReport") {
    const [x] = await db.select().from(report).where(eq(report.id, id)).limit(1);
    if (!x || x.status === "open" || x.decidedBy !== editor.id || !x.decidedAt || x.decidedAt <= cutoff) return tooLate;
    const at = x.decidedAt;
    const group = await db.select().from(report).where(and(sameTarget(x), eq(report.decidedBy, editor.id), eq(report.decidedAt, at)));
    await db.update(report).set({ status: "open", rule: null, decisionNote: null, decidedBy: null, decidedAt: null }).where(inArray(report.id, group.map((r) => r.id)));
    const t = x.askId ? `removed-ask:${x.askId}` : x.askAnswerId ? `removed-answer:${x.askAnswerId}` : null;
    await dropNotices([...group.map((r) => `report:${r.id}:${at.getTime()}`), ...(t ? [`${t}:${at.getTime()}`] : [])]);
    await logActivity({ userId: editor.id, what: `undid a decision on ${group.length === 1 ? "a report" : `${inWords(group.length)} reports`}. ${group.length === 1 ? "It is" : "They are"} open again.` });
    return { ok: true, head: "Undone.", msg: group.some((r) => !r.reporterId) ? "The reports are open again. A reporter who was signed out has already had the email." : "The reports are open again." };
  }
  if (kind === "correction") {
    const [c] = await db.select().from(correction).where(eq(correction.id, id)).limit(1);
    if (!c || c.status === "proposed" || c.decidedBy !== editor.id || !c.decidedAt || c.decidedAt <= cutoff || !c.proposedByUserId) return tooLate;
    const receipts = await db.select({ id: standingReceipt.id }).from(standingReceipt).where(eq(standingReceipt.correctionId, id));
    await db.transaction(async (tx) => {
      if (c.status === "accepted" && c.decisionNote?.startsWith("Headline was: ")) {
        await tx.update(story).set({ title: c.decisionNote.slice("Headline was: ".length), updatedAt: new Date() }).where(eq(story.id, c.storyId));
      }
      if (receipts.length) await tx.delete(standingReceipt).where(inArray(standingReceipt.id, receipts.map((r) => r.id)));
      await tx.update(correction).set({ status: "proposed", decisionNote: null, decidedBy: null, decidedAt: null }).where(eq(correction.id, id));
    });
    await dropNotices([`correction:${id}:${c.decidedAt.getTime()}`, ...receipts.map((r) => `receipt:${r.id}`)]);
    await logActivity({ userId: editor.id, what: "undid a decision on a correction. It is waiting on the Desk again.", storyId: c.storyId });
    return { ok: true, head: "Undone.", msg: "The correction is waiting on the Desk again." };
  }
  if (kind === "role") {
    const [r] = await db.select().from(roleCheck).where(eq(roleCheck.id, id)).limit(1);
    if (!r || r.status === "pending" || r.decidedBy !== editor.id || !r.decidedAt || r.decidedAt <= cutoff) return tooLate;
    await db.update(roleCheck).set({ status: "pending", note: null, decidedBy: null, decidedAt: null }).where(eq(roleCheck.id, id));
    await dropNotices([`role:${id}:${r.decidedAt.getTime()}`]);
    await logActivity({ userId: editor.id, what: "undid a decision on a role check. It is waiting on the Desk again." });
    return { ok: true, head: "Undone.", msg: "The role check is waiting on the Desk again." };
  }
  const [s] = await db.select().from(story).where(eq(story.id, id)).limit(1);
  if (!s || !s.checkedAt || s.checkedBy !== editor.id || s.checkedAt <= cutoff) return tooLate;
  await db.update(story).set({ checkedBy: null, checkedAt: null }).where(eq(story.id, id));
  await logActivity({ userId: editor.id, what: `undid the check on "${s.title}". It reads AI-drafted again.`, storyId: s.id });
  return { ok: true, head: "Undone.", msg: "The post reads AI-drafted again." };
}

// ---------------------------------------------------------------------------
// Editors on the thread: the Top insight and On the record
// ---------------------------------------------------------------------------

const ON_RECORD_POINTS = 15;

export async function setTopInsight(editor: Editor, replyId: number, on: boolean): Promise<Result> {
  const [r] = await db.select().from(reply).where(eq(reply.id, replyId)).limit(1);
  if (!r || !r.storyId || r.status !== "published") return fail("Only a published reply can be the Top insight.");
  if (r.parentId && on) return fail("Pin a reply from the top of the thread, not one inside another.");
  const now = new Date();
  await db.transaction(async (tx) => {
    // One Top insight per article.
    await tx.update(reply).set({ pinnedBy: null, pinnedAt: null }).where(and(eq(reply.storyId, r.storyId!), isNotNull(reply.pinnedAt)));
    if (on) await tx.update(reply).set({ pinnedBy: editor.id, pinnedAt: now }).where(eq(reply.id, r.id));
  });
  const name = (await getPeople([r.userId])).get(r.userId)?.name ?? "a member";
  const [s] = await db.select({ title: story.title }).from(story).where(eq(story.id, r.storyId)).limit(1);
  await logActivity({ userId: editor.id, what: on ? `pinned a reply by ${name} as the Top insight on "${s?.title}".` : `unpinned the Top insight by ${name} on "${s?.title}".`, storyId: r.storyId });
  return { ok: true, head: on ? "Pinned." : "Unpinned.", msg: on ? "It now shows as the Top insight." : "The article has no Top insight now." };
}

export async function setOnRecord(editor: Editor, replyId: number, on: boolean): Promise<Result> {
  const [r] = await db.select().from(reply).where(eq(reply.id, replyId)).limit(1);
  if (!r || !r.storyId || r.status !== "published") return fail("Only a published reply can be On the record.");
  if (r.userId === editor.id && on) return fail("Leave your own reply for another editor.");
  const [s] = await db.select({ id: story.id, title: story.title, slug: story.slug }).from(story).where(eq(story.id, r.storyId)).limit(1);
  if (!s) return fail("That article no longer exists.");
  const name = (await getPeople([r.userId])).get(r.userId)?.name ?? "a member";
  if (!on) {
    if (!r.onRecordAt) return { ok: true, head: "Done.", msg: "It was not On the record." };
    const receipts = await db
      .select({ id: standingReceipt.id })
      .from(standingReceipt)
      .where(and(eq(standingReceipt.replyId, r.id), eq(standingReceipt.kind, "on_the_record")));
    await db.transaction(async (tx) => {
      await tx.update(reply).set({ onRecordBy: null, onRecordAt: null }).where(eq(reply.id, r.id));
      if (receipts.length) await tx.delete(standingReceipt).where(inArray(standingReceipt.id, receipts.map((x) => x.id)));
    });
    await dropNotices(receipts.map((x) => `receipt:${x.id}`));
    await logActivity({ userId: editor.id, what: `took a reply by ${name} off the record on "${s.title}".`, storyId: s.id });
    return { ok: true, head: "Taken off the record.", msg: `Its ${ON_RECORD_POINTS} Standing is withdrawn.` };
  }
  if (r.onRecordAt) return { ok: true, head: "Done.", msg: "It is already On the record." };
  const now = new Date();
  const topic = await articleTopic(s.id);
  const receiptId = await db.transaction(async (tx) => {
    await tx.update(reply).set({ onRecordBy: editor.id, onRecordAt: now }).where(eq(reply.id, r.id));
    if (!topic) return null;
    const [row] = await tx
      .insert(standingReceipt)
      .values({
        userId: r.userId,
        topicId: topic.id,
        kind: "on_the_record",
        points: ON_RECORD_POINTS,
        replyId: r.id,
        storyId: s.id,
        why: `An editor marked your reply on "${s.title}" On the record.`,
      })
      .returning({ id: standingReceipt.id });
    return row.id;
  });
  await notify({
    userId: r.userId,
    kind: "standing",
    key: receiptId ? `receipt:${receiptId}` : `onrecord:${r.id}:${now.getTime()}`,
    title: `+${ON_RECORD_POINTS}: an editor marked your reply On the record`,
    body: `On ${s.title}.`,
    href: `/articles/${s.slug}#reply-${r.id}`,
    data: { replyId: r.id, receiptId },
  });
  await logActivity({ userId: editor.id, what: `marked a reply by ${name} On the record on "${s.title}".`, storyId: s.id });
  return { ok: true, head: "On the record.", msg: `${name} earns ${ON_RECORD_POINTS} Standing for it.` };
}

// ---------------------------------------------------------------------------
// Appeals (MO-03): a member asks for a removal or a declined role check to be looked at again, by another editor
// if possible. Upheld: the decision stands. Overturned: the content is restored, or the role confirmed.
// ---------------------------------------------------------------------------

export type AppealRef = { t: "reply" | "ask" | "answer" | "role"; id: number };

export type AppealView = {
  kind: "removal" | "standing";
  ref: AppealRef;
  // "Your reply on Drupal 10 reaches end of life next Wednesday".
  what: string;
  quote: string | null;
  // "Removed. Rule 2: Be hard on ideas and easy on people."
  decision: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  href: string | null;
  ownerId: string;
  // Still in the state an appeal can change: removed, or not confirmed.
  appealable: boolean;
};

const REF_COL = { reply: "replyId", ask: "askId", answer: "askAnswerId", role: "roleCheckId" } as const;
const NOUN = { reply: "reply", ask: "question", answer: "answer", role: "role" } as const;

// The latest decision against a question or answer in Asks: a removal under a rule, or a held answer not published.
async function askDecision(col: "askId" | "askAnswerId", id: number) {
  const [r] = await db
    .select()
    .from(report)
    .where(and(eq(report[col], id), isNotNull(report.decidedAt), or(isNotNull(report.rule), eq(report.reason, HELD_REASON)), ne(report.status, "open")))
    .orderBy(desc(report.decidedAt))
    .limit(1);
  return r ?? null;
}

export async function appealView(ref: AppealRef): Promise<AppealView | null> {
  if (ref.t === "reply") {
    const [r] = await db.select().from(reply).where(eq(reply.id, ref.id)).limit(1);
    if (!r) return null;
    const on = (await onFor([r]))(r);
    return {
      kind: "removal",
      ref,
      what: `Your reply on ${on.title}`,
      quote: r.body,
      decision: r.reviewNote ? `Removed. ${r.reviewNote}` : "Removed by an editor under the community rules.",
      decidedBy: r.reviewedBy,
      decidedAt: r.reviewedAt,
      href: on.href ? `${on.href}#reply-${r.id}` : null,
      ownerId: r.userId,
      appealable: r.status === "removed",
    };
  }
  if (ref.t === "ask") {
    const [a] = await db.select().from(ask).where(eq(ask.id, ref.id)).limit(1);
    if (!a) return null;
    const d = await askDecision("askId", a.id);
    return {
      kind: "removal",
      ref,
      what: `Your question in Asks: ${a.title}`,
      quote: a.body || null,
      decision: d?.rule ? `Removed. ${ruleNote(d.rule, d.decisionNote?.startsWith("Overturned on appeal") ? "" : (d.decisionNote ?? ""))}` : "Removed by an editor under the community rules.",
      decidedBy: d?.decidedBy ?? null,
      decidedAt: d?.decidedAt ?? null,
      href: `/asks/${a.id}`,
      ownerId: a.userId,
      appealable: d?.status === "removed",
    };
  }
  if (ref.t === "answer") {
    const [a] = await db
      .select({ id: askAnswer.id, body: askAnswer.body, userId: askAnswer.userId, askId: ask.id, title: ask.title })
      .from(askAnswer)
      .innerJoin(ask, eq(ask.id, askAnswer.askId))
      .where(eq(askAnswer.id, ref.id))
      .limit(1);
    if (!a) return null;
    const d = await askDecision("askAnswerId", a.id);
    const held = d?.reason === HELD_REASON;
    return {
      kind: "removal",
      ref,
      what: `Your answer on ${a.title}`,
      quote: a.body,
      decision: held
        ? `Not published after an editor read it.${d?.decisionNote && !d.decisionNote.startsWith("Overturned on appeal") ? ` Their note: ${d.decisionNote}` : ""}`
        : d?.rule
          ? `Removed. ${ruleNote(d.rule, d.decisionNote?.startsWith("Overturned on appeal") ? "" : (d.decisionNote ?? ""))}`
          : "Removed by an editor under the community rules.",
      decidedBy: d?.decidedBy ?? null,
      decidedAt: d?.decidedAt ?? null,
      href: `/asks/${a.askId}#answer-${a.id}`,
      ownerId: a.userId,
      appealable: d?.status === "removed",
    };
  }
  const [r] = await db.select().from(roleCheck).where(eq(roleCheck.id, ref.id)).limit(1);
  if (!r) return null;
  return {
    kind: "standing",
    ref,
    what: `Your role check: ${r.role}`,
    quote: `Checked against ${r.checkedAgainst}${r.evidenceUrl ? `. Evidence: ${r.evidenceUrl}` : ""}`,
    decision: r.status === "declined" ? `Not confirmed.${r.note ? ` What would prove it: ${r.note}` : ""}` : r.status === "confirmed" ? "Confirmed." : "Waiting for an editor.",
    decidedBy: r.decidedBy,
    decidedAt: r.decidedAt,
    href: null,
    ownerId: r.userId,
    appealable: r.status === "declined",
  };
}

export type AppealResult = { ok: true; id: number } | { ok: false; error: string };

export async function createAppeal(userId: string, ref: AppealRef, text: string): Promise<AppealResult> {
  const view = await appealView(ref);
  if (!view || view.ownerId !== userId) return { ok: false, error: "You can only appeal a decision about your own post or role." };
  const col = REF_COL[ref.t];
  const earlier = await db
    .select({ id: appeal.id, status: appeal.status, createdAt: appeal.createdAt })
    .from(appeal)
    .where(and(eq(appeal.userId, userId), eq(appeal[col], ref.id)))
    .orderBy(desc(appeal.createdAt));
  if (earlier.some((x) => x.status === "open")) return { ok: false, error: "You have already appealed this decision. An editor will look at it." };
  if (!view.appealable) return { ok: false, error: ref.t === "role" ? "This role check is not declined, so there is nothing to appeal." : `This ${NOUN[ref.t]} is not removed, so there is nothing to appeal.` };
  // One appeal per decision. A new decision later can be appealed again.
  if (earlier.some((x) => !view.decidedAt || x.createdAt > view.decidedAt)) return { ok: false, error: "This decision has already been looked at again on appeal." };
  const [row] = await db
    .insert(appeal)
    .values({ userId, kind: view.kind, [col]: ref.id, text })
    .returning({ id: appeal.id });
  return { ok: true, id: row.id };
}

function refOf(a: typeof appeal.$inferSelect): AppealRef | null {
  if (a.replyId) return { t: "reply", id: a.replyId };
  if (a.askId) return { t: "ask", id: a.askId };
  if (a.askAnswerId) return { t: "answer", id: a.askAnswerId };
  if (a.roleCheckId) return { t: "role", id: a.roleCheckId };
  return null;
}

async function names(ids: (string | null)[]) {
  const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const rows = list.length ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, list)) : [];
  return new Map(rows.map((r) => [r.id, r.name]));
}

// A member's own appeals, newest first (/appeals).
export async function myAppeals(userId: string) {
  const rows = await db.select().from(appeal).where(eq(appeal.userId, userId)).orderBy(desc(appeal.createdAt));
  const out = [];
  for (const a of rows) {
    const ref = refOf(a);
    const view = ref ? await appealView(ref) : null;
    if (!view) continue;
    out.push({ id: a.id, createdAt: a.createdAt, text: a.text, status: a.status, decisionNote: a.decisionNote, decidedAt: a.decidedAt, item: view });
  }
  return out;
}

function appealDone(status: "upheld" | "overturned", t: AppealRef["t"], name: string, at: Date): Done {
  if (status === "upheld") return { head: "Upheld.", msg: `The decision stands. ${name} was told why.`, at };
  const back = t === "role" ? "The role is confirmed and the green tick shows." : `The ${NOUN[t]} is back up.`;
  return { head: "Overturned.", msg: `${back} ${name} was told.`, at };
}

async function appealQueue(editorId: string, now: Date): Promise<AppealItem[]> {
  const rows = await db
    .select()
    .from(appeal)
    .where(or(eq(appeal.status, "open"), and(eq(appeal.decidedBy, editorId), gt(appeal.decidedAt, recent(now)))))
    .orderBy(asc(appeal.createdAt));
  if (!rows.length) return [];
  const people = await getPeople(rows.map((r) => r.userId));
  const items: AppealItem[] = [];
  const views = new Map<number, AppealView>();
  for (const a of rows) {
    const ref = refOf(a);
    const v = ref ? await appealView(ref) : null;
    if (v) views.set(a.id, v);
  }
  const deciders = await names([...views.values()].map((v) => v.decidedBy));
  for (const a of rows) {
    const v = views.get(a.id);
    const member = people.get(a.userId);
    if (!v || !member) continue;
    items.push({
      kind: "appeal",
      id: a.id,
      createdAt: a.createdAt,
      member,
      text: a.text,
      item: v,
      firstBy: { id: v.decidedBy, name: v.decidedBy ? (deciders.get(v.decidedBy) ?? "a former editor") : "an editor" },
      done: a.status === "open" ? null : appealDone(a.status, v.ref.t, member.name, a.decidedAt ?? now),
    });
  }
  // Prefer another editor: appeals against someone else's decision come first.
  return items.sort((x, y) => Number(x.firstBy.id === editorId) - Number(y.firstBy.id === editorId));
}

export async function decideAppeal(editor: Editor, appealId: number, decision: "uphold" | "overturn", note: string): Promise<Result> {
  if (!note) return fail("Write the note first. The member reads it.");
  const now = new Date();
  const [a] = await db
    .update(appeal)
    .set({ status: decision === "uphold" ? "upheld" : "overturned", decisionNote: note, decidedBy: editor.id, decidedAt: now })
    .where(and(eq(appeal.id, appealId), eq(appeal.status, "open")))
    .returning();
  if (!a) return fail("Another editor has already decided this appeal.");
  const ref = refOf(a);
  const view = ref ? await appealView(ref) : null;
  const name = (await getPeople([a.userId])).get(a.userId)?.name ?? "The member";
  if (!ref || !view) return { ok: true, ...appealDone(a.status as "upheld" | "overturned", "reply", name, now) };

  if (decision === "overturn") {
    if (ref.t === "reply") {
      await db.update(reply).set({ status: "published", reviewNote: null, updatedAt: now }).where(and(eq(reply.id, ref.id), eq(reply.status, "removed")));
    } else if (ref.t === "ask" || ref.t === "answer") {
      const col = ref.t === "ask" ? report.askId : report.askAnswerId;
      const restored = await db
        .update(report)
        .set({ status: "kept", decisionNote: `Overturned on appeal: ${note}` })
        .where(and(eq(col, ref.id), eq(report.status, "removed")))
        .returning({ reason: report.reason });
      // A held answer that was not published goes out now, so the asker hears about it.
      if (ref.t === "answer" && restored.some((r) => r.reason === HELD_REASON)) await notifyAnswer(ref.id);
    } else {
      await db
        .update(roleCheck)
        .set({ status: "confirmed", note: null, decidedBy: editor.id, decidedAt: now })
        .where(and(eq(roleCheck.id, ref.id), eq(roleCheck.status, "declined")));
    }
  }

  const noun = NOUN[ref.t];
  await notify({
    userId: a.userId,
    kind: "appeal",
    key: `appeal:${a.id}`,
    title:
      decision === "overturn"
        ? ref.t === "role"
          ? "Your appeal succeeded: your role is confirmed"
          : `Your appeal succeeded: your ${noun} is back up`
        : `Your appeal was decided: the decision on your ${noun} stands`,
    body: `${view.what}. Another editor looked at it again. Their note: ${note}`,
    href: `/appeals#appeal-${a.id}`,
    data: { appealId: a.id, actions: [{ label: "See your appeals", href: `/appeals#appeal-${a.id}` }, ...(decision === "overturn" && view.href ? [{ label: "Open", href: view.href }] : [])] },
  });
  await logActivity({
    userId: editor.id,
    what: `${decision === "overturn" ? "overturned" : "upheld"} the decision on ${name}'s ${noun} on appeal (${view.decision}). Note: ${note}`,
  });
  return { ok: true, ...appealDone(decision === "uphold" ? "upheld" : "overturned", ref.t, name, now) };
}

// For the Desk card: "joined today", "joined 3 Dec 2026".
export function joined(at: Date, now: Date) {
  return at.toISOString().slice(0, 10) === now.toISOString().slice(0, 10) ? "joined today" : `joined ${formatShortDate(at)}`;
}

// "Check by 14:58": posts that went live by themselves are checked within the hour.
export function checkBy(publishedAt: Date, now: Date) {
  const by = new Date(publishedAt.getTime() + 60 * 60000);
  return by > now ? `Check by ${formatTime(by).replace(" UTC", "")}` : `Was due ${formatTime(by).replace(" UTC", "")}`;
}


// "Sources the pipeline watches": what Claude reads, and when it last did.
export async function pipelineSources() {
  return db
    .select({ id: schema.claudeSource.id, name: schema.claudeSource.name, lastReadAt: schema.claudeSource.lastReadAt, lastError: schema.claudeSource.lastError })
    .from(schema.claudeSource)
    .where(eq(schema.claudeSource.active, true))
    .orderBy(asc(schema.claudeSource.name));
}
