"use server";
// Joining (Onboarding-1 to -3), the first-visit tour, and Today's own writes (closing the top card, tagging a
// Top insight). Every action checks the signed-in member on the server and changes only that member's rows.
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { REPLY_TAGS } from "@/db/schema";
import { applyReferral, ensureProfile } from "@/lib/profiles";
import { getOnboardingSubjects } from "@/lib/today";
import { requireViewer } from "@/lib/viewer";
import { clearReached, markReached } from "@/lib/welcome-progress";

const { user, follow, dismissal, reply, replyTag, story } = schema;

// `from` (the article a member joined from) and `next` ride along in the URL from step to step.
const carry = z.object({
  from: z
    .string()
    .regex(/^[a-z0-9-]{1,200}$/)
    .optional()
    .catch(undefined),
  next: z
    .string()
    .regex(/^\/(?![/\\])[^\s\\]{0,300}$/)
    .optional()
    .catch(undefined),
});

function stepUrl(step: number, formData: FormData) {
  const c = carry.parse({ from: formData.get("from") ?? undefined, next: formData.get("next") ?? undefined });
  const q = new URLSearchParams({ step: String(step) });
  if (c.from) q.set("from", c.from);
  if (c.next) q.set("next", c.next);
  return `/welcome?${q}`;
}

// ---------------------------------------------------------------------------
// Step 1: your name
// ---------------------------------------------------------------------------

export type NameState = { error?: string };

const nameSchema = z.string().trim().min(1, "Please add your name.").max(80, "Keep your name under 80 characters.");

export async function saveName(_prev: NameState, formData: FormData): Promise<NameState> {
  const viewer = await requireViewer("/welcome?step=1");
  const parsed = nameSchema.safeParse(formData.get("name") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.update(user).set({ name: parsed.data, updatedAt: new Date() }).where(eq(user.id, viewer.id));
  await markReached(viewer.id, 2);
  redirect(stepUrl(2, formData));
}

// ---------------------------------------------------------------------------
// Step 2: what you follow. Replaces the member's follows among the eighteen subjects on the step, and leaves
// every other follow (people, companies, versions, events) as it was.
// ---------------------------------------------------------------------------

export async function saveFollows(formData: FormData) {
  const viewer = await requireViewer("/welcome?step=2");
  const ids = z.array(z.coerce.number().int().positive()).max(40).safeParse(formData.getAll("pick"));
  const { topics, projects } = await getOnboardingSubjects();
  const offered = [...topics, ...projects].map((s) => s.id);
  const picked = [...new Set(ids.success ? ids.data : [])].filter((id) => offered.includes(id));
  await db.transaction(async (tx) => {
    await tx.delete(follow).where(and(eq(follow.userId, viewer.id), inArray(follow.subjectId, offered)));
    if (picked.length) await tx.insert(follow).values(picked.map((subjectId) => ({ userId: viewer.id, subjectId }))).onConflictDoNothing();
  });
  await markReached(viewer.id, 3);
  redirect(stepUrl(3, formData));
}

// ---------------------------------------------------------------------------
// Step 3: emails, then "Go to today's edition". Both emails are opt-in (decision 4).
// ---------------------------------------------------------------------------

export async function finishOnboarding(formData: FormData) {
  const viewer = await requireViewer("/welcome?step=3");
  const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, viewer.id)).limit(1);
  // A profile needs a name: someone who jumped straight to the last step goes back to add one.
  if (!me?.name.trim()) redirect(stepUrl(1, formData));
  const now = new Date();
  await db
    .update(user)
    .set({ emailMorning: formData.get("morning") === "on", emailWeekly: formData.get("weekly") === "on", updatedAt: now })
    .where(eq(user.id, viewer.id));
  // Set once: finishing again (Back from Today, say) keeps the first date.
  await db.update(user).set({ onboardedAt: now }).where(and(eq(user.id, viewer.id), isNull(user.onboardedAt)));
  // Every member gets a person subject (a profile others can follow), named as they just chose.
  await ensureProfile(viewer.id);
  // If they joined from someone's Standing card, note who referred them (never themselves; set once).
  await applyReferral(viewer.id);
  await clearReached();
  redirect("/");
}

// ---------------------------------------------------------------------------
// The tour: Finish, Skip tour and Escape all mark it done. Back and Next never save.
// ---------------------------------------------------------------------------

export async function markTourDone() {
  const viewer = await requireViewer("/");
  await db.update(user).set({ tourDoneAt: new Date() }).where(and(eq(user.id, viewer.id), isNull(user.tourDoneAt)));
  refresh();
}

// ---------------------------------------------------------------------------
// Today's top card: "Close this card" and "Undo". Keys: "recap:2026-11", "honours:2026".
// ---------------------------------------------------------------------------

const cardKey = z.string().regex(/^(recap:\d{4}-\d{2}|honours:\d{4})$/);

export async function closeTopCard(key: string, closed: boolean) {
  const viewer = await requireViewer("/");
  const parsed = cardKey.safeParse(key);
  if (!parsed.success || typeof closed !== "boolean") return;
  if (closed) {
    await db.insert(dismissal).values({ userId: viewer.id, key: parsed.data }).onConflictDoNothing();
  } else {
    await db.delete(dismissal).where(and(eq(dismissal.userId, viewer.id), eq(dismissal.key, parsed.data)));
  }
  refresh();
}

// ---------------------------------------------------------------------------
// Tagging a Top insight on Today. A member may press any of the four tags (decision 6), never on their own reply.
// ---------------------------------------------------------------------------

const tagInput = z.object({ replyId: z.number().int().positive(), tag: z.enum(REPLY_TAGS), on: z.boolean() });

export async function tagInsight(replyId: number, tag: string, on: boolean): Promise<{ error?: string }> {
  const viewer = await requireViewer("/");
  const parsed = tagInput.safeParse({ replyId, tag, on });
  if (!parsed.success) return { error: "That tag could not be saved." };
  const d = parsed.data;
  const [row] = await db
    .select({ userId: reply.userId })
    .from(reply)
    .innerJoin(story, eq(story.id, reply.storyId))
    .where(and(eq(reply.id, d.replyId), eq(reply.status, "published"), isNotNull(reply.pinnedAt), isNull(story.deletedAt)))
    .limit(1);
  if (!row) return { error: "That insight is no longer on Today." };
  if (row.userId === viewer.id) return { error: "You cannot tag your own reply." };
  if (d.on) {
    await db.insert(replyTag).values({ replyId: d.replyId, userId: viewer.id, tag: d.tag }).onConflictDoNothing();
  } else {
    await db.delete(replyTag).where(and(eq(replyTag.replyId, d.replyId), eq(replyTag.userId, viewer.id), eq(replyTag.tag, d.tag)));
  }
  refresh();
  return {};
}
