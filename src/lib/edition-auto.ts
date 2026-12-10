// When no editor has published today's edition by the 06:30 UTC lock, Drush Hour puts one together itself, so
// Today never goes stale on a day nobody is on the desk. Only articles already published (checked by an editor, or
// the factual kinds that post themselves) can be picked. Today then says it was put together automatically.
import "server-only";
import { and, desc, eq, gte, isNull, lte, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/admin/activity";
import { lockMoment, utcDate } from "@/lib/dates";

const { edition, editionItem, story } = schema;
const PICKS = 5;
const WINDOW_HOURS = 72;

export async function autoPickEdition(now: Date = new Date()): Promise<{ picked: boolean; reason: string }> {
  const today = utcDate(now);
  if (now < lockMoment(today)) return { picked: false, reason: "Before the 06:30 UTC lock." };
  const [ed] = await db.select().from(edition).where(eq(edition.date, today)).limit(1);
  if (ed?.status === "published") return { picked: false, reason: "Today's edition is already published." };

  // Articles from the last three days that no earlier edition led with or picked.
  const used = db
    .select({ id: editionItem.storyId })
    .from(editionItem)
    .innerJoin(edition, eq(edition.id, editionItem.editionId))
    .where(and(eq(edition.status, "published"), sql`${edition.date} < ${today}`));
  const fresh = await db
    .select({ id: story.id, title: story.title, kind: story.kind })
    .from(story)
    .where(
      and(
        eq(story.status, "published"),
        isNull(story.deletedAt),
        lte(story.publishedAt, now),
        gte(story.publishedAt, new Date(now.getTime() - WINDOW_HOURS * 3_600_000)),
        notInArray(story.id, used),
      ),
    )
    // A security advisory leads when there is one; otherwise the newest article.
    .orderBy(desc(sql`${story.kind} = 'Security'`), desc(story.publishedAt))
    .limit(PICKS + 1);
  if (fresh.length === 0) return { picked: false, reason: "Nothing new in the last three days; yesterday's edition stays." };

  const [lead, ...picks] = fresh;
  await db.transaction(async (tx) => {
    const values = {
      title: lead.title,
      intro: "Put together automatically: no editor picked today's edition.",
      status: "published" as const,
      publishedAt: now,
      autoPicked: true,
      updatedBy: null,
      updatedAt: now,
    };
    const [row] = ed
      ? await tx.update(edition).set(values).where(eq(edition.id, ed.id)).returning({ id: edition.id })
      : await tx.insert(edition).values({ date: today, ...values }).returning({ id: edition.id });
    await tx.delete(editionItem).where(eq(editionItem.editionId, row.id));
    await tx.insert(editionItem).values([
      { editionId: row.id, storyId: lead.id, slot: "lead", position: 0 },
      ...picks.map((p, i) => ({ editionId: row.id, storyId: p.id, slot: "pick" as const, position: i + 1 })),
    ]);
  });
  await logActivity({ what: `put today's edition together automatically, because no editor published one by 06:30 UTC. Lead: "${lead.title}".`, storyId: lead.id });
  return { picked: true, reason: `Lead: ${lead.title}` };
}
