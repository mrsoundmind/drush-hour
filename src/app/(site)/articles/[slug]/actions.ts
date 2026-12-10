"use server";
// The thread under an article (App-Thread). Every write checks who is signed in, on the server.
import { and, count, eq, gt, isNull, lte } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { REPLY_TAGS } from "@/db/schema";
import { setOnRecord, setTopInsight } from "@/lib/moderation";
import { REPLY_MAX, notifyReplyPublished, repliesStartHeld } from "@/lib/thread";
import { requireEditor, requireViewer } from "@/lib/viewer";

const { reply, replyTag, story, correction } = schema;

export type FormState = { error?: string; ok?: string; at?: number };

// A live article: published, its date reached, not in the Bin.
async function liveStory(storyId: number) {
  const [s] = await db
    .select({ id: story.id, slug: story.slug, title: story.title })
    .from(story)
    .where(and(eq(story.id, storyId), eq(story.status, "published"), lte(story.publishedAt, new Date()), isNull(story.deletedAt)))
    .limit(1);
  return s ?? null;
}

// ---------------------------------------------------------------------------
// Post a reply, or a reply to a reply (one level of nesting is shown).
// ---------------------------------------------------------------------------

const replySchema = z.object({
  storyId: z.coerce.number().int().positive(),
  parentId: z.coerce.number().int().positive().optional(),
  body: z.string().trim().min(2, "Write your reply first.").max(REPLY_MAX, `Keep it under ${REPLY_MAX.toLocaleString("en-GB")} characters.`),
});

