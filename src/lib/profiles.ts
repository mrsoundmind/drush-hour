// Profiles (App-Profile, App-Company, App-Share): every member has a person subject, and the people named in
// articles have one too (unclaimed until they claim it). Also how names, roles and green ticks are shown
// next to a member's posts, claim and removal requests, and the signed Standing card credential.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { FORMER_MEMBER_ID } from "@/lib/account";
import { formatShortDate } from "@/lib/dates";

const { user, subject, roleCheck, company, profileRequest } = schema;

// ---------------------------------------------------------------------------
// Names, roles and ticks
// ---------------------------------------------------------------------------

export type Tick = { role: string; title: string };

export type PersonCard = {
  userId: string;
  name: string;
  // The profile's address, /people/{slug}. Null only for a member who has no profile yet.
  slug: string | null;
  initials: string;
  // A role an editor confirmed wins over the member's own headline.
  role: string | null;
  // Shown only once a work email at the company is confirmed.
  company: { name: string; slug: string } | null;
  // "Maintainer, Drupal CMS · Harbour Labs", "Site builder · Independent", "Independent".
  byline: string;
  tick: Tick | null;
  isEditor: boolean;
  isSample: boolean;
};

export function initialsOf(name: string) {
  const words = name.replace(/\[|\]/g, "").split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "?";
  return (first + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

export function firstName(name: string) {
  return name.replace(/\[|\]/g, "").split(/\s+/).filter(Boolean)[0] ?? name;
}

// Sample members and sample companies come from the seed scripts; their pages carry the Sample data tag.
export function isSampleUser(userId: string | null | undefined) {
  return Boolean(userId && userId.startsWith("seed-"));
}

export function tickTitle(rc: { role: string; checkedAgainst: string; decidedAt: Date | null }) {
  return `Role checked by an editor: ${rc.role}, against ${rc.checkedAgainst}${rc.decidedAt ? ` on ${formatShortDate(rc.decidedAt)}` : ""}`;
}

export async function confirmedRoles(userIds: string[]) {
  const out = new Map<string, Tick>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({ userId: roleCheck.userId, role: roleCheck.role, checkedAgainst: roleCheck.checkedAgainst, decidedAt: roleCheck.decidedAt })
    .from(roleCheck)
    .where(and(inArray(roleCheck.userId, userIds), eq(roleCheck.status, "confirmed")))
    .orderBy(desc(roleCheck.decidedAt));
  for (const r of rows) if (!out.has(r.userId)) out.set(r.userId, { role: r.role, title: tickTitle(r) });
  return out;
}

export async function personCards(ids: (string | null | undefined)[]): Promise<Map<string, PersonCard>> {
  const userIds = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const out = new Map<string, PersonCard>();
  if (userIds.length === 0) return out;
  const [users, profiles, ticks] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        role: user.role,
        headline: user.headline,
        companyId: user.companyId,
        workEmailVerifiedAt: user.workEmailVerifiedAt,
      })
      .from(user)
      .where(inArray(user.id, userIds)),
    db
      .select({ userId: subject.userId, slug: subject.slug, name: subject.name })
      .from(subject)
      .where(and(eq(subject.kind, "person"), inArray(subject.userId, userIds))),
    confirmedRoles(userIds),
  ]);
  const companyIds = [...new Set(users.filter((u) => u.companyId && u.workEmailVerifiedAt).map((u) => u.companyId!))];
  const companies = companyIds.length
    ? await db
        .select({ id: company.id, name: subject.name, slug: subject.slug })
        .from(company)
        .innerJoin(subject, eq(subject.id, company.subjectId))
        .where(inArray(company.id, companyIds))
    : [];
  for (const u of users) {
    const p = profiles.find((x) => x.userId === u.id);
    const tick = ticks.get(u.id) ?? null;
    const co = u.companyId && u.workEmailVerifiedAt ? (companies.find((c) => c.id === u.companyId) ?? null) : null;
    // The public name is the profile's; a member without one yet shows their account name.
    const name = p?.name ?? u.name;
    const role = tick?.role ?? (u.headline?.trim() || null);
    out.set(u.id, {
      userId: u.id,
      name,
      slug: p?.slug ?? null,
      initials: initialsOf(name),
      role,
      company: co ? { name: co.name, slug: co.slug } : null,
      // The former-member placeholder holds a deleted member's posts: it has no role or employer to show.
      byline: u.id === FORMER_MEMBER_ID ? "" : [role, co ? co.name : "Independent"].filter(Boolean).join(" · "),
      tick,
      isEditor: u.role === "editor",
      isSample: isSampleUser(u.id),
    });
  }
  return out;
}

export async function personCard(userId: string) {
  return (await personCards([userId])).get(userId) ?? null;
}

