"use server";
// Desk decisions (App-Desk). Behind the Admin sign-in, checked on the server for every action. Each decision is logged with
// its reason in the activity log, and the member it affects is told.
import { refresh } from "next/cache";
import { z } from "zod";
import { decideAppeal, decideCorrection, decideHeld, decideOtherReport, decideReplyReports, decideRole, markChecked, undoDecision, type Result } from "@/lib/moderation";
import { logActivity } from "@/lib/admin/activity";
import { decideHeldAnswer } from "@/lib/asks";
import { requireAdmin } from "@/lib/admin/session";

export type DecideState = { error?: string; ok?: string; at?: number };

const base = z.object({
  id: z.coerce.number().int().positive(),
  note: z.string().trim().max(600, "Keep the note under 600 characters."),
  rule: z.coerce.number().int().min(1).max(20).optional(),
});

const decisions = {
  held: z.enum(["publish", "send_back", "remove"]),
  report: z.enum(["remove", "keep"]),
  otherReport: z.enum(["remove", "fixed", "keep"]),
  correction: z.enum(["accept", "decline"]),
  role: z.enum(["confirm", "decline"]),
  ai: z.enum(["ok"]),
  appeal: z.enum(["uphold", "overturn"]),
} as const;
type Kind = keyof typeof decisions;
const kinds = Object.keys(decisions) as [Kind, ...Kind[]];

export async function deskDecide(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const editor = await requireAdmin("/admin/desk");
  const kind = z.enum(kinds).safeParse(formData.get("kind"));
  const parsed = base.safeParse({ id: formData.get("id"), note: formData.get("note") ?? "", rule: formData.get("rule") || undefined });
  if (!kind.success || !parsed.success) return { error: parsed.success ? "That item is not on the Desk." : parsed.error.issues[0].message };
  const decision = decisions[kind.data].safeParse(formData.get("decision"));
  if (!decision.success) return { error: "Choose one of the buttons." };
  const { id, note, rule } = parsed.data;
  const who = { id: editor.id, name: editor.name };

  let res: Result;
  switch (kind.data) {
    case "held":
      res = await decideHeld(who, id, decision.data as "publish" | "send_back" | "remove", note, rule ?? null);
      break;
    case "report":
      res = await decideReplyReports(who, id, decision.data as "remove" | "keep", note, rule ?? null);
      break;
    case "otherReport":
      res = await decideOtherReport(who, id, decision.data as "remove" | "fixed" | "keep", note, rule ?? null);
      break;
    case "correction":
      res = await decideCorrection(who, id, decision.data as "accept" | "decline", note);
      break;
    case "role":
      res = await decideRole(who, id, decision.data as "confirm" | "decline", note);
      break;
    case "ai":
      res = await markChecked(who, id);
      break;
    case "appeal":
      res = await decideAppeal(who, id, decision.data as "uphold" | "overturn", note);
      break;
  }
  if (!res.ok) return { error: res.error };
  refresh();
  return { ok: `${res.head} ${res.msg}`, at: Date.now() };
}

export async function deskUndo(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const editor = await requireAdmin("/admin/desk");
  const kind = z.enum(kinds).safeParse(formData.get("kind"));
  const id = z.coerce.number().int().positive().safeParse(formData.get("id"));
  if (!kind.success || !id.success) return { error: "That item is not on the Desk." };
  if (kind.data === "appeal") return { error: "An appeal decision is final. The member has already been told." };
  const res = await undoDecision({ id: editor.id, name: editor.name }, kind.data, id.data);
  if (!res.ok) return { error: res.error };
  refresh();
  return { ok: `${res.head} ${res.msg}`, at: Date.now() };
}

// A new member's held answer in Asks: publish it (the asker is told) or remove it.
const answerDecision = z.object({
  id: z.coerce.number().int().positive(),
  decision: z.enum(["publish", "remove"]),
  note: z.string().trim().max(600).optional(),
});

// The Desk's held-answer form: the same decision, with the result read out.
export async function decideAnswerWithState(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const editor = await requireAdmin("/admin/desk");
  const d = answerDecision.safeParse({ id: formData.get("id"), decision: formData.get("decision"), note: formData.get("note") ?? undefined });
  if (!d.success) return { error: "Choose Publish or Remove. A note can be up to 600 characters." };
  const done = await decideHeldAnswer(d.data.id, d.data.decision, editor.id, d.data.note || undefined);
  if (!done) return { error: "Another editor has already decided this answer." };
  await logActivity({
    userId: editor.id,
    what: d.data.decision === "publish" ? `published a new member's held answer in Asks (answer ${d.data.id}).` : `removed a new member's held answer in Asks (answer ${d.data.id}).${d.data.note ? ` Note: ${d.data.note}` : ""}`,
  });
  refresh();
  return { ok: d.data.decision === "publish" ? "Published. The asker was told." : "Removed. The member was told and can appeal.", at: Date.now() };
}

// Unchanged signature (other pages call it): decides a held answer without returning a state.
export async function decideAnswer(formData: FormData): Promise<void> {
  await decideAnswerWithState({}, formData);
}
