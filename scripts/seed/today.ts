// Sample data for Today and joining, after the main seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts today
// - Every sample member (…@example.com) has finished joining and the tour, except leah@example.com, who stays new
//   so /welcome and the tour can be tried.
// - Priya gets last month's Standing receipts (+64 from nine), so her monthly recap shows in Today's top slot
//   during the first week of the month. Added only if she has none for that month.
// - This year's Community Honours: three honourees, announced today (or now, if earlier than 14:00 UTC).
// - No dismissals: the sample members' top cards start open.
// - Four sample Forecasts for /forecasts: three checked (Right, Partly, Wrong) and one waiting, which is also added
//   to the latest published edition so Today shows a Forecast card with its link to the track record.
// Safe to run twice: it deletes its own rows first.
import { and, desc, eq, gte, inArray, isNull, like, lt, lte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, utcDate } from "@/lib/dates";

const { user, subject, standingReceipt, honour, dismissal, story, storySubject, edition, editionItem } = schema;

const PRIYA = "seed-priya";
const LEAH = "seed-leah";

type Kind = (typeof schema.RECEIPT_KINDS)[number];
const RECEIPTS: { day: number; topic: string; kind: Kind; points: number; why: string }[] = [
  {
    day: 3,
    topic: "accessibility",
    kind: "solution",
    points: 20,
    why: "[Sample asker] asked the question and marked your answer as the one that solved it. Each solution earns a fixed 20 points in its topic.",
  },
  { day: 6, topic: "accessibility", kind: "on_the_record", points: 15, why: "An On the record pick is worth a fixed 15 points, whoever you are." },
  { day: 6, topic: "accessibility", kind: "tags", points: 6, why: "Six members tagged your reply on the WCAG 2.2 article: four Helped me, two Backed up." },
  { day: 9, topic: "accessibility", kind: "tags", points: 4, why: "Four members tagged your reply on focus order in Gin: three Helped me, one New to me." },
  { day: 12, topic: "accessibility", kind: "tags", points: 3, why: "Three members tagged your reply on alt text in Media: two Helped me, one Changed my view." },
  { day: 15, topic: "community", kind: "newcomer", points: 5, why: "A newcomer who joins through your card and takes part earns you 5 points, once per person." },
  { day: 19, topic: "drupal-cms", kind: "tags", points: 4, why: "Four members tagged your reply on Drupal CMS recipes: three Helped me, one Backed up." },
  { day: 23, topic: "accessibility", kind: "tags", points: 3, why: "Three members tagged your reply on accessible tables: three Helped me." },
  { day: 27, topic: "accessibility", kind: "tags", points: 4, why: "Four members tagged your reply on colour contrast tokens: two Helped me, two Backed up." },
];

const HONOUREES = [
  { slug: "aisha-rahman", name: "Aisha Rahman", reason: "Honoured for Accessibility" },
  { slug: "ines-duarte", name: "Ines Duarte", reason: "Honoured for Drupal CMS" },
  { slug: "kwame-asante", name: "Kwame Asante", reason: "Honoured for mentoring new contributors" },
];

type Forecast = {
  slug: string;
  title: string;
  summary: string;
  topic: string;
  confidence: "low" | "medium" | "high";
  publishedDaysAgo: number;
  // Days from today: negative is in the past.
  dueInDays: number;
  outcome: "right" | "wrong" | "partly" | null;
  note: string | null;
};

const FORECASTS: Forecast[] = [
  {
    slug: "forecast-sample-drupal-12-before-drupalcon-2027",
    title: "Forecast: Drupal 12 will be released before [DrupalCon name] 2027",
    summary: "The release window and the readiness work point to a release in the first half of 2027. We put it at medium confidence.",
    topic: "drupal-core",
    confidence: "medium",
    publishedDaysAgo: 1,
    dueInDays: 180,
    outcome: null,
    note: null,
  },
  {
    slug: "forecast-sample-site-templates-pass-wcag",
    title: "Forecast: the Drupal CMS site templates will pass WCAG 2.2 AA by the end of November",
    summary: "The accessibility team's audit had four failures left in October, all with patches in review. We put it at high confidence.",
    topic: "accessibility",
    confidence: "high",
    publishedDaysAgo: 75,
    dueInDays: -5,
    outcome: "right",
    note: "The follow-up audit on [date] found no AA failures left in the three site templates. [Link to the audit.]",
  },
  {
    slug: "forecast-sample-project-browser-stable",
    title: "Forecast: Project Browser will be stable in Drupal core by the October minor release",
    summary: "Most of the blocking issues were closed over the summer. We put it at medium confidence.",
    topic: "drupal-core",
    confidence: "medium",
    publishedDaysAgo: 120,
    dueInDays: -50,
    outcome: "partly",
    note: "It went into core in the October minor release, but as an experimental module, not a stable one. [Link to the release notes.]",
  },
  {
    slug: "forecast-sample-half-of-new-sites-drupal-cms",
    title: "Forecast: half of new Drupal sites will start from Drupal CMS by September",
    summary: "Early install numbers rose quickly after the 2.0 release. We put it at low confidence.",
    topic: "drupal-cms",
    confidence: "low",
    publishedDaysAgo: 200,
    dueInDays: -65,
    outcome: "wrong",
    note: "[Share] of new sites started from Drupal CMS by the end of September, by drupal.org's usage figures. [Link to the figures.]",
  },
];

