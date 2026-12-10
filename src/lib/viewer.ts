import "server-only";
import { io } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { auth } from "@/lib/auth";

export type Viewer = { id: string; name: string; email: string; role: "member" | "editor" };

export async function getViewer(): Promise<Viewer | null> {
  // Pages read the clock after this (edition dates, lock times), so they render per request.
  await io();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const u = session.user as typeof session.user & { role?: string };
  noteSeen(u.id);
  return { id: u.id, name: u.name, email: u.email, role: u.role === "editor" ? "editor" : "member" };
}

export async function requireViewer(next = "/"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return viewer;
}

// Editor controls on member pages (Top insight, On the record, held answers in Asks). Checked on the server for
// every action, not just hidden. The Desk itself is behind the Admin sign-in (requireAdmin).
export async function requireEditor(): Promise<Viewer> {
  const viewer = await requireViewer("/");
  if (viewer.role !== "editor") redirect("/?notice=staff-only");
  return viewer;
}

// When each member was last here, for the weekly digest ("since you were last here"). Written at most once an
// hour per member, and never waited for: a page never slows down for it.
const HOUR = 3_600_000;
const seen = ((globalThis as { __dhSeen?: Map<string, number> }).__dhSeen ??= new Map<string, number>());
function noteSeen(userId: string) {
  const now = Date.now();
  if (now - (seen.get(userId) ?? 0) < HOUR) return;
  seen.set(userId, now);
  const { user } = schema;
  db.update(user)
    .set({ lastSeenAt: new Date(now) })
    .where(and(eq(user.id, userId), or(isNull(user.lastSeenAt), lt(user.lastSeenAt, sql`now() - interval '1 hour'`))))
    .catch((error) => console.error("[viewer] could not note the visit", error));
}
