"use server";
// Admin's article actions. Each one checks the Admin session first, changes one article, logs a plain
// sentence to Activity, and re-renders the page. Undo works only with a token the server signed.
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { after as afterResponse } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import type { StoryStatus } from "@/db/schema";
import { logActivity } from "@/lib/admin/activity";
import { alertFollowers } from "@/lib/security-alerts";
import { adminStatus, MESSAGES, TOPIC_NAMES } from "@/lib/admin/article-status";
import {
  getArticle,
  hasSource,
  isTopicName,
  publishProblem,
  readMinutes,
  setFirstSource,
  setPrimaryTopic,
  storyTitle,
  topicSubjectId,
  uniqueSlug,
} from "@/lib/admin/articles";
import { fromLocalInput, whenUtc } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/admin/session";
import { ARTICLE_KINDS } from "@/lib/article-kinds";
import { makeUndo, readUndo } from "@/lib/admin/undo";
import {
  deleteMediaIfUnused,
  MEDIA_URL,
  mediaExists,
} from "@/lib/admin/uploads";
import { saveTopicCard } from "@/lib/claude/banner";
import { markChecked, undoDecision } from "@/lib/moderation";

const { story, correction } = schema;

export type RowResult =
  { ok: true; toast: string; undo?: string } | { ok: false; error: string };

const GONE =
  "That article is no longer here. It may have been moved to the Bin.";
const idSchema = z.coerce.number().int().positive();