// ---------------------------------------------------------------------------
// One person subject per member (onboarding calls this; Settings and Standing do too, so it is never missing)
// ---------------------------------------------------------------------------

export function slugifyName(name: string) {
  return name
    .replace(/\[|\]/g, "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export async function ensureProfile(userId: string) {
  const [existing] = await db.select().from(subject).where(eq(subject.userId, userId)).limit(1);
  if (existing) return existing;
  const [u] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
  if (!u) throw new Error(`No member ${userId}.`);
  const base = slugifyName(u.name) || "member";
  for (let i = 1; i <= 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const [row] = await db
      .insert(subject)
      .values({ slug, name: u.name.trim(), kind: "person", userId, claimedAt: new Date() })
      .onConflictDoNothing()
      .returning();
    if (row) return row;
    // Another request may have made it at the same moment.
    const [made] = await db.select().from(subject).where(eq(subject.userId, userId)).limit(1);
    if (made) return made;
  }
  const [row] = await db
    .insert(subject)
    .values({ slug: `${base}-${Date.now().toString(36)}`, name: u.name.trim(), kind: "person", userId, claimedAt: new Date() })
    .returning();
  return row;
}

export async function profileSlug(userId: string) {
  return (await ensureProfile(userId)).slug;
}

// ---------------------------------------------------------------------------
// Profile requests (Claim this profile, Ask for it to be removed, Verify this company). Reports go through
// src/lib/reports.ts and the shared Report dialog.
// ---------------------------------------------------------------------------

export async function requestProfileChange(
  subjectId: number,
  kind: "claim" | "remove",
  who: { userId: string | null; email: string | null },
  evidence?: string,
) {
  const where = and(
    eq(profileRequest.subjectId, subjectId),
    eq(profileRequest.kind, kind),
    eq(profileRequest.status, "open"),
    who.userId ? eq(profileRequest.userId, who.userId) : who.email ? eq(profileRequest.email, who.email) : sql`false`,
  );
  const [open] = await db.select({ id: profileRequest.id }).from(profileRequest).where(where).limit(1);
  if (open) return { id: open.id, already: true };
  const [row] = await db
    .insert(profileRequest)
    .values({ subjectId, kind, userId: who.userId, email: who.email, evidence: evidence || null })
    .returning({ id: profileRequest.id });
  return { id: row.id, already: false };
}

// ---------------------------------------------------------------------------
// The signed Standing card (App-Share). The card's numbers and date are signed on the server with
// BETTER_AUTH_SECRET, so a copy whose numbers were edited no longer matches its signature.
// ---------------------------------------------------------------------------

export type CardPayload = {
  // Profile slug and name.
  s: string;
  n: string;
  // UTC date the card was issued.
  d: string;
  // Topics: name, points, level.
  t: [string, number, string][];
  // Marks: On the record, corrections accepted, solutions, thank-you notes.
  m: [number, number, number, number];
};

function cardSecret() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set, so Standing cards cannot be signed.");
  return secret;
}

function cardSignature(body: string) {
  return createHmac("sha256", cardSecret()).update(`standing-card:${body}`).digest("base64url");
}

export function signCard(payload: CardPayload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${cardSignature(body)}`;
}

export function verifyCard(token: string): CardPayload | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || token.length > 4000) return null;
  const want = Buffer.from(cardSignature(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as CardPayload;
    return typeof p.s === "string" && typeof p.d === "string" && Array.isArray(p.t) && Array.isArray(p.m) ? p : null;
  } catch {
    return null;
  }
}

// The short code printed on the card, so a reader can match a picture of it to its verify link.
export function cardCode(token: string) {
  return token.split(".")[1]?.slice(0, 10) ?? "";
}

// ---------------------------------------------------------------------------
// Referral: "joined through your Standing card". The card's Join button sets this cookie; onboarding calls
// applyReferral(userId) once, which records who referred the new member (never themselves).
// ---------------------------------------------------------------------------

export const REFERRAL_COOKIE = "dh_ref";

export async function applyReferral(userId: string) {
  const jar = await cookies();
  const slug = jar.get(REFERRAL_COOKIE)?.value;
  if (!slug) return null;
  const [ref] = await db
    .select({ userId: subject.userId })
    .from(subject)
    .where(and(eq(subject.slug, slug), eq(subject.kind, "person"), isNotNull(subject.userId)))
    .limit(1);
  if (!ref?.userId || ref.userId === userId) return null;
  const [row] = await db
    .update(user)
    .set({ referredBy: ref.userId })
    .where(and(eq(user.id, userId), sql`${user.referredBy} is null`))
    .returning({ id: user.id });
  return row ? ref.userId : null;
}
