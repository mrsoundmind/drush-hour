// Sample data for Asks, Standing, Notifications, profiles and company pages, after the main seed and the thread seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts community
// - The four Asks topics the main seed lacks (decision 5): Theming, Migration, Help wanted, Other.
// - The eight questions from the Asks board, with answers, votes, three solutions and one answer held for review.
// - Priya Nair's profile: role check, bio, a solution receipt this week, thank-you notes, an article that names her,
//   and notifications in every tab. Tag receipts and her monthly recap are made by the app when she looks.
// - Hannah Price, an unclaimed profile named in two articles. Harbour Labs as a verified company with people here.
// Safe to run twice: it deletes its own rows first. Users it adds have ids starting "seed-community-"; it never
// deletes users that other seeds made, and only links a profile that nobody has claimed.
import { and, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { user, subject, company, story, storySubject, ask, askAnswer, askVote, answerVote, askSave, report, standingReceipt, notification, thankYouNote, roleCheck, honour, reply } =
  schema;

// Must match src/lib/asks.ts, which a script cannot import (it is server-only).
const HELD_REASON = "Held for review: a new member's first three answers in Asks";

const DAY = 24 * 60 * 60 * 1000;
function daysAgo(days: number, hh = 10, mm = 0) {
  const d = new Date(Date.now() - days * DAY);
  d.setUTCHours(hh, mm, 0, 0);
  return d;
}

async function topic(slug: string, name: string) {
  await db.insert(subject).values({ slug, name, kind: "topic" }).onConflictDoNothing();
  const [row] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, slug)).limit(1);
  return row.id;
}

// The member behind a person: the profile's owner, else a user with that email, else a new sample user.
// A profile nobody has claimed is linked to them, unless they already have one.
async function member(p: { slug: string; name: string; email: string; description?: string; extra?: Partial<typeof user.$inferInsert> }): Promise<string> {
  const now = new Date();
  await db
    .insert(subject)
    .values({ slug: p.slug, name: p.name, kind: "person", description: p.description ?? null })
    .onConflictDoNothing();
  const [s] = await db.select().from(subject).where(eq(subject.slug, p.slug)).limit(1);
  let id = s.userId;
  if (!id) {
    const [same] = await db.select({ id: user.id }).from(user).where(eq(user.email, p.email)).limit(1);
    id = same?.id ?? null;
  }
  if (!id) {
    id = `seed-community-${p.slug.split("-")[0]}`;
    await db
      .insert(user)
      .values({ id, name: p.name, email: p.email, role: "member", emailVerified: true, onboardedAt: now, tourDoneAt: now, ...p.extra })
      .onConflictDoNothing();
  } else if (id.startsWith("seed-community-") && p.extra) {
    await db.update(user).set(p.extra).where(eq(user.id, id));
  }
  if (!s.userId) {
    const [has] = await db.select({ id: subject.id }).from(subject).where(eq(subject.userId, id)).limit(1);
    if (!has) await db.update(subject).set({ userId: id, claimedAt: now }).where(and(eq(subject.id, s.id), isNull(subject.userId)));
  }
  return id;
}

type Answer = { by: string; score: number; body: string; solution?: boolean; held?: boolean; hoursLater: number };
type Question = { key: string; by: string; topic: string; daysAgo: number; score: number; title: string; body: string; answers: Answer[]; solvedDaysAgo?: number };

