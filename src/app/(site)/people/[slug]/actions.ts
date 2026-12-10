"use server";
// Profiles (App-Profile): thank-you notes, and claim and removal requests. The card's Join is a link (card/join).
// Reports go through the shared Report dialog (src/app/(site)/report/actions.ts).
import { and, eq, gte } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { notify } from "@/lib/notify";
import { personCard, requestProfileChange } from "@/lib/profiles";
import { requireViewer } from "@/lib/viewer";

const { subject, thankYouNote } = schema;
const id = z.coerce.number().int().positive();

async function personSubject(subjectId: number) {
  const parsed = id.safeParse(subjectId);
  if (!parsed.success) return null;
  const [row] = await db.select().from(subject).where(and(eq(subject.id, parsed.data), eq(subject.kind, "person"))).limit(1);
  return row ?? null;
}

export type FormState = { error?: string; done?: string; n?: number };

// "Say thank you" (decision 10): signed-in members, to a claimed profile that is not their own.
const noteSchema = z.string().trim().min(1, "Write your note first.").max(600, "Keep the note under 600 characters.");

export async function sayThankYou(subjectId: number, prev: FormState, formData: FormData): Promise<FormState> {
  const s = await personSubject(subjectId);
  const viewer = await requireViewer(s ? `/people/${s.slug}` : "/");
  if (!s?.userId) return { error: "Only members who joined can be thanked here." };
  if (s.userId === viewer.id) return { error: "You cannot thank yourself." };
  const body = noteSchema.safeParse(formData.get("body") ?? "");
  if (!body.success) return { error: body.error.issues[0].message, n: (prev.n ?? 0) + 1 };
  // One note a day from one member to another keeps notes meaningful.
  const [recent] = await db
    .select({ id: thankYouNote.id })
    .from(thankYouNote)
    .where(and(eq(thankYouNote.fromUserId, viewer.id), eq(thankYouNote.toUserId, s.userId), gte(thankYouNote.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000))))
    .limit(1);
  if (recent) return { error: "You thanked them today already. Your note is on their profile." };
  const [note] = await db.insert(thankYouNote).values({ fromUserId: viewer.id, toUserId: s.userId, body: body.data }).returning({ id: thankYouNote.id });
  // PR-04: the receiver hears about it, with a link to the note on their own profile.
  const from = await personCard(viewer.id);
  const name = from?.name ?? viewer.name;
  const quote = body.data.length > 160 ? `${body.data.slice(0, 157).trimEnd()}…` : body.data;
  const href = `/people/${s.slug}#note-${note.id}`;
  await notify({
    userId: s.userId,
    kind: "thanks",
    key: `thanks:${note.id}`,
    title: `${name} said thank you`,
    body: `"${quote}"`,
    href,
    data: {
      quote,
      actor: { name, slug: from?.slug ?? null, byline: from?.byline ?? null, tick: from?.tick?.title ?? null },
      actions: [{ label: "See the note on your profile", href }],
    },
  });
  refresh();
  return { done: "Thank you sent. It shows on their profile.", n: (prev.n ?? 0) + 1 };
}

// "Is this you? Claim this profile": a signed-in member asks; an editor checks it against public accounts, once.
export async function claimProfile(subjectId: number): Promise<FormState> {
  const s = await personSubject(subjectId);
  const viewer = await requireViewer(s ? `/people/${s.slug}` : "/");
  if (!s) return { error: "That profile is no longer here." };
  if (s.userId) return { error: "This profile is already claimed." };
  const r = await requestProfileChange(s.id, "claim", { userId: viewer.id, email: viewer.email });
  return {
    done: r.already
      ? "You asked already. An editor will check it against your public accounts and tell you by email."
      : "Thank you. An editor will check it against your public accounts, once, and tell you by email.",
  };
}

// "Ask for it to be removed": a signed-in member asks, and an editor replies by email.
export async function requestRemoval(subjectId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const s = await personSubject(subjectId);
  const viewer = await requireViewer(s ? `/people/${s.slug}` : "/");
  if (!s || s.userId) return { error: "That profile is no longer here." };
  const email = viewer.email;
  const reason = z.string().trim().max(500).safeParse(formData.get("reason") ?? "");
  const r = await requestProfileChange(s.id, "remove", { userId: viewer.id, email }, reason.success ? reason.data : undefined);
  return {
    done: r.already
      ? "You asked already. An editor will reply by email."
      : "Thank you. An editor will review the request and reply by email. Until then the page stays hidden from search engines.",
  };
}
