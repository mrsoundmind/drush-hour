// The Admin sign-in, apart from the member sign-in (Admin-SignIn board).
//
// Staff sign in with a password, then a 6-digit code from an authenticator app. The session has its
// own cookie and its own table: a member session never opens Admin, and signing out of one does not
// sign you out of the other. It ends after 30 minutes without activity, and after 12 hours at most.
import "server-only";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { newToken, sha256, sign, unsign } from "./crypto";

const { adminCredential, adminSession, user } = schema;

export const ADMIN_COOKIE = "dh_admin";
export const STEP_COOKIE = "dh_admin_step";
export const IDLE_MINUTES = 30;
const MAX_HOURS = 12;
export const STEP_MINUTES = 5;
export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;

export type Admin = { id: string; name: string; email: string; sessionId: string };

const secure = process.env.NODE_ENV === "production";

function secret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set.");
  return `admin:${s}`;
}

export async function getAdmin(): Promise<Admin | null> {
  await io();
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const id = sha256(token);
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email, role: user.role, expiresAt: adminSession.expiresAt, createdAt: adminSession.createdAt })
    .from(adminSession)
    .innerJoin(user, eq(user.id, adminSession.userId))
    .innerJoin(adminCredential, eq(adminCredential.userId, adminSession.userId))
    .where(and(eq(adminSession.id, id), gt(adminSession.expiresAt, new Date())))
    .limit(1);
  if (!row || row.role !== "editor") return null;
  // Sliding idle timeout, written at most once a minute, never past the 12-hour cap.
  const now = Date.now();
  const idleEnd = Math.min(now + IDLE_MINUTES * 60_000, row.createdAt.getTime() + MAX_HOURS * 3_600_000);
  if (idleEnd - row.expiresAt.getTime() > 60_000) {
    await db.update(adminSession).set({ expiresAt: new Date(idleEnd) }).where(eq(adminSession.id, id));
  }
  return { id: row.id, name: row.name, email: row.email, sessionId: id };
}

export async function requireAdmin(next = "/admin"): Promise<Admin> {
  const admin = await getAdmin();
  if (!admin) redirect(`/admin/sign-in?next=${encodeURIComponent(next)}`);
  return admin;
}

// Called from server actions only: they may set cookies.
export async function startAdminSession(userId: string) {
  const token = newToken();
  const h = await headers();
  await db.insert(adminSession).values({
    id: sha256(token),
    userId,
    expiresAt: new Date(Date.now() + IDLE_MINUTES * 60_000),
    ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: h.get("user-agent")?.slice(0, 300) ?? null,
  });
  // Old sessions are cleared as new ones start.
  await db.delete(adminSession).where(lt(adminSession.expiresAt, new Date()));
  const jar = await cookies();
  jar.delete(STEP_COOKIE);
  jar.set(ADMIN_COOKIE, token, { httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: MAX_HOURS * 3600 });
}

export async function endAdminSession() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) await db.delete(adminSession).where(eq(adminSession.id, sha256(token)));
  jar.delete(ADMIN_COOKIE);
  jar.delete(STEP_COOKIE);
}

// After the password is right: who is on step 2, for 5 minutes.
export async function setStep(userId: string) {
  const until = Date.now() + STEP_MINUTES * 60_000;
  (await cookies()).set(STEP_COOKIE, sign(`${userId}|${until}`, secret()), {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/admin",
    maxAge: STEP_MINUTES * 60,
  });
}

export async function readStep(): Promise<string | null> {
  const value = (await cookies()).get(STEP_COOKIE)?.value;
  const payload = value ? unsign(value, secret()) : null;
  if (!payload) return null;
  const [userId, until] = payload.split("|");
  return userId && Number(until) > Date.now() ? userId : null;
}

export async function clearStep() {
  (await cookies()).delete(STEP_COOKIE);
}

// One wrong password or code. The fifth in a row pauses the account for 15 minutes.
export async function countFailure(userId: string): Promise<{ locked: boolean }> {
  const [row] = await db
    .update(adminCredential)
    .set({
      failedTries: sql`${adminCredential.failedTries} + 1`,
      lockedUntil: sql`CASE WHEN ${adminCredential.failedTries} + 1 >= ${MAX_TRIES} THEN now() + interval '${sql.raw(String(LOCK_MINUTES))} minutes' ELSE ${adminCredential.lockedUntil} END`,
      updatedAt: new Date(),
    })
    .where(eq(adminCredential.userId, userId))
    .returning({ tries: adminCredential.failedTries });
  const locked = (row?.tries ?? 0) >= MAX_TRIES;
  if (locked) {
    await db.update(adminCredential).set({ failedTries: 0 }).where(eq(adminCredential.userId, userId));
    await tellOwner(userId);
  }
  return { locked };
}

export async function isLocked(userId: string): Promise<boolean> {
  const [row] = await db.select({ lockedUntil: adminCredential.lockedUntil }).from(adminCredential).where(eq(adminCredential.userId, userId));
  return Boolean(row?.lockedUntil && row.lockedUntil > new Date());
}

async function tellOwner(userId: string) {
  const [u] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!u) return;
  if (process.env.NODE_ENV === "production") {
    // [Email provider to choose]. Until one is wired in, the notice is only logged.
    console.warn(`[admin] Sign-in paused after ${MAX_TRIES} wrong tries for user ${userId}.`);
    return;
  }
  await db.insert(schema.devOutbox).values({
    to: u.email,
    subject: `Drush Hour Admin: sign-in paused after ${MAX_TRIES} wrong tries`,
    url: "/admin/sign-in",
  });
}