export default async function seed() {
  const now = new Date();

  // ---- Topics (decision 5) -----------------------------------------------------------------------------
  const topics: Record<string, number> = {};
  const topicNames: Record<string, string> = {};
  for (const [slug, name] of [
    ["drupal-cms", "Drupal CMS"],
    ["drupal-core", "Drupal core"],
    ["site-building", "Site building"],
    ["theming", "Theming"],
    ["accessibility", "Accessibility"],
    ["migration", "Migration"],
    ["events", "Events"],
    ["help-wanted", "Help wanted"],
    ["other", "Other"],
  ]) {
    topics[slug] = await topic(slug, name);
    topicNames[slug] = name;
  }

  // ---- Companies -----------------------------------------------------------------------------------------
  const companySubjects = await db.select({ id: subject.id, slug: subject.slug }).from(subject).where(and(eq(subject.kind, "company")));
  const companyId: Record<string, number> = {};
  for (const [slug, domain] of [
    ["harbour-labs", "harbourlabs.example"],
    ["brightfield-digital", "brightfield.example"],
    ["northgate-digital", "northgate.example"],
  ]) {
    const s = companySubjects.find((c) => c.slug === slug);
    if (!s) throw new Error(`Run the main seed first: company "${slug}" is missing.`);
    await db.insert(company).values({ subjectId: s.id, domain }).onConflictDoNothing();
    const [row] = await db.select({ id: company.id }).from(company).where(eq(company.subjectId, s.id)).limit(1);
    companyId[slug] = row.id;
  }
  // Harbour Labs pays for a verified page. The others stay Basic.
  await db
    .update(company)
    .set({
      verifiedAt: new Date(Date.UTC(2026, 9, 1, 9, 0)),
      about: "We build and look after Drupal CMS sites for universities and charities, and two of us help maintain Drupal CMS.",
      city: "[City]",
      website: "https://harbourlabs.example",
      careersUrl: "https://harbourlabs.example/careers",
    })
    .where(eq(company.id, companyId["harbour-labs"]));
  for (const slug of ["brightfield-digital", "northgate-digital"]) {
    await db.update(company).set({ verifiedAt: null, about: null, careersUrl: null }).where(eq(company.id, companyId[slug]));
  }

  // ---- Members ---------------------------------------------------------------------------------------------
  const [priyaUser] = await db.select({ id: user.id }).from(user).where(eq(user.email, "priya@example.com")).limit(1);
  const [leahUser] = await db.select({ id: user.id }).from(user).where(eq(user.email, "leah@example.com")).limit(1);
  if (!priyaUser || !leahUser) throw new Error("Run the main seed first: priya@example.com and leah@example.com are missing.");
  const harbour = (role: string, local: string) => ({
    headline: role,
    companyId: companyId["harbour-labs"],
    workEmail: `${local}@harbourlabs.example`,
    workEmailVerifiedAt: daysAgo(40),
  });
  const P = {
    priya: await member({ slug: "priya-nair", name: "Priya Nair", email: "priya@example.com" }),
    leah: await member({ slug: "leah-okoro", name: "Leah Okoro", email: "leah@example.com", description: "Independent" }),
    sofia: await member({ slug: "sofia-marin", name: "Sofia Marin", email: "sofia.marin@example.com", description: "Independent · Recipes" }),
    mei: await member({ slug: "mei-lin", name: "Mei Lin", email: "mei.lin@example.com", description: "Independent · LocalGov Drupal" }),
    ravi: await member({ slug: "ravi-menon", name: "Ravi Menon", email: "ravi.menon@example.com", description: "Brightfield Digital" }),
    aisha: await member({ slug: "aisha-rahman", name: "Aisha Rahman", email: "aisha.rahman@example.com", description: "Organiser, [DrupalCon name]" }),
    ines: await member({ slug: "ines-duarte", name: "Ines Duarte", email: "ines.duarte@example.com", description: "Maintainer, Drupal CMS · Harbour Labs" }),
    tomas: await member({ slug: "tomas-herrera", name: "Tomás Herrera", email: "tomas.herrera@example.com", description: "Site builder · Independent", extra: { headline: "Site builder" } }),
    kwame: await member({ slug: "kwame-asante", name: "Kwame Asante", email: "kwame.asante@example.com", description: "Northgate Digital · Accessibility" }),
    ama: await member({ slug: "ama-mensah", name: "Ama Mensah", email: "ama.mensah@example.com", description: "Front-end developer · Harbour Labs", extra: harbour("Front-end developer", "ama") }),
    joana: await member({ slug: "joana-pires", name: "Joana Pires", email: "joana.pires@example.com", description: "Site builder · Harbour Labs", extra: harbour("Site builder", "joana") }),
    sam: await member({ slug: "sam-whitfield", name: "Sam Whitfield", email: "sam.whitfield@example.com", description: "Project manager · Harbour Labs", extra: harbour("Project manager", "sam") }),
  };
  // A member who joined today: their answer waits for an editor (decision 9).
  const NEW = "seed-community-new";
  await db.delete(user).where(eq(user.id, NEW));
  await db.insert(user).values({ id: NEW, name: "[New member]", email: "new.member@example.com", role: "member", emailVerified: true, onboardedAt: now, tourDoneAt: now });

  // Priya: the board's bio and checked role; claimed on 14 Mar 2026. Leah joined through Priya's card.
  await db
    .update(user)
    .set({ bio: "I test Drupal admin screens with a screen reader and write up what breaks, with steps to reproduce. [Bio written by Priya]", headline: "Accessibility tester" })
    .where(eq(user.id, P.priya));
  await db.update(subject).set({ claimedAt: new Date(Date.UTC(2026, 2, 14, 10, 0)) }).where(eq(subject.slug, "priya-nair"));
  await db.update(user).set({ referredBy: P.priya }).where(and(eq(user.id, P.leah), isNull(user.referredBy)));

  // ---- Checked roles (the green tick) ---------------------------------------------------------------------
  const ROLES = [
    { userId: P.priya, role: "Contributor, Drupal core accessibility", checkedAgainst: "her issue credits on drupal.org", decidedAt: new Date(Date.UTC(2026, 2, 14, 11, 0)) },
    { userId: P.aisha, role: "Organiser, [DrupalCamp name]", checkedAgainst: "the event's published programme", decidedAt: daysAgo(10) },
    { userId: P.mei, role: "Maintainer, [module name]", checkedAgainst: "the project's page on drupal.org", decidedAt: daysAgo(20) },
  ];
  for (const r of ROLES) {
    await db.delete(roleCheck).where(and(eq(roleCheck.userId, r.userId), eq(roleCheck.role, r.role)));
  }
  const [editor] = await db.select({ id: user.id }).from(user).where(eq(user.email, "editor@example.com")).limit(1);
  await db.insert(roleCheck).values(ROLES.map((r) => ({ ...r, status: "confirmed" as const, decidedBy: editor?.id ?? null, createdAt: r.decidedAt })));

  // ---- Clear our own Asks rows ------------------------------------------------------------------------------
  const QUESTIONS: Question[] = [
    {
      key: "p1",
      by: P.leah,
      topic: "drupal-cms",
      daysAgo: 3,
      score: 11,
      title: 'Drupal CMS install shows "access denied" after picking a site template. Anyone else?',
      body: "Fresh install on [hosting], picked the [site template name] template, and every page shows access denied once the installer finishes. Drupal CMS 2.2.9.",
      solvedDaysAgo: 2,
      answers: [
        { by: P.ines, score: 8, solution: true, hoursLater: 2, body: "Update to 2.2.10 first. The installer failure after core 11.4.13 is fixed there, and the access denied page comes from the same bug. Then run the installer again on a clean database." },
        { by: P.ravi, score: 5, hoursLater: 3, body: "We saw the same on four staging sites the morning 11.4.13 landed. Updating to 2.2.10 fixed all four." },
        { by: P.tomas, score: 2, hoursLater: 5, body: "If you build from CI, pin the constraint to ^2.2.10 so a fresh build cannot pull 2.2.9 again." },
      ],
    },
    {
      key: "p2",
      by: P.tomas,
      topic: "site-building",
      daysAgo: 2,
      score: 8,
      title: "How do you keep config apart between dev, staging and production?",
      body: "Config split, environment settings files, or something else? I keep exporting dev-only modules by mistake. Drupal 11.",
      answers: [
        { by: P.kwame, score: 6, hoursLater: 1, body: "Config Split with one split per environment, and settings.php picks the split from an environment variable. Dev modules live only in the dev split." },
        { by: P.mei, score: 3, hoursLater: 4, body: "Same here, plus a CI check that fails the build if the production export contains a dev module." },
        { by: NEW, score: 1, held: true, hoursLater: 6, body: "I use different databases for each one and copy the config by hand when it changes." },
      ],
    },
    {
      key: "p3",
      by: P.sofia,
      topic: "accessibility",
      daysAgo: 4,
      score: 9,
      title: "Which admin theme works best with screen readers right now?",
      body: "Our editors include two screen reader users. Claro or Gin, or something else? Drupal CMS 2.2.",
      answers: [
        { by: P.priya, score: 7, hoursLater: 2, body: "Gin, with its current release. Its menus announce their state and the focus order follows the page. Test the media library with your editors first: that is where we still find problems." },
        { by: P.leah, score: 3, hoursLater: 6, body: "Claro has worked for our one screen reader user, though the toolbar takes some getting used to." },
      ],
    },
    {
      key: "p4",
      by: P.mei,
      topic: "help-wanted",
      daysAgo: 7,
      score: 6,
      title: "Looking for a co-maintainer for [module name] before the Drupal 12 port",
      body: "About [number] sites use it. I need help with tests and reviews before the port. Happy to pair on the first issues.",
      answers: [{ by: P.kwame, score: 2, hoursLater: 20, body: "I can review merge requests on Fridays. Tag me on the port issue." }],
    },
    {
      key: "p5",
      by: P.aisha,
      topic: "events",
      daysAgo: 4,
      score: 12,
      title: "Call for speakers: [DrupalCamp name] 2027. First-time speakers welcome",
      body: "Talks of 25 minutes, and we pair every first-time speaker with a mentor. The call closes on [date].",
      answers: [
        { by: P.ravi, score: 4, hoursLater: 3, body: "Is there a track for public sector case studies? We have one on moving councils to LocalGov Drupal." },
        { by: P.aisha, score: 3, hoursLater: 5, body: "Yes, under Community. Send it in." },
      ],
    },
    {
      key: "p6",
      by: P.ravi,
      topic: "migration",
      daysAgo: 9,
      score: 10,
      title: "Best way to migrate a Drupal 7 site with 40,000 nodes?",
      body: "Mostly articles and a few custom content types. Moving to Drupal 11. We have a month.",
      solvedDaysAgo: 8,
      answers: [
        { by: P.kwame, score: 9, solution: true, hoursLater: 3, body: "Use the core Migrate modules with Migrate Plus, run it in batches with Drush, and migrate files last. Do a full dry run on a copy first and time it." },
        { by: P.mei, score: 4, hoursLater: 7, body: "Map the custom content types on paper before writing any YAML. It saves days." },
      ],
    },
    {
      key: "p7",
      by: P.priya,
      topic: "accessibility",
      daysAgo: 15,
      score: 5,
      title: "How are you testing Drupal CMS site templates for accessibility?",
      body: "Automated checks catch some of it. How are people doing keyboard and screen reader checks across templates?",
      answers: [
        { by: P.leah, score: 3, hoursLater: 4, body: "We keep a short keyboard script per template and run it after every update." },
        { by: P.tomas, score: 2, hoursLater: 9, body: "axe in CI for every template, then a manual pass with NVDA on the three main page types." },
      ],
    },
    {
      key: "p8",
      by: P.aisha,
      topic: "accessibility",
      daysAgo: 16,
      score: 7,
      title: "Our camp's registration form fails with a keyboard. Where do we start?",
      body: "People can't reach the submit button without a mouse. Built with Webform on Drupal 10.",
      solvedDaysAgo: 1,
      answers: [
        { by: P.priya, score: 7, solution: true, hoursLater: 2, body: "Start with the tab order: a hidden honeypot field is taking focus and trapping it. Remove its tabindex, then check each step with a keyboard alone. Steps and fixes below." },
        { by: P.leah, score: 2, hoursLater: 6, body: "Check the date picker too. Ours could not be closed with Escape." },
      ],
    },
  ];
  const old = await db.select({ id: ask.id }).from(ask).where(inArray(ask.title, QUESTIONS.map((q) => q.title)));
  const oldIds = old.map((o) => o.id);
  if (oldIds.length) {
    const oldReceipts = await db.select({ id: standingReceipt.id, userId: standingReceipt.userId }).from(standingReceipt).where(inArray(standingReceipt.askId, oldIds));
    const oldAnswers = await db.select({ id: askAnswer.id }).from(askAnswer).where(inArray(askAnswer.askId, oldIds));
    const keys = [...oldReceipts.map((r) => `receipt:${r.id}`), ...oldAnswers.map((a) => `answer:${a.id}`)];
    if (keys.length) await db.delete(notification).where(inArray(notification.key, keys));
    if (oldReceipts.length) await db.delete(standingReceipt).where(inArray(standingReceipt.id, oldReceipts.map((r) => r.id)));
    await db.delete(ask).where(inArray(ask.id, oldIds)); // answers, votes, saves and reports go with them
  }

  // ---- Asks -------------------------------------------------------------------------------------------------
  const VOTERS = [P.leah, P.sofia, P.mei, P.ravi, P.aisha, P.ines, P.tomas, P.kwame, P.ama, P.joana, P.sam, P.priya];
  const votersFor = (author: string, n: number) => [author, ...VOTERS.filter((v) => v !== author)].slice(0, n);
  const made: Record<string, { askId: number; title: string; topicId: number; answers: { id: number; by: string; createdAt: Date }[] }> = {};
  for (const q of QUESTIONS) {
    const createdAt = daysAgo(q.daysAgo, 9, 10);
    const [a] = await db.insert(ask).values({ userId: q.by, title: q.title, body: q.body, topicId: topics[q.topic], createdAt }).returning({ id: ask.id });
    await db.insert(askVote).values(votersFor(q.by, q.score).map((u) => ({ askId: a.id, userId: u, value: 1 })));
    made[q.key] = { askId: a.id, title: q.title, topicId: topics[q.topic], answers: [] };
    for (const ans of q.answers) {
      const at = new Date(createdAt.getTime() + ans.hoursLater * 60 * 60 * 1000);
      const [row] = await db.insert(askAnswer).values({ askId: a.id, userId: ans.by, body: ans.body, createdAt: at }).returning({ id: askAnswer.id });
      made[q.key].answers.push({ id: row.id, by: ans.by, createdAt: at });
      await db.insert(answerVote).values(votersFor(ans.by, ans.score).map((u) => ({ answerId: row.id, userId: u, value: 1 })));
      if (ans.held) await db.insert(report).values({ askAnswerId: row.id, reason: HELD_REASON, createdAt: at });
      if (ans.solution) await db.update(ask).set({ solutionAnswerId: row.id }).where(eq(ask.id, a.id));
    }
  }
  // Priya saved one question; one down-vote shows the other arrow.
  await db.insert(askSave).values({ askId: made.p2.askId, userId: P.priya }).onConflictDoNothing();
  await db
    .insert(askVote)
    .values({ askId: made.p4.askId, userId: P.priya, value: -1 })
    .onConflictDoUpdate({ target: [askVote.askId, askVote.userId], set: { value: -1 } });

  // Solutions: +20 in the question's topic for the answer's author, with the asker's name in the why.
  const names = new Map((await db.select({ id: subject.userId, name: subject.name }).from(subject).where(inArray(subject.userId, Object.values(P)))).map((r) => [r.id, r.name]));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const priyaSlug = "priya-nair";
  for (const q of QUESTIONS.filter((x) => x.solvedDaysAgo !== undefined)) {
    const m = made[q.key];
    const sol = q.answers.findIndex((x) => x.solution);
    const answer = m.answers[sol];
    let at = daysAgo(q.solvedDaysAgo!, 12, 0);
    // Priya's solution counts this month, so the Today seed's November recap stays as it is.
    if (answer.by === P.priya && at < monthStart) at = new Date(now.getTime() - 5 * 60 * 1000);
    const [r] = await db
      .insert(standingReceipt)
      .values({
        userId: answer.by,
        topicId: m.topicId,
        kind: "solution",
        points: 20,
        askId: m.askId,
        why: `${names.get(q.by) ?? "The asker"} asked the question and marked your answer as the one that solved it. Each solution earns a fixed 20 points in its topic.`,
        createdAt: at,
      })
      .returning({ id: standingReceipt.id });
    if (answer.by === P.priya) {
      const topicName = topicNames[q.topic];
      await db.insert(notification).values({
        userId: P.priya,
        kind: "standing",
        key: `receipt:${r.id}`,
        title: `+20 in ${topicName}: your answer was marked as the solution`,
        body: `On ${m.title}`,
        href: `/people/${priyaSlug}#receipt-${r.id}`,
        data: { on: { title: m.title, href: `/asks/${m.askId}` } },
        createdAt: at,
      });
    }
  }

  // ---- Thank-you notes to Priya ----------------------------------------------------------------------------
  const NOTES = [
    {
      from: P.aisha,
      askId: made.p8.askId,
      body: "Priya's answer showed us why our registration form failed with a keyboard, with a fix for each step. It now works with a keyboard alone. Thank you.",
      at: daysAgo(1, 15, 0),
    },
    { from: P.mei, askId: null, body: "Thanks for sharing your screen reader test script. We ran it on our council's site this week and fixed two forms.", at: daysAgo(3, 11, 30) },
    { from: P.sofia, askId: made.p3.askId, body: "Your answer on admin themes saved our editors a week of trial and error. Thank you.", at: daysAgo(4, 18, 0) },
  ];
  await db.delete(thankYouNote).where(and(eq(thankYouNote.toUserId, P.priya), inArray(thankYouNote.body, NOTES.map((n) => n.body))));
  await db.insert(thankYouNote).values(NOTES.map((n) => ({ fromUserId: n.from, toUserId: P.priya, body: n.body, askId: n.askId, createdAt: n.at })));

  // ---- Articles that name people (In the news, Named in these articles) -------------------------------------
  const stories = await db.select({ id: story.id, slug: story.slug }).from(story).where(inArray(story.slug, ["wcag-2-2-session-admin-themes", "localgov-drupal-seeks-funding-for-foi-module", "council-moves-to-localgov-drupal", "drupal-cms-2-2-10-fixes-installer-failure"]));
  const storyId = (slug: string) => stories.find((s) => s.slug === slug)?.id;
  const [priyaSubject] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, priyaSlug)).limit(1);
  await db.insert(subject).values({ slug: "hannah-price", name: "Hannah Price", kind: "person", description: "product owner at [a member council]" }).onConflictDoNothing();
  const [hannah] = await db.select({ id: subject.id, userId: subject.userId }).from(subject).where(eq(subject.slug, "hannah-price")).limit(1);
  const NAMED = [
    { story: "wcag-2-2-session-admin-themes", subjectId: priyaSubject.id, role: "Quoted in this article", note: "Quoted on how the team tested the admin screens with a screen reader." },
    { story: "localgov-drupal-seeks-funding-for-foi-module", subjectId: hannah.id, role: "Quoted in this article", note: "Quoted on why councils want one module instead of many" },
    { story: "council-moves-to-localgov-drupal", subjectId: hannah.id, role: "Named in this article", note: "Named as the project's product owner" },
  ];
  for (const n of NAMED) {
    const id = storyId(n.story);
    if (!id) continue;
    await db.delete(storySubject).where(and(eq(storySubject.storyId, id), eq(storySubject.subjectId, n.subjectId)));
    await db.insert(storySubject).values({ storyId: id, subjectId: n.subjectId, role: n.role, note: n.note });
  }
  // Harbour Labs' line on the Drupal CMS article, if nobody has written one.
  const cms = storyId("drupal-cms-2-2-10-fixes-installer-failure");
  const harbourSubject = companySubjects.find((c) => c.slug === "harbour-labs")!;
  if (cms) {
    await db
      .update(storySubject)
      .set({ note: "Ines Duarte confirmed the fix in the thread, as a maintainer of Drupal CMS." })
      .where(and(eq(storySubject.storyId, cms), eq(storySubject.subjectId, harbourSubject.id), isNull(storySubject.note)));
  }

  // An honour shows on a profile; the Today seed makes this year's three, so add one only when missing.
  const [aishaSubject] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, "aisha-rahman")).limit(1);
  const [hasHonour] = await db.select({ id: honour.id }).from(honour).where(and(eq(honour.subjectId, aishaSubject.id), eq(honour.year, now.getUTCFullYear()))).limit(1);
  if (!hasHonour) await db.insert(honour).values({ year: now.getUTCFullYear(), subjectId: aishaSubject.id, reason: "Honoured for Accessibility", announcedAt: now });

  // ---- Notifications for Priya, one or more in every tab -----------------------------------------------------
  await db.delete(notification).where(and(eq(notification.userId, P.priya), like(notification.key, "community:%")));
  const cards = new Map(
    (
      await db
        .select({ id: subject.userId, name: subject.name, slug: subject.slug })
        .from(subject)
        .where(inArray(subject.userId, [P.ines, P.tomas, P.leah]))
    ).map((r) => [r.id, r]),
  );
  const actor = (id: string, byline: string, tick: string | null = null) => ({ name: cards.get(id)?.name ?? "A member", slug: cards.get(id)?.slug ?? null, byline, tick });
  const p7 = made.p7;
  const rows: (typeof notification.$inferInsert)[] = [
    {
      userId: P.priya,
      kind: "security",
      key: "community:sa-sample",
      title: "Security advisory for a project you follow",
      body: "[Contributed module you follow]: [SA-CONTRIB-2026-number], rated [Moderately critical]. Update to [fixed version]. We also sent this to your email.",
      href: "https://www.drupal.org/security",
      data: { actions: [{ label: "Read the advisory on drupal.org", href: "https://www.drupal.org/security", external: true }], chip: { label: "Projects you follow", href: "/follows" } },
      createdAt: daysAgo(2, 7, 12),
    },
    {
      userId: P.priya,
      kind: "answer",
      key: `answer:${p7.answers[1].id}`,
      title: `${cards.get(P.tomas)?.name ?? "Tomás Herrera"} answered your question`,
      body: `On ${p7.title} If it solves it, mark it as the solution.`,
      href: `/asks/${p7.askId}#answer-${p7.answers[1].id}`,
      data: { ask: p7.title, actor: actor(P.tomas, "Site builder · Independent"), actions: [{ label: "Open Asks", href: `/asks/${p7.askId}#answer-${p7.answers[1].id}` }] },
      createdAt: daysAgo(3, 9, 15),
    },
    {
      userId: P.priya,
      kind: "answer",
      key: `answer:${p7.answers[0].id}`,
      title: `${cards.get(P.leah)?.name ?? "Leah Okoro"} answered your question`,
      body: `On ${p7.title} If it solves it, mark it as the solution.`,
      href: `/asks/${p7.askId}#answer-${p7.answers[0].id}`,
      data: { ask: p7.title, actor: actor(P.leah, "Independent"), actions: [{ label: "Open Asks", href: `/asks/${p7.askId}#answer-${p7.answers[0].id}` }] },
      readAt: daysAgo(4, 8, 0),
      createdAt: daysAgo(5, 13, 0),
    },
    {
      userId: P.priya,
      kind: "report_outcome",
      key: "community:report-outcome",
      title: "A reply you reported was removed",
      body: "Reason given to its author: a personal attack. Handled by a moderator in 6 hours. The author can appeal.",
      href: null,
      readAt: daysAgo(3, 9, 0),
      createdAt: daysAgo(4, 18, 0),
    },
  ];
  // Replies to Priya's replies from the thread seed: "{name} replied to you".
  const mine = await db.select({ id: reply.id }).from(reply).where(and(eq(reply.userId, P.priya), eq(reply.status, "published")));
  if (mine.length) {
    const answers = await db
      .select({ id: reply.id, userId: reply.userId, body: reply.body, createdAt: reply.createdAt, slug: story.slug, title: story.title })
      .from(reply)
      .innerJoin(story, eq(story.id, reply.storyId))
      .where(and(inArray(reply.parentId, mine.map((m) => m.id)), eq(reply.status, "published"), sql`${reply.userId} <> ${P.priya}`));
    const who = new Map(
      (await db.select({ id: subject.userId, name: subject.name, slug: subject.slug }).from(subject).where(inArray(subject.userId, answers.map((a) => a.userId).concat("-")))).map((r) => [r.id, r]),
    );
    const users = new Map((await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, answers.map((a) => a.userId).concat("-")))).map((u) => [u.id, u.name]));
    for (const a of answers) {
      const name = who.get(a.userId)?.name ?? users.get(a.userId) ?? "A member";
      const quote = a.body.length > 160 ? `${a.body.slice(0, 157).trimEnd()}…` : a.body;
      await db.delete(notification).where(and(eq(notification.userId, P.priya), eq(notification.key, `reply:${a.id}`)));
      rows.push({
        userId: P.priya,
        kind: "reply",
        key: `reply:${a.id}`,
        title: `${name} replied to you`,
        body: `"${quote}" · on ${a.title}`,
        href: `/articles/${a.slug}#reply-${a.id}`,
        data: {
          quote,
          on: { title: a.title, href: `/articles/${a.slug}#reply-${a.id}` },
          actor: { name, slug: who.get(a.userId)?.slug ?? null, byline: a.userId === P.ines ? "Maintainer, Drupal CMS · Harbour Labs" : null, tick: null },
        },
        createdAt: a.createdAt,
      });
    }
  }
  await db.delete(notification).where(and(eq(notification.userId, P.priya), or(...rows.map((r) => eq(notification.key, r.key)))!));
  await db.insert(notification).values(rows);
}