export async function postReply(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = replySchema.safeParse({
    storyId: formData.get("storyId"),
    parentId: formData.get("parentId") || undefined,
    body: formData.get("body") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const s = await liveStory(d.storyId);
  const viewer = await requireViewer(s ? `/articles/${s.slug}#discussion` : "/");
  if (!s) return { error: "This article is not open for replies." };

  // A light brake on posting: ten replies in ten minutes at most.
  const [recentCount] = await db
    .select({ n: count() })
    .from(reply)
    .where(and(eq(reply.userId, viewer.id), gt(reply.createdAt, new Date(Date.now() - 10 * 60000))));
  if ((recentCount?.n ?? 0) >= 10) return { error: "That is a lot of replies in a few minutes. Wait a little and try again." };

  let parentId: number | null = null;
  if (d.parentId) {
    const [p] = await db.select().from(reply).where(eq(reply.id, d.parentId)).limit(1);
    if (!p || p.storyId !== s.id || p.status !== "published") return { error: "That reply is no longer here, so yours could not be added under it." };
    // One level of nesting: a reply to a nested reply joins the same branch.
    parentId = p.parentId ?? p.id;
  }

  const held = await repliesStartHeld(viewer.id, viewer.role);
  const [row] = await db
    .insert(reply)
    .values({ storyId: s.id, parentId, userId: viewer.id, body: d.body, status: held ? "held" : "published" })
    .returning({ id: reply.id });
  if (!held) {
    // The member the reply answers is the author of the reply they pressed Reply on, even inside a branch.
    let answered: string | undefined;
    if (d.parentId && d.parentId !== parentId) {
      const [p] = await db.select({ userId: reply.userId }).from(reply).where(eq(reply.id, d.parentId)).limit(1);
      answered = p?.userId;
    }
    await notifyReplyPublished(row.id, answered);
  }
  refresh();
  return held
    ? { ok: "Saved. An editor reads a new member's first three replies before they go live. Until then only you can see it.", at: Date.now() }
    : { ok: "Your reply is posted.", at: Date.now() };
}

// ---------------------------------------------------------------------------
// Tags: any of the four, on someone else's published reply (decision 6).
// ---------------------------------------------------------------------------

const tagSchema = z.object({ replyId: z.number().int().positive(), tag: z.enum(REPLY_TAGS), on: z.boolean() });

export async function toggleTag(replyId: number, tag: string, on: boolean): Promise<FormState> {
  const parsed = tagSchema.safeParse({ replyId, tag, on });
  if (!parsed.success) return { error: "That tag is not one of the four." };
  const d = parsed.data;
  const [r] = await db.select({ id: reply.id, userId: reply.userId, status: reply.status, storyId: reply.storyId }).from(reply).where(eq(reply.id, d.replyId)).limit(1);
  const s = r?.storyId ? await liveStory(r.storyId) : null;
  const viewer = await requireViewer(s ? `/articles/${s.slug}#reply-${d.replyId}` : "/");
  if (!r || !s || r.status !== "published") return { error: "This reply cannot be tagged." };
  if (r.userId === viewer.id) return { error: "Tags are for other people's replies." };
  if (d.on) await db.insert(replyTag).values({ replyId: r.id, userId: viewer.id, tag: d.tag }).onConflictDoNothing();
  else await db.delete(replyTag).where(and(eq(replyTag.replyId, r.id), eq(replyTag.userId, viewer.id), eq(replyTag.tag, d.tag)));
  refresh();
  return {};
}

// ---------------------------------------------------------------------------
// Propose a correction (decision 10: the simplest sensible form). Editors decide on the Desk.
// ---------------------------------------------------------------------------

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Give the source as a link that starts with https://");

const correctionSchema = z.object({
  storyId: z.coerce.number().int().positive(),
  text: z.string().trim().min(10, "Say what is wrong and what it should say.").max(1000, "Keep it under 1,000 characters."),
  proposedTitle: z.string().trim().max(160, "Keep the headline under 160 characters."),
  sourceLabel: z.string().trim().max(160),
  sourceUrl: optionalUrl,
});

export async function proposeCorrection(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = correctionSchema.safeParse({
    storyId: formData.get("storyId"),
    text: formData.get("text") ?? "",
    proposedTitle: formData.get("proposedTitle") ?? "",
    sourceLabel: formData.get("sourceLabel") ?? "",
    sourceUrl: formData.get("sourceUrl") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const s = await liveStory(d.storyId);
  const viewer = await requireViewer(s ? `/articles/${s.slug}#corrections` : "/");
  if (!s) return { error: "This article is not open for corrections." };
  const [open] = await db
    .select({ n: count() })
    .from(correction)
    .where(and(eq(correction.storyId, s.id), eq(correction.proposedByUserId, viewer.id), eq(correction.status, "proposed")));
  if ((open?.n ?? 0) >= 3) return { error: "You have three corrections waiting on this article. An editor will get to them first." };
  await db.insert(correction).values({
    storyId: s.id,
    text: d.text,
    status: "proposed",
    proposedBy: viewer.name,
    proposedByUserId: viewer.id,
    proposedTitle: d.proposedTitle && d.proposedTitle !== s.title ? d.proposedTitle : null,
    sourceLabel: d.sourceLabel || (d.sourceUrl ? new URL(d.sourceUrl).hostname : null),
    sourceUrl: d.sourceUrl || null,
  });
  refresh();
  return { ok: "Sent to the editors. They check it against the source, and you hear either way.", at: Date.now() };
}

// ---------------------------------------------------------------------------
// Editors on the thread: Top insight and On the record.
// ---------------------------------------------------------------------------

export async function pinTopInsight(replyId: number, on: boolean): Promise<FormState> {
  const editor = await requireEditor();
  const id = z.number().int().positive().safeParse(replyId);
  if (!id.success) return { error: "That reply is not here." };
  const res = await setTopInsight(editor, id.data, on);
  refresh();
  return res.ok ? { ok: `${res.head} ${res.msg}`, at: Date.now() } : { error: res.error };
}

export async function markOnRecord(replyId: number, on: boolean): Promise<FormState> {
  const editor = await requireEditor();
  const id = z.number().int().positive().safeParse(replyId);
  if (!id.success) return { error: "That reply is not here." };
  const res = await setOnRecord(editor, id.data, on);
  refresh();
  return res.ok ? { ok: `${res.head} ${res.msg}`, at: Date.now() } : { error: res.error };
}
