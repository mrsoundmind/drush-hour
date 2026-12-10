"use server";
// Asks (App-Asks). Every action checks who is signed in on the server, and checks ownership itself:
// ids from the browser are never trusted.
import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { ASK_TOPICS, decideHeldAnswer, holdAnswer, notifyAnswer, setVote, shouldHoldAnswer, topicIdFor, answerVisibleToAll } from "@/lib/asks";
import { awardSolution } from "@/lib/standing";
import { requireEditor, requireViewer } from "@/lib/viewer";

const { ask, askAnswer, askVote, answerVote, askSave, report } = schema;

const id = z.coerce.number().int().positive();

async function visibleAsk(askId: number) {
  const [row] = await db.select().from(ask).where(eq(ask.id, askId)).limit(1);
  if (!row) return null;
  const [removed] = await db
    .select({ id: report.id })
    .from(report)
    .where(and(eq(report.askId, askId), eq(report.status, "removed")))
    .limit(1);
  return removed ? null : row;
}

// ---------------------------------------------------------------------------
// Ask a question
// ---------------------------------------------------------------------------

const askSchema = z.object({
  title: z.string().trim().min(1, "Add a title for your question.").max(200, "Keep the title under 200 characters."),
  body: z.string().trim().max(5000, "Keep the details under 5,000 characters."),
  topic: z.enum(ASK_TOPICS.map((t) => t.slug) as [string, ...string[]], { error: "Pick a topic." }),
});

export type AskFormState = { error?: string; field?: "title" | "body" | "topic" };

export async function createAsk(_prev: AskFormState, formData: FormData): Promise<AskFormState> {
  const viewer = await requireViewer("/asks?ask=1");
  const parsed = askSchema.safeParse({
    title: formData.get("title") ?? "",
    body: formData.get("body") ?? "",
    topic: formData.get("topic") ?? "",
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.message, field: issue.path[0] as AskFormState["field"] };
  }
  const topicId = await topicIdFor(parsed.data.topic);
  if (!topicId) return { error: "Pick a topic.", field: "topic" };
  const [row] = await db
    .insert(ask)
    .values({ userId: viewer.id, title: parsed.data.title, body: parsed.data.body, topicId })
    .returning({ id: ask.id });
  // As on the board, the asker's own vote starts at 1. They can take it back.
  await db.insert(askVote).values({ askId: row.id, userId: viewer.id, value: 1 }).onConflictDoNothing();
  redirect(`/asks/${row.id}?posted=1`);
}

// ---------------------------------------------------------------------------
// Answer
// ---------------------------------------------------------------------------

const answerSchema = z.object({
  askId: id,
  body: z.string().trim().min(1, "Write your answer first.").max(5000, "Keep the answer under 5,000 characters."),
});

export type AnswerFormState = { error?: string; done?: string; held?: boolean; n?: number };

export async function postAnswer(prev: AnswerFormState, formData: FormData): Promise<AnswerFormState> {
  const askId = id.safeParse(formData.get("askId"));
  const viewer = await requireViewer(askId.success ? `/asks/${askId.data}` : "/asks");
  const parsed = answerSchema.safeParse({ askId: formData.get("askId"), body: formData.get("body") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, n: (prev.n ?? 0) + 1 };
  const target = await visibleAsk(parsed.data.askId);
  if (!target) return { error: "That question is no longer here.", n: (prev.n ?? 0) + 1 };

  const held = await shouldHoldAnswer(viewer.id);
  const [row] = await db
    .insert(askAnswer)
    .values({ askId: target.id, userId: viewer.id, body: parsed.data.body })
    .returning({ id: askAnswer.id });
  if (held) await holdAnswer(row.id);
  await db.insert(answerVote).values({ answerId: row.id, userId: viewer.id, value: 1 }).onConflictDoNothing();
  if (!held) await notifyAnswer(row.id);
  refresh();
  return held
    ? { done: "Your answer is waiting for a moderator. A moderator reads a new member's first three answers before they go live.", held: true, n: (prev.n ?? 0) + 1 }
    : { done: "Your answer is posted.", n: (prev.n ?? 0) + 1 };
}

// ---------------------------------------------------------------------------
// Votes and Save
// ---------------------------------------------------------------------------

const voteSchema = z.object({ kind: z.enum(["ask", "answer"]), id, value: z.union([z.literal(1), z.literal(-1)]) });

export async function vote(kind: "ask" | "answer", targetId: number, value: 1 | -1) {
  const parsed = voteSchema.safeParse({ kind, id: targetId, value });
  if (!parsed.success) return;
  const viewer = await requireViewer("/asks");
  if (parsed.data.kind === "ask") {
    if (!(await visibleAsk(parsed.data.id))) return;
  } else {
    const a = await answerVisibleToAll(parsed.data.id);
    if (!a || (a.hidden && a.userId !== viewer.id)) return;
  }
  await setVote(parsed.data.kind, parsed.data.id, viewer.id, parsed.data.value);
  refresh();
}

export async function toggleSave(askId: number, on: boolean) {
  const parsed = id.safeParse(askId);
  if (!parsed.success) return;
  const viewer = await requireViewer(`/asks/${parsed.data}`);
  if (!(await visibleAsk(parsed.data))) return;
  if (on) await db.insert(askSave).values({ askId: parsed.data, userId: viewer.id }).onConflictDoNothing();
  else await db.delete(askSave).where(and(eq(askSave.askId, parsed.data), eq(askSave.userId, viewer.id)));
  refresh();
}

// ---------------------------------------------------------------------------
// Mark as solution: the asker only, once. Moves the question to Closed and earns the answer's author 20 Standing.
// ---------------------------------------------------------------------------

export type SolutionState = { error?: string };

export async function markSolution(askId: number, answerId: number): Promise<SolutionState> {
  const a = id.safeParse(askId);
  const b = id.safeParse(answerId);
  if (!a.success || !b.success) return { error: "That answer is no longer here." };
  const viewer = await requireViewer(`/asks/${a.data}`);
  const target = await visibleAsk(a.data);
  if (!target) return { error: "That question is no longer here." };
  if (target.userId !== viewer.id) return { error: "Only the person who asked can mark the solution." };
  if (target.solutionAnswerId) return { error: "This question already has a solution." };
  const answer = await answerVisibleToAll(b.data);
  if (!answer || answer.askId !== target.id || answer.hidden) return { error: "That answer is no longer here." };

  // Only if no solution was set meanwhile: a solution is marked once.
  const [done] = await db
    .update(ask)
    .set({ solutionAnswerId: answer.id })
    .where(and(eq(ask.id, target.id), eq(ask.userId, viewer.id), isNull(ask.solutionAnswerId)))
    .returning({ id: ask.id });
  if (!done) return { error: "This question already has a solution." };
  await awardSolution(target.id);
  refresh();
  return {};
}

// ---------------------------------------------------------------------------
// Report a question or an answer. Reporters stay anonymous to the poster.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Editors: publish or remove a held answer (also on the Desk, through decideHeldAnswer).
// ---------------------------------------------------------------------------

export async function decideHeld(answerId: number, decision: "publish" | "remove") {
  const editor = await requireEditor();
  const parsed = id.safeParse(answerId);
  if (!parsed.success || (decision !== "publish" && decision !== "remove")) return;
  await decideHeldAnswer(parsed.data, decision, editor.id);
  refresh();
}
