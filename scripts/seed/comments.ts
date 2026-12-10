// Two sample comments under every published sample article that had fewer (board S3a: at
// least 2 comments on every sample article, none on real articles). Each pair is a comment and an answer to it,
// both from the sample people other areas made. Runs last in the main seed, or on its own:
//   npx tsx --env-file=.env.local --conditions=react-server scripts/seed/run.ts comments
// Safe to run twice: it deletes its own comments first (same article, person and text). It writes only on articles
// marked is_sample, skips an article or person that is missing, and never adds people. Square brackets mark details
// nobody has confirmed, as in the articles they answer.
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

const { story, reply, user } = schema;

type Pair = { slug: string; first: [person: string, body: string]; answer: [person: string, body: string] };

const PAIRS: Pair[] = [
  {
    slug: "localgov-drupal-seeks-funding-for-foi-module",
    first: [
      "seed-thread-lukas",
      "The disclosure log should export as open data from the start. Several councils already publish theirs as a spreadsheet, and a module that cannot do that would be a step back for them.",
    ],
    answer: [
      "seed-community-joana",
      "Agreed. A CSV download and a JSON feed would cover most of the councils I have worked with. Worth putting in the funding brief so it is costed from the start.",
    ],
  },
  {
    slug: "wcag-2-2-session-admin-themes",
    first: [
      "seed-community-aisha",
      "Drag-and-drop alternatives are the harder one for us. Our editors reorder paragraphs all day, and the keyboard route through the weight fields is slow enough that nobody uses it.",
    ],
    answer: [
      "seed-thread-marco",
      "Same on our sites. We show row weights by default for keyboard users, but that is a workaround, not a fix. Is there an issue to follow for this?",
    ],
  },
  {
    slug: "security-update-module-placeholder",
    first: [
      "seed-thread-kwame",
      "Updated on our sites this morning. Composer pulled the fixed version without conflicts, and the database updates ran cleanly.",
    ],
    answer: [
      "seed-thread-ines",
      "Thanks for confirming. We still have it on a few older sites, so we are testing there before we roll it out everywhere.",
    ],
  },
  {
    slug: "council-moves-to-localgov-drupal",
    first: [
      "seed-community-sam",
      "Good to see another council join. Did they migrate their old content, or start fresh and rewrite it?",
    ],
    answer: [
      "seed-community-joana",
      "I do not know, but it would make a useful case study. The migration is where most councils ask for help, so a write-up would be read widely.",
    ],
  },
  {
    slug: "drupal-7-end-of-life-date-set",
    first: [
      "seed-thread-tomas",
      "Finally a fixed date. Clients have asked us for one for a long time, and it is much easier to plan a budget around a date than around \"probably next year\".",
    ],
    answer: [
      "seed-thread-femi",
      "Same here. We are using it to start the migration conversations now, rather than in the last few months when everyone will be busy.",
    ],
  },
  {
    slug: "installer-file-permissions-2023",
    first: [
      "seed-live-ravi",
      "This caught me on a fresh install. Making the settings file writable for the install, then locking it again afterwards, sorted it.",
    ],
    answer: [
      "seed-live-mei",
      "Worth adding that the status report warns you if you forget the second step. I have seen live sites with a writable settings file because nobody checked.",
    ],
  },
  {
    slug: "drupal-7-77-hotfix",
    first: [
      "seed-thread-marco",
      "We had just deployed 7.76 across our sites when this came out. A second round the next day was not fun, but better than leaving the bug in.",
    ],
    answer: [
      "seed-live-sofia",
      "A quick hotfix is a sign the release process works. Shipping the fix fast beats waiting for the next scheduled release.",
    ],
  },
  {
    slug: "forecast-sample-drupal-12-before-drupalcon-2027",
    first: [
      "seed-thread-ines",
      "Medium confidence feels right to me. The release window is clear, but a late blocker has moved a major release before.",
    ],
    answer: [
      "seed-thread-lukas",
      "I would put it a little higher, but I would want to see the beta date before saying so with any confidence.",
    ],
  },
  {
    slug: "forecast-sample-site-templates-pass-wcag",
    first: [
      "seed-community-aisha",
      "Four failures with patches in review is a good position. The risk is review time, not the fixes themselves.",
    ],
    answer: [
      "seed-community-ama",
      "That matches what I see in the queue. If anyone has time to test the patches with a screen reader, that is the fastest way to help.",
    ],
  },
  {
    slug: "forecast-sample-project-browser-stable",
    first: [
      "seed-thread-femi",
      "I have used it on a test site for a month. It is much easier for site builders who have never touched Composer.",
    ],
    answer: [
      "seed-thread-kwame",
      "I would like to see how it behaves on hosts where Composer cannot run on the server. That is most of our clients.",
    ],
  },
  {
    slug: "forecast-sample-half-of-new-sites-drupal-cms",
    first: [
      "seed-community-sam",
      "Low confidence seems fair. Agencies with their own starter kits will take longer to switch than people building their first site.",
    ],
    answer: [
      "seed-thread-tomas",
      "That is us. We still start from our own install profile, but we are trying Drupal CMS on the next small project.",
    ],
  },
  {
    slug: "sample-pipeline-security-post",
    first: [
      "seed-live-mei",
      "Thanks for the clear version numbers. We were on [2.3.0], updated to [2.3.1], and the gallery pages look unchanged.",
    ],
    answer: [
      "seed-live-ravi",
      "Same here. If you cannot update straight away, read the advisory's own advice before you decide to wait.",
    ],
  },
  {
    slug: "sample-tribute-maintainer-twelve-years",
    first: [
      "seed-live-sofia",
      "[Name] reviewed my first patch and took the time to explain every change. I still think of that review when I review other people's work.",
    ],
    answer: [
      "seed-community-ama",
      "Same for me. Patient with newcomers, every time. Thank you for writing this.",
    ],
  },
];

