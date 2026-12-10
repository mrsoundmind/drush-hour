"use server";
// Notifications (App-Notifications) and the email choices, which Settings shows too.
// A member only ever changes their own rows.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireViewer } from "@/lib/viewer";

const { notification, user } = schema;

export async function markAllRead() {
  const viewer = await requireViewer("/notifications");
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, viewer.id), isNull(notification.readAt)));
  refresh();
}

// Reading the page marks what it showed as read. The page stays as it is until the next visit.
export async function markSeen(ids: number[]) {
  const parsed = z.array(z.number().int().positive()).max(200).safeParse(ids);
  if (!parsed.success || parsed.data.length === 0) return;
  const viewer = await requireViewer("/notifications");
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.userId, viewer.id), inArray(notification.id, parsed.data), isNull(notification.readAt)));
}

// Email choices are all opt-in (decision 4). Security alerts have no switch: always on for followed projects.
const choice = z.enum(["emailMorning", "emailWeekly", "emailReplies"]);
export type EmailChoice = z.infer<typeof choice>;

export async function setEmailChoice(key: EmailChoice, on: boolean) {
  const k = choice.safeParse(key);
  const v = z.boolean().safeParse(on);
  if (!k.success || !v.success) return { error: "That setting is not here." };
  const viewer = await requireViewer("/notifications");
  await db
    .update(user)
    .set({ [k.data]: v.data, updatedAt: new Date() })
    .where(eq(user.id, viewer.id));
  refresh();
  return {};
}