async function seedForecasts(now: Date) {
  await db.delete(story).where(inArray(story.slug, FORECASTS.map((f) => f.slug)));
  const topics = await db.select({ id: subject.id, slug: subject.slug }).from(subject).where(inArray(subject.slug, [...new Set(FORECASTS.map((f) => f.topic))]));
  const today = utcDate(now);
  const day = 24 * 60 * 60 * 1000;
  const rows = await db
    .insert(story)
    .values(
      FORECASTS.map((f) => {
        const publishedAt = new Date(now.getTime() - f.publishedDaysAgo * day);
        publishedAt.setUTCHours(6, 0, 0, 0);
        return {
          slug: f.slug,
          title: f.title,
          summary: f.summary,
          body: `${f.summary}\n\n[Forecast article: the reasoning, the evidence and what would change our mind. To write.]`,
          kind: "Forecast",
          author: "[Reporter name]",
          status: "published" as const,
          readMinutes: 3,
          isSample: true,
          forecastConfidence: f.confidence,
          forecastDue: addDays(today, f.dueInDays),
          forecastOutcome: f.outcome,
          forecastOutcomeNote: f.note,
          forecastCheckedAt: f.outcome ? new Date(now.getTime() - (Math.abs(f.dueInDays) - 2) * day) : null,
          publishedAt,
          createdAt: publishedAt,
          updatedAt: publishedAt,
        };
      }),
    )
    .returning({ id: story.id, slug: story.slug });
  const links = rows.flatMap((r) => {
    const t = topics.find((x) => x.slug === FORECASTS.find((f) => f.slug === r.slug)!.topic);
    return t ? [{ storyId: r.id, subjectId: t.id, primary: true }] : [];
  });
  if (links.length) await db.insert(storySubject).values(links);

  // The newest, still waiting, goes into the latest published edition as its last pick.
  const [ed] = await db
    .select({ id: edition.id })
    .from(edition)
    .where(and(eq(edition.status, "published"), lte(edition.date, today)))
    .orderBy(desc(edition.date))
    .limit(1);
  const newest = rows.find((r) => r.slug === FORECASTS[0].slug);
  if (ed && newest) {
    await db.insert(editionItem).values({ editionId: ed.id, storyId: newest.id, slot: "pick", position: 50, pickedBy: "seed-editor", pickedAt: now }).onConflictDoNothing();
  }
}

export default async function seed() {
  const now = new Date();

  // Joining and the tour: done for every sample member but Leah.
  await db
    .update(user)
    .set({ onboardedAt: now })
    .where(and(like(user.email, "%@example.com"), ne(user.id, LEAH), isNull(user.onboardedAt)));
  await db
    .update(user)
    .set({ tourDoneAt: now })
    .where(and(like(user.email, "%@example.com"), ne(user.id, LEAH), isNull(user.tourDoneAt)));
  await db.update(user).set({ onboardedAt: null, tourDoneAt: null }).where(eq(user.id, LEAH));

  // Priya's recap: last month's receipts.
  const [priya] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.id, PRIYA)).limit(1);
  if (priya) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const lastMonth = and(eq(standingReceipt.userId, PRIYA), gte(standingReceipt.createdAt, start), lt(standingReceipt.createdAt, end));
    await db.delete(standingReceipt).where(and(lastMonth, inArray(standingReceipt.why, RECEIPTS.map((r) => r.why))));
    const others = await db.select({ id: standingReceipt.id }).from(standingReceipt).where(lastMonth).limit(1);
    if (others.length === 0) {
      const topics = await db
        .select({ id: subject.id, slug: subject.slug })
        .from(subject)
        .where(inArray(subject.slug, [...new Set(RECEIPTS.map((r) => r.topic))]));
      const topicId = new Map(topics.map((t) => [t.slug, t.id]));
      await db.insert(standingReceipt).values(
        RECEIPTS.filter((r) => topicId.has(r.topic)).map((r) => ({
          userId: PRIYA,
          topicId: topicId.get(r.topic)!,
          kind: r.kind,
          points: r.points,
          why: r.why,
          createdAt: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), r.day, 10, 30)),
        })),
      );
    }
    // A profile for "See your month", if the profiles seed has not made one.
    const [profile] = await db.select({ id: subject.id }).from(subject).where(eq(subject.userId, PRIYA)).limit(1);
    if (!profile) {
      await db.insert(subject).values({ slug: "priya-nair", name: priya.name, kind: "person", userId: PRIYA, claimedAt: now }).onConflictDoNothing();
    }
  }

  // Community Honours for this year.
  await db
    .insert(subject)
    .values(HONOUREES.map((h) => ({ slug: h.slug, name: h.name, kind: "person" as const })))
    .onConflictDoNothing();
  const people = await db.select({ id: subject.id, slug: subject.slug }).from(subject).where(inArray(subject.slug, HONOUREES.map((h) => h.slug)));
  const year = now.getUTCFullYear();
  await db.delete(honour).where(and(eq(honour.year, year), inArray(honour.subjectId, people.map((p) => p.id))));
  const twoPm = new Date(`${utcDate(now)}T14:00:00Z`);
  const announcedAt = twoPm < now ? twoPm : now;
  await db.insert(honour).values(
    HONOUREES.flatMap((h) => {
      const p = people.find((x) => x.slug === h.slug);
      return p ? [{ year, subjectId: p.id, reason: h.reason, announcedAt }] : [];
    }),
  );

  // Top cards start open for every sample member.
  const sample = await db.select({ id: user.id }).from(user).where(like(user.email, "%@example.com"));
  if (sample.length) await db.delete(dismissal).where(inArray(dismissal.userId, sample.map((u) => u.id)));

  await seedForecasts(now);
}