const HOUR = 3_600_000;

export default async function seedComments() {
  const people = new Set(
    (await db.select({ id: user.id }).from(user).where(inArray(user.id, PAIRS.flatMap((p) => [p.first[0], p.answer[0]])))).map(
      (u) => u.id,
    ),
  );
  let added = 0;
  for (const p of PAIRS) {
    const [s] = await db
      .select({ id: story.id, publishedAt: story.publishedAt })
      .from(story)
      .where(and(eq(story.slug, p.slug), eq(story.isSample, true), eq(story.status, "published")))
      .limit(1);
    if (!s) {
      console.log(`  Skipped ${p.slug}: no published sample article with that slug.`);
      continue;
    }
    const missing = [p.first[0], p.answer[0]].filter((id) => !people.has(id));
    if (missing.length) {
      console.log(`  Skipped ${p.slug}: missing ${missing.join(" and ")}; run the other areas first.`);
      continue;
    }
    // Its own pair from an earlier run goes first; the answer goes with its parent.
    for (const [person, body] of [p.answer, p.first]) {
      await db.delete(reply).where(and(eq(reply.storyId, s.id), eq(reply.userId, person), eq(reply.body, body)));
    }
    // A few hours after the article went out, and never in the future.
    const base = (s.publishedAt ?? new Date(Date.now() - 6 * HOUR)).getTime();
    const when = (h: number) => new Date(Math.min(base + h * HOUR, Date.now() - (6 - h) * 60_000));
    const [first] = await db
      .insert(reply)
      .values({ storyId: s.id, userId: p.first[0], body: p.first[1], createdAt: when(3), updatedAt: when(3) })
      .returning({ id: reply.id });
    await db
      .insert(reply)
      .values({ storyId: s.id, userId: p.answer[0], body: p.answer[1], parentId: first.id, createdAt: when(5), updatedAt: when(5) });
    added += 2;
  }
  console.log(`  ${added} sample comments on ${added / 2} sample articles.`);
}
