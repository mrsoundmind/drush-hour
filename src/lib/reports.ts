// Reports from members (MO-01): a reply, an Asks question or answer, a profile, a company page, or any url
// (including illegal content). Every report goes to the Desk's Reports queue, and an editor decides.
// Reporters stay anonymous to the poster. Signed out, the pages show "Sign in to report" instead.
import "server-only";
import { and, eq, isNull, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { REPORT_REASONS, joinReason, type ReportReason, type ReportTarget } from "@/components/report/reasons";

const { report, reply, ask, askAnswer, subject, story, eventSession } = schema;

export type ReportResult = { ok: string } | { error: string };

const WHAT: Record<ReportTarget["kind"], string> = {
  reply: "reply",
  ask: "question",
  answer: "answer",
  profile: "profile",
  company: "company page",
  url: "page",
};

type Where = { col: "replyId" | "askId" | "askAnswerId" | "subjectId" | "url"; value: number | string; ownerId: string | null };

async function locate(target: ReportTarget): Promise<Where | { error: string }> {
  const gone = { error: `This ${WHAT[target.kind]} is no longer here.` };
  switch (target.kind) {
    case "reply": {
      if (!target.id) return gone;
      const [r] = await db
        .select({ id: reply.id, userId: reply.userId, status: reply.status, storyId: reply.storyId, sessionId: reply.sessionId })
        .from(reply)
        .where(eq(reply.id, target.id))
        .limit(1);
      if (!r || r.status !== "published") return gone;
      if (r.storyId) {
        const [s] = await db
          .select({ id: story.id })
          .from(story)
          .where(and(eq(story.id, r.storyId), eq(story.status, "published"), lte(story.publishedAt, new Date()), isNull(story.deletedAt)))
          .limit(1);
        if (!s) return gone;
      } else if (r.sessionId) {
        const [s] = await db.select({ id: eventSession.id }).from(eventSession).where(eq(eventSession.id, r.sessionId)).limit(1);
        if (!s) return gone;
      }
      return { col: "replyId", value: r.id, ownerId: r.userId };
    }
    case "ask": {
      if (!target.id) return gone;
      const [a] = await db.select({ id: ask.id, userId: ask.userId }).from(ask).where(eq(ask.id, target.id)).limit(1);
      return a ? { col: "askId", value: a.id, ownerId: a.userId } : gone;
    }
    case "answer": {
      if (!target.id) return gone;
      const [a] = await db.select({ id: askAnswer.id, userId: askAnswer.userId }).from(askAnswer).where(eq(askAnswer.id, target.id)).limit(1);
      return a ? { col: "askAnswerId", value: a.id, ownerId: a.userId } : gone;
    }
    case "profile":
    case "company": {
      if (!target.id) return gone;
      const [s] = await db.select({ id: subject.id, kind: subject.kind, userId: subject.userId }).from(subject).where(eq(subject.id, target.id)).limit(1);
      if (!s || s.kind !== (target.kind === "profile" ? "person" : "company")) return gone;
      return { col: "subjectId", value: s.id, ownerId: target.kind === "profile" ? s.userId : null };
    }
    case "url": {
      const url = target.url?.trim();
      if (!url) return { error: "Add the link to the page." };
      return { col: "url", value: url, ownerId: null };
    }
  }
}

export async function fileReport(input: { target: ReportTarget; reason: ReportReason; note?: string | null; reporter: { id: string } }): Promise<ReportResult> {
  const where = await locate(input.target);
  if ("error" in where) return where;
  const what = WHAT[input.target.kind];
  if (where.ownerId === input.reporter.id)
    return { error: `This is your own ${what}, so you cannot report it. If you need it taken down, report it from the form at /report with its link.` };

  const [already] = await db
    .select({ id: report.id })
    .from(report)
    .where(and(eq(report[where.col], where.value as never), eq(report.reporterId, input.reporter.id), eq(report.status, "open")))
    .limit(1);
  if (already) return { ok: `You have already reported this ${what}. An editor will look at it.` };

  const phrase = REPORT_REASONS.find((r) => r.value === input.reason)!.phrase;
  await db.insert(report).values({ reporterId: input.reporter.id, [where.col]: where.value, reason: joinReason(phrase, input.note) });
  return {
    ok:
      input.target.kind === "url"
        ? "Sent to the editors. They read every report and will tell you what they decided."
        : "Sent to the editors. The person who posted it will not see who reported it.",
  };
}
