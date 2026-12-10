// Admin, Activity: one line for everything done in Admin, by a person or by Claude.
import "server-only";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

const { adminActivity, user } = schema;

export async function logActivity(entry: { userId?: string | null; byClaude?: boolean; what: string; storyId?: number | null; runId?: number | null }) {
  await db.insert(adminActivity).values({
    userId: entry.byClaude ? null : (entry.userId ?? null),
    byClaude: Boolean(entry.byClaude),
    what: entry.what,
    storyId: entry.storyId ?? null,
    runId: entry.runId ?? null,
  });
}

export async function recentActivity(limit = 50) {
  return db
    .select({ id: adminActivity.id, at: adminActivity.at, byClaude: adminActivity.byClaude, what: adminActivity.what, who: user.name, userId: adminActivity.userId })
    .from(adminActivity)
    .leftJoin(user, eq(user.id, adminActivity.userId))
    .orderBy(desc(adminActivity.at))
    .limit(limit);
}