async function liveRow(rawId: unknown) {
  const id = idSchema.safeParse(rawId);
  if (!id.success) return null;
  const [row] = await db
    .select()
    .from(story)
    .where(and(eq(story.id, id.data), isNull(story.deletedAt)))
    .limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// The Articles list
// ---------------------------------------------------------------------------

// The form's messages, said for a button on the list.
const FROM_LIST: Record<string, string> = {
  [MESSAGES.headline]: "Add a headline to publish. Open Edit to add it.",
  [MESSAGES.alt]: "Describe the picture to publish. Open Edit to add it.",
  [MESSAGES.source]: "Add a source link to publish. Open Edit to add it.",
  [MESSAGES.summary]: "Write the summary to publish. Open Edit to add it.",
  [MESSAGES.body]: "Write the article to publish. Open Edit to add it.",
};

export async function publishArticle(rawId: number): Promise<RowResult> {
  return publishRow(await requireAdmin("/admin"), rawId, false);
}

// Admin, Claude, In the pipeline: "Approve and post" a draft Claude wrote. Published, and marked checked by an editor.
export async function approveDraft(rawId: number): Promise<RowResult> {
  return publishRow(await requireAdmin("/admin/claude"), rawId, true);
}

async function publishRow(
  admin: { id: string },
  rawId: number,
  approve: boolean,
): Promise<RowResult> {
  const s = await liveRow(rawId);
  if (!s) return { ok: false, error: GONE };
  const now = new Date();
  if (adminStatus(s, now) === "live")
    return { ok: true, toast: "It is already live." };
  const problem = publishProblem(s, await hasSource(s.id));
  if (problem) return { ok: false, error: FROM_LIST[problem] ?? problem };
  const [after] = await db
    .update(story)
    .set({
      status: "published",
      publishedAt: now,
      updatedAt: now,
      ...(approve ? { checkedBy: admin.id, checkedAt: now } : {}),
    })
    .where(and(eq(story.id, s.id), isNull(story.deletedAt)))
    .returning({ updatedAt: story.updatedAt });
  await logActivity({
    userId: admin.id,
    what:
      s.status === "review"
        ? `reviewed Claude's draft and published "${s.title}".`
        : `published "${s.title}".`,
    storyId: s.id,
  });
  // A security article alerts the people who follow its project. It skips anything else, and never sends twice.
  afterResponse(() =>
    alertFollowers(s.id).catch((error) =>
      console.error(`[admin] security alert for story ${s.id} failed`, error),
    ),
  );
  refresh();
  return {
    ok: true,
    toast: approve
      ? "Approved and posted. It is live on Today and reads AI-drafted, checked by an editor."
      : "Published. It is live on Today and in search.",
    undo: makeUndo({
      kind: "publish",
      id: s.id,
      status: s.status,
      publishedAt: s.publishedAt?.toISOString() ?? null,
      after: after.updatedAt.toISOString(),
      by: admin.id,
      ...(approve && !s.checkedAt ? { clearCheck: true } : {}),
    }),
  };
}

// Admin, Claude, In the pipeline: "Looks right" on a post Claude made by itself. The Desk's own decision (markChecked).
export async function looksRight(rawId: number): Promise<RowResult> {
  const admin = await requireAdmin("/admin/claude");
  const s = await liveRow(rawId);
  if (!s) return { ok: false, error: GONE };
  const res = await markChecked({ id: admin.id, name: admin.name }, s.id);
  if (!res.ok) return { ok: false, error: res.error };
  refresh();
  return {
    ok: true,
    toast: `${res.head} ${res.msg}`,
    undo: makeUndo({
      kind: "check",
      id: s.id,
      status: s.status,
      publishedAt: s.publishedAt?.toISOString() ?? null,
      after: s.updatedAt.toISOString(),
      by: admin.id,
    }),
  };
}

// Admin, Claude, Change picture: keep the picture, use the plain topic card, or use a picture the editor uploaded
// (through /admin/write/image, like the Write form) with its description.
const pictureSchema = z.discriminatedUnion("choice", [
  z.object({ choice: z.literal("current") }),
  z.object({ choice: z.literal("card") }),
  z.object({
    choice: z.literal("upload"),
    imageUrl: z.string().regex(MEDIA_URL, "Choose a picture first."),
    imageAlt: z
      .string()
      .trim()
      .min(
        1,
        "Describe the picture. It is read out to people who can't see it.",
      )
      .max(300, "Keep the description under 300 characters."),
  }),
]);

export async function setPicture(
  rawId: number,
  input: { choice: string; imageUrl?: string; imageAlt?: string },
): Promise<RowResult> {
  const admin = await requireAdmin("/admin/claude");
  const s = await liveRow(rawId);
  if (!s) return { ok: false, error: GONE };
  const parsed = pictureSchema.safeParse({
    ...input,
    imageUrl: input.imageUrl ?? "",
    imageAlt: input.imageAlt ?? "",
  });
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0].message };
  const p = parsed.data;
  if (p.choice === "current")
    return { ok: true, toast: "Kept the current picture." };
  let next: { url: string; alt: string };
  if (p.choice === "card") {
    next = await saveTopicCard(
      (await getArticle(s.id))?.topic ?? KIND_TOPIC[s.kind] ?? "Drupal core",
    );
  } else {
    if (p.imageUrl.endsWith(".svg") || !(await mediaExists(p.imageUrl)))
      return {
        ok: false,
        error: "That picture is no longer here. Choose it again.",
      };
    next = { url: p.imageUrl, alt: p.imageAlt };
  }
  await db
    .update(story)
    .set({ imageUrl: next.url, imageAlt: next.alt, updatedAt: new Date() })
    .where(and(eq(story.id, s.id), isNull(story.deletedAt)));
  if (s.imageUrl && s.imageUrl !== next.url)
    await deleteMediaIfUnused(s.imageUrl, s.id);
  await logActivity({
    userId: admin.id,
    what: `changed the picture on "${s.title}" to ${p.choice === "card" ? "the plain topic card" : "a picture they uploaded"}.`,
    storyId: s.id,
  });
  refresh();
  return {
    ok: true,
    toast:
      p.choice === "card"
        ? "Picture changed to the plain topic card."
        : "Picture changed.",
  };
}

// An article with no topic yet gets the card of the topic its kind belongs to.
const KIND_TOPIC: Record<string, string> = {
  Security: "Security",
  Release: "Drupal core",
  Event: "Events",
  Forecast: "Drupal core",
  Report: "Community",
};

// Live: off the site and back in Drafts. Scheduled: it will not go live.
export async function unpublishArticle(rawId: number): Promise<RowResult> {
  const admin = await requireAdmin("/admin");
  const s = await liveRow(rawId);
  if (!s) return { ok: false, error: GONE };
  const now = new Date();
  const was = adminStatus(s, now);
  if (was !== "live" && was !== "scheduled")
    return { ok: true, toast: "It is not live." };
  const [after] = await db
    .update(story)
    .set({ status: "draft", publishedAt: null, updatedAt: now })
    .where(and(eq(story.id, s.id), isNull(story.deletedAt)))
    .returning({ updatedAt: story.updatedAt });
  await logActivity({
    userId: admin.id,
    what:
      was === "scheduled"
        ? `unscheduled "${s.title}".`
        : `unpublished "${s.title}".`,
    storyId: s.id,
  });
  refresh();
  return {
    ok: true,
    toast:
      was === "scheduled"
        ? "Unscheduled. It is back in Drafts and will not go live."
        : "Unpublished. It is off the site and back in Drafts.",
    undo: makeUndo({
      kind: "unpublish",
      id: s.id,
      status: s.status,
      publishedAt: s.publishedAt?.toISOString() ?? null,
      after: after.updatedAt.toISOString(),
      by: admin.id,
    }),
  };
}

