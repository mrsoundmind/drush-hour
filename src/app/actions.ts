"use server";
// Every mutation checks who is signed in on the server. The Desk actions also check the editor role.
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { askArchive } from "@/lib/archive";
import { addDays, isLocked, utcDate } from "@/lib/dates";
import { HEADLINE_MAX, LINE_MAX, MAX_BID_CENTS, MIN_BID_CENTS, formatUsd, logoAllowed, rejectBid, submitBid } from "@/lib/sponsor";
import { requireAdmin } from "@/lib/admin/session";
import { requireViewer } from "@/lib/viewer";

const { follow, archiveQuestion, edition, editionItem, story, storySubject, storySource, subject } = schema;

// ---------------------------------------------------------------------------
// Follows (MD-01)
// ---------------------------------------------------------------------------

export async function setFollow(subjectId: number, on: boolean) {
  const viewer = await requireViewer("/follows");
  if (on) {
    await db.insert(follow).values({ userId: viewer.id, subjectId }).onConflictDoNothing();
  } else {
    await db.delete(follow).where(and(eq(follow.userId, viewer.id), eq(follow.subjectId, subjectId)));
  }
  refresh();
}

// ---------------------------------------------------------------------------
// Search, formerly Ask the archive (AA-01 to AA-04)
// ---------------------------------------------------------------------------

const askSchema = z.object({
  question: z.string().trim().min(3, "Type at least three characters.").max(300, "Keep it under 300 characters."),
});

export type AskState = { error?: string };

