// Notifications (App-Notifications). One row per event per member: the key makes sending twice harmless.
import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { NotificationKind } from "@/db/schema";

const { notification } = schema;

export type NewNotification = {
  userId: string;
  kind: NotificationKind;
  // A key for this event, e.g. "reply:812" or "sa:SA-CONTRIB-2026-041". Repeats are ignored.
  key: string;
  title: string;
  body?: string;
  href?: string | null;
  data?: unknown;
};

export async function notify(n: NewNotification | NewNotification[]) {
  const rows = (Array.isArray(n) ? n : [n]).map((x) => ({ ...x, body: x.body ?? "", href: x.href ?? null, data: x.data ?? null }));
  if (rows.length === 0) return;
  await db.insert(notification).values(rows).onConflictDoNothing();
}

export async function unreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notification)
    .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
  return row?.n ?? 0;
}