export async function binArticle(rawId: number): Promise<RowResult> {
  const admin = await requireAdmin("/admin");
  const s = await liveRow(rawId);
  if (!s) return { ok: false, error: GONE };
  const now = new Date();
  const [after] = await db
    .update(story)
    .set({ deletedAt: now, deletedBy: admin.id, updatedAt: now })
    .where(and(eq(story.id, s.id), isNull(story.deletedAt)))
    .returning({ updatedAt: story.updatedAt });
  await logActivity({
    userId: admin.id,
    what: `moved "${s.title}" to the Bin.`,
    storyId: s.id,
  });
  refresh();
  return {
    ok: true,
    toast: "Moved to the Bin. You can restore it for 30 days.",
    undo: makeUndo({
      kind: "bin",
      id: s.id,
      status: s.status,
      publishedAt: s.publishedAt?.toISOString() ?? null,
      after: after.updatedAt.toISOString(),
      by: admin.id,
    }),
  };
}

export async function undoChange(token: string): Promise<RowResult> {
  const admin = await requireAdmin("/admin");
  const u = readUndo(token, admin.id);
  if (!u)
    return {
      ok: false,
      error: "Undo has run out. Make the change again by hand.",
    };
  const cur = await storyTitle(u.id);
  if (!cur) return { ok: false, error: GONE };
  if (cur.updatedAt.toISOString() !== u.after)
    return { ok: false, error: "It has changed since, so it was not undone." };
  const now = new Date();
  const publishedAt = u.publishedAt ? new Date(u.publishedAt) : null;
  if (u.kind === "check") {
    const res = await undoDecision(
      { id: admin.id, name: admin.name },
      "ai",
      u.id,
    );
    if (!res.ok) return { ok: false, error: res.error };
    refresh();
    return { ok: true, toast: "Undone. It is waiting for a check again." };
  }
  if (u.kind === "bin") {
    await db
      .update(story)
      .set({ deletedAt: null, deletedBy: null, updatedAt: now })
      .where(and(eq(story.id, u.id), isNotNull(story.deletedAt)));
    await logActivity({
      userId: admin.id,
      what: `restored "${cur.title}" from the Bin.`,
      storyId: u.id,
    });
  } else {
    await db
      .update(story)
      .set({
        status: u.status as StoryStatus,
        publishedAt,
        updatedAt: now,
        ...(u.clearCheck ? { checkedBy: null, checkedAt: null } : {}),
      })
      .where(and(eq(story.id, u.id), isNull(story.deletedAt)));
    const back = adminStatus({ status: u.status, publishedAt }, now);
    const what =
      u.kind === "publish"
        ? `undid publishing "${cur.title}".`
        : back === "scheduled" && publishedAt
          ? `scheduled "${cur.title}" again for ${whenUtc(publishedAt)}.`
          : `published "${cur.title}" again.`;
    await logActivity({ userId: admin.id, what, storyId: u.id });
  }
  refresh();
  return { ok: true, toast: "Undone." };
}

// ---------------------------------------------------------------------------
// The Bin
// ---------------------------------------------------------------------------

export async function restoreArticle(rawId: number): Promise<RowResult> {
  const admin = await requireAdmin("/admin/bin");
  const id = idSchema.safeParse(rawId);
  if (!id.success)
    return { ok: false, error: "That article is not in the Bin." };
  const [s] = await db
    .update(story)
    .set({ deletedAt: null, deletedBy: null, updatedAt: new Date() })
    .where(and(eq(story.id, id.data), isNotNull(story.deletedAt)))
    .returning({
      id: story.id,
      title: story.title,
      status: story.status,
      publishedAt: story.publishedAt,
    });
  if (!s) return { ok: false, error: "That article is not in the Bin." };
  await logActivity({
    userId: admin.id,
    what: `restored "${s.title}" from the Bin.`,
    storyId: s.id,
  });
  refresh();
  const live = adminStatus(s, new Date()) === "live";
  return {
    ok: true,
    toast: live
      ? "Restored. It is back as it was, and live again."
      : "Restored. It is back as it was.",
  };
}