export async function ask(_prev: AskState, formData: FormData): Promise<AskState> {
  const viewer = await requireViewer("/search");
  const parsed = askSchema.safeParse({ question: formData.get("question") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const result = await askArchive(parsed.data.question);
  const [row] = await db
    .insert(archiveQuestion)
    .values({
      userId: viewer.id,
      question: parsed.data.question,
      covered: result.covered,
      answer: result.answer ?? {
        parts: [],
        sources: result.near,
        method: "none",
      },
    })
    .returning({ id: archiveQuestion.id });
  redirect(`/search?q=${row.id}`);
}

// ---------------------------------------------------------------------------
// Desk: tomorrow's edition (MD-02, screen 13)
// ---------------------------------------------------------------------------

const editionSchema = z.object({
  editionId: z.coerce.number().int().positive(),
  title: z.string().trim().max(120),
  intro: z.string().trim().max(400),
  lead: z.coerce.number().int().positive().optional(),
  picks: z.array(z.coerce.number().int().positive()).max(6, "Six picks at most, so the edition stays short."),
  thisDay: z.coerce.number().int().positive().optional(),
  intent: z.enum(["save", "publish", "unpublish"]),
});

export type DeskState = { error?: string; saved?: string };

export async function saveEdition(_prev: DeskState, formData: FormData): Promise<DeskState> {
  const editor = await requireAdmin("/admin/desk");
  const parsed = editionSchema.safeParse({
    editionId: formData.get("editionId"),
    title: formData.get("title") ?? "",
    intro: formData.get("intro") ?? "",
    lead: formData.get("lead") || undefined,
    picks: formData.getAll("picks"),
    thisDay: formData.get("thisDay") || undefined,
    intent: formData.get("intent"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const [ed] = await db.select().from(edition).where(eq(edition.id, d.editionId)).limit(1);
  if (!ed) return { error: "That edition no longer exists." };
  // Only tomorrow's edition is edited here, and only until it locks at 06:30 UTC.
  if (ed.date !== addDays(utcDate(), 1)) return { error: "Only tomorrow's edition can be changed from the Desk." };
  if (isLocked(ed.date))
    return {
      error: "This edition has locked. Changes after 06:30 UTC need the Editor-in-Chief.",
    };

  const picks = d.picks.filter((id) => id !== d.lead && id !== d.thisDay);
  const ids = [d.lead, ...picks, d.thisDay].filter((x): x is number => typeof x === "number");
  if (ids.length) {
    const found = await db.select({ id: story.id, status: story.status }).from(story).where(inArray(story.id, ids));
    if (found.length !== new Set(ids).size) return { error: "One of the chosen articles no longer exists." };
    if (d.intent === "publish" && found.some((s) => s.status === "draft")) {
      return {
        error: "A draft cannot run. Mark it ready or publish it first.",
      };
    }
  }
  if (d.intent === "publish") {
    if (!d.lead) return { error: "Pick the lead before publishing." };
    if (!d.title) return { error: "Give the edition a title before publishing." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(edition)
      .set({
        title: d.title,
        intro: d.intro,
        updatedBy: editor.id,
        updatedAt: new Date(),
        ...(d.intent === "publish" ? { status: "published" as const, publishedAt: new Date() } : {}),
        ...(d.intent === "unpublish" ? { status: "draft" as const, publishedAt: null } : {}),
      })
      .where(eq(edition.id, ed.id));
    // The form sets the lead, the picks and This day. "From the rooms" is not on the form, so it stays, unless the editor
    // has now put that article in one of the form's slots (an article runs once per edition).
    await tx
      .delete(editionItem)
      .where(
        and(
          eq(editionItem.editionId, ed.id),
          ids.length ? or(ne(editionItem.slot, "from_rooms"), inArray(editionItem.storyId, ids)) : ne(editionItem.slot, "from_rooms"),
        ),
      );
    const rows = [
      ...(d.lead
        ? [
            {
              editionId: ed.id,
              storyId: d.lead,
              slot: "lead" as const,
              position: 0,
            },
          ]
        : []),
      ...picks.map((storyId, i) => ({
        editionId: ed.id,
        storyId,
        slot: "pick" as const,
        position: i + 1,
      })),
      ...(d.thisDay
        ? [
            {
              editionId: ed.id,
              storyId: d.thisDay,
              slot: "this_day" as const,
              position: picks.length + 1,
            },
          ]
        : []),
    ];
    if (rows.length) await tx.insert(editionItem).values(rows);
  });

  // Stories that run in a published edition are published with it.
  if (d.intent === "publish") {
    await db
      .update(story)
      .set({
        status: "published",
        publishedAt: new Date(`${ed.date}T06:30:00Z`),
        updatedAt: new Date(),
      })
      .where(and(inArray(story.id, ids), eq(story.status, "ready")));
  }

  refresh();
  return {
    saved:
      d.intent === "publish"
        ? "Published. It goes out at 07:00 UTC."
        : d.intent === "unpublish"
          ? "Back to draft. It will not go out until it is published again."
          : "Saved as a draft.",
  };
}

// ---------------------------------------------------------------------------
// Desk: writing a story. Drush Hour starts with no archive, so steady, sourced news comes first.
// ---------------------------------------------------------------------------

const storySchema = z.object({
  title: z.string().trim().min(10, "Write a headline of at least ten characters.").max(120),
  summary: z.string().trim().min(20, "Write a two-line summary.").max(280, "Keep the summary to two lines."),
  body: z.string().trim().min(40, "Write the article."),
  kind: z.enum(["Report", "Explainer", "Follow-up", "Tutorial", "Security advisory"]),
  author: z.string().trim().min(2).max(80),
  subjects: z.array(z.string()).min(1, "Tag at least one topic, so it reaches people who follow it."),
  sources: z.string().trim(),
  status: z.enum(["draft", "ready", "published"]),
});

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function parseSources(text: string) {
  const out: { label: string; url: string }[] = [];
  for (const line of text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)) {
    const [label, url] = line.includes("|") ? line.split("|").map((p) => p.trim()) : [line, line];
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
      out.push({ label: label || u.hostname, url: u.toString() });
    } catch {
      return {
        error: `"${line}" is not a link. Write each source as: label | https://...`,
      };
    }
  }
  return { sources: out };
}

export async function createStory(_prev: DeskState, formData: FormData): Promise<DeskState> {
  await requireAdmin("/admin/desk");
  const parsed = storySchema.safeParse({
    title: formData.get("title"),
    summary: formData.get("summary"),
    body: formData.get("body"),
    kind: formData.get("kind"),
    author: formData.get("author"),
    subjects: formData.getAll("subjects"),
    sources: formData.get("sources") ?? "",
    status: formData.get("status"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  const src = parseSources(d.sources);
  if ("error" in src) return { error: src.error };
  if (d.status !== "draft" && src.sources.length === 0) {
    return {
      error: "Add at least one source before marking it ready. Every article cites where it came from.",
    };
  }

  const subjectRows = await db.select({ id: subject.id, slug: subject.slug }).from(subject).where(inArray(subject.slug, d.subjects));
  let slug = slugify(d.title) || "story";
  const [clash] = await db.select({ id: story.id }).from(story).where(eq(story.slug, slug)).limit(1);
  if (clash) slug = `${slug}-${Date.now().toString(36)}`;

  const words = d.body.split(/\s+/).length;
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(story)
      .values({
        slug,
        title: d.title,
        summary: d.summary,
        body: d.body,
        kind: d.kind,
        author: d.author,
        status: d.status,
        readMinutes: Math.max(1, Math.round(words / 220)),
        publishedAt: d.status === "published" ? new Date() : null,
      })
      .returning({ id: story.id });
    // Keep the order the editor ticked them in: the first is the kicker.
    const ordered = d.subjects
      .map((s) => subjectRows.find((r) => r.slug === s))
      .filter((r): r is { id: number; slug: string } => Boolean(r));
    if (ordered.length)
      await tx.insert(storySubject).values(
        ordered.map((s, i) => ({
          storyId: row.id,
          subjectId: s.id,
          primary: i === 0,
        })),
      );
    if (src.sources.length) await tx.insert(storySource).values(src.sources.map((s, i) => ({ storyId: row.id, ...s, position: i })));
  });

  refresh();
  return {
    saved:
      d.status === "published"
        ? "Published."
        : d.status === "ready"
          ? "Saved as ready. It can now be picked for an edition."
          : "Saved as a draft.",
  };
}

export async function setStoryStatus(storyId: number, status: "ready" | "published") {
  await requireAdmin("/admin/desk");
  const [row] = await db.select({ id: story.id }).from(story).where(eq(story.id, storyId)).limit(1);
  if (!row) return;
  const sources = await db.select({ id: storySource.id }).from(storySource).where(eq(storySource.storyId, storyId)).limit(1);
  if (sources.length === 0) return;
  await db
    .update(story)
    .set({
      status,
      updatedAt: new Date(),
      ...(status === "published" ? { publishedAt: new Date() } : {}),
    })
    .where(eq(story.id, storyId));
  refresh();
}

// ---------------------------------------------------------------------------
// Bid for the sponsored slot (SP-01 to SP-05). Any signed-in member can bid. The highest bid at 00:00 UTC wins and its
// line goes up on Today by itself. Bids are binding, but the winner pays only once the line has run, and nobody pays
// for a bid that does not win. [Payment provider to choose: Stripe with Stripe Tax, or Paddle. Not built (SP-06).]
// ---------------------------------------------------------------------------

const httpsUrl = z
  .string()
  .trim()
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Give a link that starts with https://");

const bidSchema = z.object({
  amount: z.coerce
    .number({ error: "Enter a bid in dollars." })
    .int("Bid in whole dollars.")
    .min(MIN_BID_CENTS / 100, "Bids start at $1.")
    .max(MAX_BID_CENTS / 100, `Bids above ${formatUsd(MAX_BID_CENTS)} are arranged with the sponsor desk.`),
  sponsorName: z.string().trim().min(2, "Give the sponsor's name.").max(60, "Keep the sponsor's name to 60 characters."),
  headline: z.string().trim().min(5, "Write a headline.").max(HEADLINE_MAX, `Keep the headline to ${HEADLINE_MAX} characters.`),
  line: z.string().trim().min(10, "Write one line about the offer.").max(LINE_MAX, `Keep the line to ${LINE_MAX} characters.`),
  url: httpsUrl,
  logoUrl: z.string().trim().max(200).optional(),
  logoToken: z.string().trim().max(200).optional(),
  agree: z.literal("on", {
    error: "Tick the box to confirm the bid is binding.",
  }),
});

export type BidState = { error?: string; saved?: string };

export async function placeBid(_prev: BidState, formData: FormData): Promise<BidState> {
  const viewer = await requireViewer("/?bid=open");
  const parsed = bidSchema.safeParse({
    amount: formData.get("amount"),
    sponsorName: formData.get("sponsorName"),
    headline: formData.get("headline"),
    line: formData.get("line"),
    url: formData.get("url"),
    logoUrl: formData.get("logoUrl") || undefined,
    logoToken: formData.get("logoToken") || undefined,
    agree: formData.get("agree") ?? undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;
  // SP-02: only a logo this member uploaded (or used on an earlier bid), and only while the file is still there.
  const logoUrl = d.logoUrl ?? null;
  if (logoUrl && !(await logoAllowed(viewer.id, logoUrl, d.logoToken ?? ""))) {
    return { error: "That logo could not be used. Choose the file again." };
  }
  // No refresh: the bid panel updates itself from the live feed, so the page being read is not re-rendered.
  return submitBid(viewer.id, d.amount * 100, {
    sponsorName: d.sponsorName,
    headline: d.headline,
    line: d.line,
    url: new URL(d.url).toString(),
    logoUrl,
  });
}

// Editors reject a bid, or take down the running line, with a reason the bidder is told (SP-03). There is no approval
// step: a rejected bid drops out, and if it was running, the next highest bid for that day runs in its place at once.
export type ReviewState = { error?: string; saved?: string };

const reviewSchema = z.object({
  bidId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3, "Give a reason. The bidder is told it.").max(200, "Keep the reason under 200 characters."),
});

export async function reviewBid(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const editor = await requireAdmin("/admin/desk?tab=sponsor");
  const parsed = reviewSchema.safeParse({ bidId: formData.get("bidId"), reason: formData.get("reason") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const result = await rejectBid(parsed.data.bidId, editor.id, parsed.data.reason);
  if ("error" in result) return { error: result.error };
  refresh();
  return { saved: result.ok };
}
