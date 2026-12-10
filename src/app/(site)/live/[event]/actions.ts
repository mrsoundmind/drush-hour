"use server";
// Live rooms (App-Live). Every action checks who is signed in on the server and only changes the member's own rows.
import fs from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { REPLY_TAGS } from "@/db/schema";
import { MEDIA_URL, UPLOAD_DIR } from "@/lib/admin/uploads";
import { holdsNextReply, sessionForWrite, sessionHref } from "@/lib/live";
import { notify } from "@/lib/notify";
import { requireViewer } from "@/lib/viewer";

const { event, eventPresence, reply, replyTag, report, slidePhoto, subject } = schema;

const id = z.coerce.number().int().positive();

// ---------------------------------------------------------------------------
// "Show that I'm here". Only people who choose to are listed; stopping removes the row at once.
// ---------------------------------------------------------------------------

export async function setPresence(eventId: number, on: boolean): Promise<{ error?: string }> {
  const parsed = id.safeParse(eventId);
  if (!parsed.success) return { error: "That event no longer exists." };
  const [ev] = await db
    .select({ id: event.id, slug: subject.slug })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(eq(event.id, parsed.data))
    .limit(1);
  if (!ev) return { error: "That event no longer exists." };
  const viewer = await requireViewer(`/live/${ev.slug}`);
  if (on) {
    await db.insert(eventPresence).values({ eventId: ev.id, userId: viewer.id }).onConflictDoNothing();
  } else {
    await db.delete(eventPresence).where(and(eq(eventPresence.eventId, ev.id), eq(eventPresence.userId, viewer.id)));
  }
  refresh();
  return {};
}

// ---------------------------------------------------------------------------
// Session threads
// ---------------------------------------------------------------------------

const replySchema = z.object({
  sessionId: id,
  parentId: id.optional(),
  body: z.string().trim().min(2, "Write a little more before posting.").max(2000, "Keep a reply under 2,000 characters."),
});

export type ReplyState = { error?: string; ok?: string; at?: number };

export async function postSessionReply(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const parsed = replySchema.safeParse({
    sessionId: formData.get("sessionId"),
    parentId: formData.get("parentId") || undefined,
    body: formData.get("body") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message, at: Date.now() };
  const d = parsed.data;
  const target = await sessionForWrite(d.sessionId);
  if (!target) return { error: "That session no longer exists.", at: Date.now() };
  const viewer = await requireViewer(sessionHref(target.event.slug, d.sessionId));
  if (!target.roomOpen) return { error: "The room is not open yet.", at: Date.now() };
  if (!target.started) return { error: "This thread opens when the session starts.", at: Date.now() };

  let parent: { id: number; userId: string } | null = null;
  if (d.parentId) {
    const [p] = await db
      .select({ id: reply.id, userId: reply.userId, parentId: reply.parentId })
      .from(reply)
      .where(and(eq(reply.id, d.parentId), eq(reply.sessionId, d.sessionId), eq(reply.status, "published")))
      .limit(1);
    // One level of nesting: replies go under a reply, never under a reply to a reply.
    if (!p || p.parentId) return { error: "That reply can no longer be answered.", at: Date.now() };
    parent = p;
  }

  const held = await holdsNextReply(viewer.id, viewer.role);
  const [row] = await db
    .insert(reply)
    .values({ sessionId: d.sessionId, parentId: parent?.id ?? null, userId: viewer.id, body: d.body, status: held ? "held" : "published" })
    .returning({ id: reply.id });

  if (!held && parent && parent.userId !== viewer.id) {
    await notify({
      userId: parent.userId,
      kind: "reply",
      key: `reply:${row.id}`,
      title: `${viewer.name} replied to you in ${target.session.title}`,
      body: d.body.slice(0, 280),
      href: sessionHref(target.event.slug, d.sessionId, row.id),
      data: { replyId: row.id, sessionId: d.sessionId, from: viewer.name },
    });
  }
  refresh();
  return {
    ok: held
      ? "Posted. As a new member, your first three replies wait for an editor before others can see them."
      : "Posted.",
    at: Date.now(),
  };
}

export async function toggleSessionTag(replyId: number, tag: string, on: boolean): Promise<{ error?: string }> {
  const parsed = z.object({ replyId: id, tag: z.enum(REPLY_TAGS) }).safeParse({ replyId, tag });
  if (!parsed.success) return { error: "That tag does not exist." };
  const [r] = await db
    .select({ id: reply.id, userId: reply.userId, sessionId: reply.sessionId, status: reply.status })
    .from(reply)
    .where(eq(reply.id, parsed.data.replyId))
    .limit(1);
  if (!r || !r.sessionId || r.status !== "published") return { error: "That reply is no longer in the thread." };
  const target = await sessionForWrite(r.sessionId);
  const viewer = await requireViewer(target ? sessionHref(target.event.slug, r.sessionId, r.id) : "/live");
  if (r.userId === viewer.id) return { error: "Tags are for what others got from your reply, so you cannot tag your own." };
  if (on) {
    await db.insert(replyTag).values({ replyId: r.id, userId: viewer.id, tag: parsed.data.tag }).onConflictDoNothing();
  } else {
    await db
      .delete(replyTag)
      .where(and(eq(replyTag.replyId, r.id), eq(replyTag.userId, viewer.id), eq(replyTag.tag, parsed.data.tag)));
  }
  refresh();
  return {};
}

// ---------------------------------------------------------------------------
// Slide photos. Adding one goes through ./photos (a route, because a photo can be larger than an action takes).
// ---------------------------------------------------------------------------

async function photoForChange(photoId: number) {
  const [p] = await db
    .select({ id: slidePhoto.id, userId: slidePhoto.userId, url: slidePhoto.imageUrl, sessionId: slidePhoto.sessionId })
    .from(slidePhoto)
    .where(and(eq(slidePhoto.id, photoId), isNull(slidePhoto.removedAt)))
    .limit(1);
  return p ?? null;
}

// The person who added it, or an editor, can take it down. The file goes too.
export async function removeSlidePhoto(photoId: number): Promise<{ error?: string }> {
  const parsed = id.safeParse(photoId);
  if (!parsed.success) return { error: "That photo is already gone." };
  const p = await photoForChange(parsed.data);
  if (!p) return { error: "That photo is already gone." };
  const target = await sessionForWrite(p.sessionId);
  const viewer = await requireViewer(target ? sessionHref(target.event.slug, p.sessionId) : "/live");
  if (p.userId !== viewer.id && viewer.role !== "editor") return { error: "Only the person who added it, or an editor, can remove it." };
  await db.update(slidePhoto).set({ removedAt: new Date() }).where(eq(slidePhoto.id, p.id));
  const m = MEDIA_URL.exec(p.url);
  if (m) await fs.rm(path.join(UPLOAD_DIR, m[1]), { force: true });
  refresh();
  return {};
}

export async function reportSlidePhoto(photoId: number): Promise<{ error?: string; ok?: string }> {
  const parsed = id.safeParse(photoId);
  if (!parsed.success) return { error: "That photo is already gone." };
  const p = await photoForChange(parsed.data);
  if (!p) return { error: "That photo is already gone." };
  const target = await sessionForWrite(p.sessionId);
  const viewer = await requireViewer(target ? sessionHref(target.event.slug, p.sessionId) : "/live");
  await db.insert(report).values({ reporterId: viewer.id, url: p.url, reason: "not a slide, or shows people" });
  return { ok: "Thank you. An editor will look at it." };
}