export async function deleteForGood(rawId: number): Promise<RowResult> {
  const admin = await requireAdmin("/admin/bin");
  const id = idSchema.safeParse(rawId);
  if (!id.success)
    return { ok: false, error: "That article is not in the Bin." };
  // Only from the Bin: an article that is not binned cannot be deleted for good.
  const [s] = await db
    .delete(story)
    .where(and(eq(story.id, id.data), isNotNull(story.deletedAt)))
    .returning({ title: story.title, imageUrl: story.imageUrl });
  if (!s) return { ok: false, error: "That article is not in the Bin." };
  await logActivity({
    userId: admin.id,
    what: `deleted "${s.title}" for good.`,
  });
  await deleteMediaIfUnused(s.imageUrl);
  refresh();
  return { ok: true, toast: "Deleted for good." };
}

// ---------------------------------------------------------------------------
// Write and Edit
// ---------------------------------------------------------------------------

export type FormState = { error?: string; field?: string };

const formSchema = z.object({
  id: z.union([z.literal(""), z.coerce.number().int().positive()]),
  version: z.string().max(40),
  intent: z.enum(["publish", "publishNow", "draft", "save"]),
  topic: z.string().trim().max(80),
  title: z.string().trim().max(120, "Keep the headline under 120 characters."),
  summary: z
    .string()
    .trim()
    .max(280, "Keep the summary to two lines, at most 280 characters."),
  body: z
    .string()
    .trim()
    .max(100_000, "The article is too long. Keep it under 100,000 characters."),
  imageUrl: z.string().trim().max(200),
  imageAlt: z
    .string()
    .trim()
    .max(300, "Keep the picture description under 300 characters."),
  sourceUrl: z.string().trim().max(2000, "That source link is too long."),
  goLiveAt: z.string().trim().max(40),
  correction: z.string().max(5),
  correctionText: z
    .string()
    .trim()
    .max(500, "Keep the correction note under 500 characters."),
  kind: z.string().trim().max(30),
  forecastConfidence: z.enum(["", "low", "medium", "high"]),
  forecastDue: z.union([
    z.literal(""),
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date it should be known by."),
  ]),
  forecastOutcome: z.enum(["", "right", "wrong", "partly"]),
  forecastOutcomeNote: z
    .string()
    .trim()
    .max(500, "Keep the outcome note under 500 characters."),
  consentNote: z
    .string()
    .trim()
    .max(200, "Keep the consent line under 200 characters."),
});

