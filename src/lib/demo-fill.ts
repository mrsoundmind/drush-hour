// Full demo (test) (canvas board S3a, approved 10 Dec 2026): the third test account on the sign-in page. Every sign-in
// deletes it with everything it did and makes it again, already filled in: follows, its own replies with an answer
// back from a sample person, notifications for those answers, and a bid in the open auction. Its rows are its own:
// it changes no article and no other person's data, so remaking it cannot pile up or undo anything.
// It uses the sample data (sample people and published sample articles). Without them it stops, and the sign-in page
// says the test account could not be opened.
import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, like, lte, notLike, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { BID_STEP_CENTS, liveBids, MAX_BID_CENTS, openAuctionDate, submitBid } from "@/lib/sponsor";
import { notifyReplyPublished } from "@/lib/thread";

const { follow, notification, reply, sponsorBid, story, storySubject, subject, user } = schema;

export class DemoFillError extends Error {}

// How many subjects of each kind it follows, picked from those named in published sample articles.
const FOLLOWS = { topic: 6, person: 4, company: 3, module: 2 } as const;

// Its own reply on three articles, and the answer a sample person gives it.
const EXCHANGES = [
  {
    mine: "We hit the same thing on a client site last month. Pinning the version in composer.json until the fix landed kept the build green.",
    answer: "Same here. Worth adding a note to the issue queue so others find the workaround.",
  },
  {
    mine: "Useful summary. Has anyone tried this on a site still running PHP 8.2?",
    answer: "Yes, on two sites. No problems so far, but run the database updates on a copy first.",
  },
  {
    mine: "The release notes are worth reading in full before updating. The section on configuration changes caught us out last time.",
    answer: "Agreed. A dry run of drush updatedb on staging saves a lot of trouble.",
  },
] as const;

const BID_CENTS = 2_500;
const BID_AD = {
  sponsorName: "Full demo (test)",
  headline: "Drupal training for small teams",
  line: "A test line from the Full demo account. It is made again on every sign-in.",
  url: "https://example.com/full-demo",
  logoUrl: null,
};

const hoursAgo = (now: Date, h: number) => new Date(now.getTime() - h * 3_600_000);

// Deletes the account (its follows, replies and the answers to them, notifications and bids go with it), makes it
// again and fills it. Returns its id. One at a time: a second click waits for the first to finish.
export async function remakeFullDemo(account: { email: string; name: string }, now: Date = new Date()): Promise<string> {
  const made = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('drush-hour:full-demo'))`);

    // What it needs from the sample data. Placeholder people ("[Editor name]") and staff are left out.
    const people = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(like(user.email, "%@example.com"), eq(user.role, "member"), notLike(user.name, "[%")))
      .orderBy(asc(user.name))
      .limit(EXCHANGES.length);
    const articles = await tx
      .select({ id: story.id })
      .from(story)
      .where(and(eq(story.isSample, true), eq(story.status, "published"), lte(story.publishedAt, now)))
      .orderBy(desc(story.publishedAt))
      .limit(EXCHANGES.length);
    if (people.length < EXCHANGES.length || articles.length < EXCHANGES.length) {
      throw new DemoFillError("The sample data is missing: Full demo needs the sample people and published sample articles.");
    }

    const [old] = await tx.select({ id: user.id }).from(user).where(eq(user.email, account.email));
    if (old) {
      // Its profile is a person subject, which would otherwise stay behind.
      await tx.delete(subject).where(and(eq(subject.userId, old.id), eq(subject.kind, "person")));
      await tx.delete(user).where(eq(user.id, old.id));
    }
    const id = randomUUID();
    await tx.insert(user).values({ id, name: account.name, email: account.email, emailVerified: true, onboardedAt: now, tourDoneAt: now });

    // Follows: the subjects most named in published sample articles, a few of each kind.
    const named = await tx
      .select({ id: subject.id, kind: subject.kind, n: sql<number>`count(*)::int` })
      .from(storySubject)
      .innerJoin(subject, eq(subject.id, storySubject.subjectId))
      .innerJoin(story, eq(story.id, storySubject.storyId))
      .where(
        and(
          eq(story.isSample, true),
          eq(story.status, "published"),
          inArray(subject.kind, Object.keys(FOLLOWS) as (keyof typeof FOLLOWS)[]),
          notLike(subject.name, "[%"),
        ),
      )
      .groupBy(subject.id, subject.kind)
      .orderBy(desc(sql`count(*)`), asc(subject.id));
    const taken: Record<string, number> = {};
    const picks = named.filter((s) => {
      const k = s.kind as keyof typeof FOLLOWS;
      taken[k] = (taken[k] ?? 0) + 1;
      return taken[k] <= FOLLOWS[k];
    });
    if (picks.length) {
      await tx
        .insert(follow)
        .values(picks.map((s, i) => ({ userId: id, subjectId: s.id, createdAt: hoursAgo(now, 72 - i) })))
        .onConflictDoNothing();
    }

    // Its own replies, a day or two old, each answered by a different sample person about an hour later.
    const answers: { replyId: number; userId: string }[] = [];
    for (const [i, x] of EXCHANGES.entries()) {
      const at = hoursAgo(now, 40 - i * 12);
      const [mine] = await tx
        .insert(reply)
        .values({ storyId: articles[i].id, userId: id, body: x.mine, status: "published", createdAt: at, updatedAt: at })
        .returning({ id: reply.id });
      const answeredAt = new Date(at.getTime() + 55 * 60_000);
      const [answer] = await tx
        .insert(reply)
        .values({ storyId: articles[i].id, parentId: mine.id, userId: people[i].id, body: x.answer, status: "published", createdAt: answeredAt, updatedAt: answeredAt })
        .returning({ id: reply.id });
      answers.push({ replyId: answer.id, userId: id });
    }
    return { id, answers };
  });

  // Told only to Full demo, not the rest of each thread, so remaking it does not notify anyone else.
  for (const a of made.answers) await notifyReplyPublished(a.replyId, a.userId, { parentOnly: true });
  // Each notice carries the time of its answer, not the time of this sign-in.
  await db.execute(sql`update notification n set created_at = r.created_at from reply r where n.user_id = ${made.id} and n.key = 'reply:' || r.id`);
  // The oldest answer has been read; the newer ones are still unread.
  const [oldest] = await db
    .select({ id: notification.id })
    .from(notification)
    .where(eq(notification.userId, made.id))
    .orderBy(asc(notification.createdAt), asc(notification.id))
    .limit(1);
  if (oldest) await db.update(notification).set({ readAt: now }).where(eq(notification.id, oldest.id));

  // A bid in the open auction, placed the way a member places one. If it cannot lead, it is left out.
  const date = openAuctionDate(now);
  const [high] = await db.select({ amountCents: sponsorBid.amountCents }).from(sponsorBid).where(liveBids(date)).orderBy(desc(sponsorBid.amountCents)).limit(1);
  const cents = Math.max(BID_CENTS, (high?.amountCents ?? 0) + BID_STEP_CENTS);
  if (cents <= MAX_BID_CENTS) {
    try {
      const placed = await submitBid(made.id, cents, BID_AD, now);
      if (placed.error) console.warn(`[full-demo] no bid: ${placed.error}`);
    } catch (error) {
      console.error("[full-demo] could not place the bid", error);
    }
  }

  return made.id;
}