const FIELD_OF: Record<string, string> = {
  [MESSAGES.headline]: "title",
  [MESSAGES.alt]: "imageAlt",
  [MESSAGES.source]: "sourceUrl",
  [MESSAGES.summary]: "summary",
  [MESSAGES.body]: "body",
};

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function saveArticle(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const rawId = str(formData, "id");
  const admin = await requireAdmin(
    rawId
      ? `/admin/articles/${encodeURIComponent(rawId)}/edit`
      : "/admin/write",
  );
  const parsed = formSchema.safeParse({
    id: rawId,
    version: str(formData, "version"),
    intent: str(formData, "intent"),
    topic: str(formData, "topic"),
    title: str(formData, "title"),
    summary: str(formData, "summary"),
    body: str(formData, "body").replace(/\r\n?/g, "\n"),
    imageUrl: str(formData, "imageUrl"),
    imageAlt: str(formData, "imageAlt"),
    sourceUrl: str(formData, "sourceUrl"),
    goLiveAt: str(formData, "goLiveAt"),
    correction: str(formData, "correction"),
    correctionText: str(formData, "correctionText"),
    kind: str(formData, "kind"),
    forecastConfidence: str(formData, "forecastConfidence"),
    forecastDue: str(formData, "forecastDue"),
    forecastOutcome: str(formData, "forecastOutcome"),
    forecastOutcomeNote: str(formData, "forecastOutcomeNote"),
    consentNote: str(formData, "consentNote"),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      error:
        issue.path[0] === "intent" || issue.path[0] === "id"
          ? "Something went wrong with the form. Reload the page and try again."
          : issue.message,
      field: String(issue.path[0] ?? ""),
    };
  }
  const d = parsed.data;

  // The checks the board shows, in its order.
  if (!d.title) return { error: MESSAGES.headline, field: "title" };
  if (
    d.imageUrl &&
    (!MEDIA_URL.test(d.imageUrl) || !(await mediaExists(d.imageUrl)))
  ) {
    return {
      error: "The picture could not be found. Add it again.",
      field: "image",
    };
  }
  if (d.imageUrl && !d.imageAlt)
    return { error: MESSAGES.alt, field: "imageAlt" };
  let source: string | null = null;
  if (d.sourceUrl) {
    try {
      const u = new URL(d.sourceUrl);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      source = u.toString();
    } catch {
      return {
        error: "The source link must start with https:// or http://.",
        field: "sourceUrl",
      };
    }
  }

  const existing = d.id ? await getArticle(d.id) : null;
  if (d.id && !existing) return { error: GONE };
  if (existing && d.version !== existing.updatedAt.toISOString()) {
    return {
      error:
        "Someone changed this article after you opened it. Copy your changes, then reload the page.",
    };
  }

  const now = new Date();
  const cur = existing ? adminStatus(existing, now) : null;
  const goLive = d.goLiveAt ? fromLocalInput(d.goLiveAt) : null;
  if (d.goLiveAt && !goLive)
    return {
      error: "Choose a date and a time for Go live at.",
      field: "goLiveAt",
    };

  // Where the article ends up.
  let status: StoryStatus;
  let publishedAt: Date | null;
  let check = false;
  let toast: "published" | "scheduled" | "draft" | "saved" | "corrected";
  const intent = !existing && d.intent === "save" ? "draft" : d.intent;
  if (intent === "draft") {
    status = "draft";
    publishedAt = null;
    toast = "draft";
  } else if (intent === "publish" || intent === "publishNow") {
    check = true;
    status = "published";
    if (intent === "publish" && goLive) {
      if (goLive <= now)
        return {
          error:
            "Choose a time in the future, or leave Go live at empty to publish now.",
          field: "goLiveAt",
        };
      publishedAt = goLive;
      toast = "scheduled";
    } else {
      publishedAt = now;
      toast = "published";
    }
  } else if (cur === "live") {
    check = true;
    status = "published";
    publishedAt = existing!.publishedAt;
    toast = "saved";
  } else if (cur === "scheduled") {
    check = true;
    if (!goLive)
      return {
        error: "Choose when it goes live, or press Publish now.",
        field: "goLiveAt",
      };
    if (goLive <= now)
      return {
        error: "Choose a time in the future, or press Publish now.",
        field: "goLiveAt",
      };
    status = "published";
    publishedAt = goLive;
    toast = "saved";
  } else {
    status = existing!.status;
    publishedAt = existing!.publishedAt;
    toast = "saved";
  }

  if (check) {
    const problem = publishProblem(
      {
        title: d.title,
        summary: d.summary,
        body: d.body,
        imageUrl: d.imageUrl || null,
        imageAlt: d.imageAlt || null,
      },
      Boolean(source),
    );
    if (problem) return { error: problem, field: FIELD_OF[problem] };
  }

  const kind = d.kind || existing?.kind || "Report";
  if (!ARTICLE_KINDS.includes(kind) && kind !== existing?.kind)
    return { error: "Choose a type.", field: "kind" };
  if (kind === "Tribute" && !d.consentNote)
    return {
      error: "Say whose consent this tribute has: family or close colleagues.",
      field: "consentNote",
    };
  if (
    kind === "Forecast" &&
    check &&
    (!d.forecastConfidence || !d.forecastDue)
  ) {
    return {
      error:
        "A forecast needs a confidence and the date it should be known by.",
      field: d.forecastConfidence ? "forecastDue" : "forecastConfidence",
    };
  }
  if (kind === "Forecast" && d.forecastOutcome && !d.forecastOutcomeNote)
    return {
      error: "Say what happened, with a source, when you mark the outcome.",
      field: "forecastOutcomeNote",
    };
  const outcomeChanged =
    kind === "Forecast" &&
    (d.forecastOutcome || null) !== (existing?.forecastOutcome ?? null);

  const correcting = d.correction === "on" && cur === "live";
  if (correcting && !d.correctionText)
    return {
      error: "Say what was corrected. Readers see it on the article.",
      field: "correctionText",
    };

  let topicId: number | null = null;
  if (d.topic && d.topic !== existing?.topic) {
    if (!isTopicName(d.topic))
      return {
        error: `Choose a topic: ${TOPIC_NAMES.join(", ")}.`,
        field: "topic",
      };
    topicId = await topicSubjectId(d.topic);
  }
  if (!existing && !topicId)
    return { error: "Choose a topic.", field: "topic" };

  const values = {
    title: d.title,
    summary: d.summary,
    body: d.body,
    imageUrl: d.imageUrl || null,
    imageAlt: d.imageUrl ? d.imageAlt : null,
    status,
    publishedAt,
    readMinutes: readMinutes(d.body),
    updatedAt: now,
    kind,
    forecastConfidence:
      kind === "Forecast" ? d.forecastConfidence || null : null,
    forecastDue: kind === "Forecast" ? d.forecastDue || null : null,
    forecastOutcome: kind === "Forecast" ? d.forecastOutcome || null : null,
    forecastOutcomeNote:
      kind === "Forecast" && d.forecastOutcome ? d.forecastOutcomeNote : null,
    ...(outcomeChanged
      ? { forecastCheckedAt: d.forecastOutcome ? now : null }
      : {}),
    consentNote: kind === "Tribute" ? d.consentNote : null,
  };

  let id: number;
  if (!existing) {
    id = await db.transaction(async (tx) => {
      const slug = await uniqueSlug(d.title, undefined, tx);
      const [row] = await tx
        .insert(story)
        .values({ ...values, slug, author: admin.name })
        .returning({ id: story.id });
      if (topicId) await setPrimaryTopic(tx, row.id, topicId);
      await setFirstSource(tx, row.id, source);
      return row.id;
    });
  } else {
    id = existing.id;
    // The link stays the same once an article has been public. Until then it follows the headline.
    const neverPublic =
      !existing.publishedAt && existing.status !== "published";
    await db.transaction(async (tx) => {
      const slug =
        neverPublic && d.title !== existing.title
          ? await uniqueSlug(d.title, id, tx)
          : existing.slug;
      await tx
        .update(story)
        .set({ ...values, slug })
        .where(and(eq(story.id, id), isNull(story.deletedAt)));
      if (topicId) await setPrimaryTopic(tx, id, topicId);
      await setFirstSource(tx, id, source);
      if (correcting)
        await tx
          .insert(correction)
          .values({ storyId: id, text: d.correctionText });
    });
    if (existing.imageUrl && existing.imageUrl !== values.imageUrl)
      await deleteMediaIfUnused(existing.imageUrl, id);
  }

  const t = `"${d.title}"`;
  let what: string;
  if (toast === "draft")
    what = existing ? `moved ${t} to Drafts.` : `saved a draft: ${t}.`;
  else if (toast === "scheduled")
    what = `scheduled ${t} for ${whenUtc(publishedAt!)}.`;
  else if (toast === "published")
    what =
      cur === "review"
        ? `reviewed Claude's draft and published ${t}.`
        : `published ${t}.`;
  else if (correcting) {
    what = `corrected ${t}. The correction shows on the article.`;
    toast = "corrected";
  } else if (
    cur === "scheduled" &&
    existing?.publishedAt?.getTime() !== publishedAt?.getTime()
  ) {
    what = `moved ${t} to go live ${whenUtc(publishedAt!)}.`;
  } else what = `edited ${t}.`;
  await logActivity({ userId: admin.id, what, storyId: id });
  if (outcomeChanged) {
    const label =
      d.forecastOutcome === "right"
        ? "right"
        : d.forecastOutcome === "wrong"
          ? "wrong"
          : d.forecastOutcome === "partly"
            ? "partly right"
            : "waiting again";
    await logActivity({
      userId: admin.id,
      what: `marked the forecast ${t} as ${label}.`,
      storyId: id,
    });
  }

  // A security article that is live now alerts the people who follow its project, once (alertedAt). A scheduled one is
  // alerted by the mail tick when it goes live.
  if (status === "published" && publishedAt && publishedAt <= now) {
    afterResponse(() =>
      alertFollowers(id).catch((error) =>
        console.error(`[admin] security alert for story ${id} failed`, error),
      ),
    );
  }
  // Opened from Admin, Claude (In the pipeline): go back there. Only this one fixed place, never an address from the form.
  const back = str(formData, "back") === "claude" ? "/admin/claude" : "/admin";
  redirect(
    toast === "scheduled"
      ? `${back}?toast=scheduled&at=${encodeURIComponent(publishedAt!.toISOString())}`
      : `${back}?toast=${toast}`,
  );
}
