// Sample data for articles and the conversation under them (App-Thread, App-Welcome) and the Desk's review queues
// (App-Desk), after the main seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts thread
// Replies with tags, a Top insight that is also On the record, one held first reply, one open report, one proposed
// correction and one pending role check, matching the boards. Times are relative to when the seed runs.
// Wave 2: sample AI triage on the open report and the held reply (an editor still decides), a note from a reporter,
// one removed reply with an open appeal (MO-03), and one sample Tribute article with its consent line (PL-02).
// Safe to run twice: it deletes its own replies, report, correction and role checks first (by their exact text),
// and only adds members and companies that are missing. Members it adds have ids starting "seed-thread-".
// People another area already linked to a person subject (for example Ravi Menon from the live seed) are reused.
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReplyTag } from "@/db/schema";
import { joinReason } from "@/components/report/reasons";

const { user, subject, company, story, storySubject, reply, replyTag, report, correction, roleCheck, standingReceipt, appeal } = schema;

const EDITOR = "seed-editor";
const PRIYA = "seed-priya";
const LEAH = "seed-leah";

const mins = (n: number) => new Date(Date.now() - n * 60_000);
const hours = (n: number) => mins(n * 60);

async function storyId(slug: string): Promise<number> {
  const [row] = await db.select({ id: story.id }).from(story).where(eq(story.slug, slug)).limit(1);
  if (!row) throw new Error(`Run the main seed first: article "${slug}" is missing.`);
  return row.id;
}

async function subjectId(slug: string): Promise<number | null> {
  const [row] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, slug)).limit(1);
  return row?.id ?? null;
}

// A company row for a company subject, so "Harbour Labs" can show as a member's employer. Only added when missing.
async function companyFor(slug: string, domain: string): Promise<number | null> {
  const sid = await subjectId(slug);
  if (!sid) return null;
  await db.insert(company).values({ subjectId: sid, domain }).onConflictDoNothing();
  const [row] = await db.select({ id: company.id }).from(company).where(eq(company.subjectId, sid)).limit(1);
  return row?.id ?? null;
}

type Extra = { headline?: string | null; companyId?: number | null; createdAt?: Date };

// The member behind a person subject: reuse one another area linked, else one with the same email, else add our own
// and link it. Profile details are filled in only where they are still empty.
async function member(key: string, name: string, email: string, extra: Extra = {}, personSlug?: string): Promise<string> {
  const [s] = personSlug
    ? await db.select({ id: subject.id, userId: subject.userId }).from(subject).where(eq(subject.slug, personSlug)).limit(1)
    : [];
  let id = s?.userId ?? null;
  if (!id) {
    const [same] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
    id = same?.id ?? null;
  }
  if (!id) {
    id = `seed-thread-${key}`;
    const at = extra.createdAt ?? new Date("2026-09-01T09:00:00Z");
    await db
      .insert(user)
      .values({ id, name, email, role: "member", emailVerified: true, onboardedAt: at, tourDoneAt: at, createdAt: at })
      .onConflictDoNothing();
  }
  if (s && !s.userId) await db.update(subject).set({ userId: id }).where(and(eq(subject.id, s.id), isNull(subject.userId)));
  if (extra.headline) await db.update(user).set({ headline: extra.headline }).where(and(eq(user.id, id), isNull(user.headline)));
  if (extra.companyId) {
    await db
      .update(user)
      .set({ companyId: extra.companyId, workEmailVerifiedAt: new Date("2026-10-01T09:00:00Z") })
      .where(and(eq(user.id, id), isNull(user.companyId)));
  }
  return id;
}

const BODY = {
  tomas:
    "Hit this on three client sites the day 11.4.13 landed. The exact error, the workaround that held until the patch, and the issue link are in the thread.",
  ines: "Confirmed. The fix is in 2.2.10. If you're on 2.2.9, update before you run the installer again. The release notes list what changed.",
  ravi: "We hit the failure on four staging sites the morning 11.4.13 landed and reported it in the issue queue. Thanks to everyone who tested the patch.",
  sofia: "Did you need to clear caches after updating, or did the update alone fix it?",
  kwame: "For anyone building from CI: set the constraint to ^2.2.10 so a fresh build cannot pull 2.2.9 again.",
  mei: "Does this affect sites set up with the Drupal CMS launcher too, or only Composer installs?",
  inesToMei: "Good question. We'll add the answer to the release notes today.",
  marco: "Whoever signed off this migration plan has never run a real project on GitLab. Pure incompetence.",
  priyaDa:
    "Before the new site goes live, could someone test the new issue queue with a screen reader? I have a short script I use for admin themes and can share it.",
  inesToPriya: "Agreed on testing the issue queue with a screen reader first. Can you share the script? We will run it before the merge.",
  femi: "Our council would put money in if the module keeps a log of every redaction. Is there a list of councils that have pledged so far?",
  priyaFoi: "The [council name] team published their FOI workflow last year. Worth checking before the module scope is fixed, so the log covers what they already record.",
  priyaWcag: "Focus appearance was the one most of our admin pages missed. Gin passed after the last update; Claro needed two small overrides.",
  leahRemoved: "Everyone knows the 11.4.13 release was rushed out to hit a conference date. That is the real story here.",
};
const MEI_NOTE = "It names the people who wrote the plan in the issue queue, so everyone knows who it means.";
const LEAH_APPEAL =
  "I was not attacking anyone. Two maintainers said in the release thread that the date was moved forward for DrupalCon. I can link both comments if that helps.";
const TRIBUTE_SLUG = "sample-tribute-maintainer-twelve-years";
const CORRECTION_TEXT = "The article says the failure started with core 11.4.13. The issue on drupal.org says [11.4.12] is affected too. Please check.";
const ROLE_LUKAS = "Maintainer, [module name]";
const ROLE_INES = "Maintainer, Drupal CMS";

export default async function seed() {
  // ---- Articles and the people in them --------------------------------------------------------------
  const cms = await storyId("drupal-cms-2-2-10-fixes-installer-failure");
  const da = await storyId("drupal-association-plans-one-website");
  const foi = await storyId("localgov-drupal-seeks-funding-for-foi-module");
  const wcag = await storyId("wcag-2-2-session-admin-themes");
  const stories = [cms, da, foi, wcag];

  const harbour = await companyFor("harbour-labs", "harbourlabs.example");
  const brightfield = await companyFor("brightfield-digital", "brightfield.example");
  const northgate = await companyFor("northgate-digital", "northgate.example");

  const ines = await member("ines", "Ines Duarte", "ines.duarte@example.com", { companyId: harbour }, "ines-duarte");
  const ravi = await member("ravi", "Ravi Menon", "ravi.menon@example.com", { companyId: brightfield }, "ravi-menon");
  const tomas = await member("tomas", "Tomás Herrera", "tomas.herrera@example.com", { headline: "Site builder" }, "tomas-herrera");
  const kwame = await member("kwame", "Kwame Asante", "kwame.asante@example.com", { companyId: northgate }, "kwame-asante");
  const mei = await member("mei", "Mei Lin", "mei.lin@example.com", {}, "mei-lin");
  const sofia = await member("sofia", "Sofia Marin", "sofia.marin@example.com", {}, "sofia-marin");
  const marco = await member("marco", "Marco Bellini", "marco.bellini@example.com");
  const lukas = await member("lukas", "Lukas Berger", "lukas.berger@example.com");
  // Joined today: the Desk shows "[Council name] · joined today". Created fresh on each run.
  await db.delete(user).where(eq(user.id, "seed-thread-femi"));
  const femi = await member("femi", "Femi Adeyemi", "femi.adeyemi@example.com", { headline: "[Council name]", createdAt: mins(25) });

  // "Quoted in this article" for the two people quoted in the Drupal CMS article (Ines has a checked role instead).
  for (const slug of ["ravi-menon", "tomas-herrera", "ines-duarte"]) {
    const sid = await subjectId(slug);
    if (sid) await db.update(storySubject).set({ role: "Quoted in this article" }).where(and(eq(storySubject.storyId, cms), eq(storySubject.subjectId, sid), isNull(storySubject.role)));
  }

  // ---- Clear our own rows ---------------------------------------------------------------------------
  const mine = await db
    .select({ id: reply.id })
    .from(reply)
    .where(and(inArray(reply.storyId, stories), inArray(reply.body, Object.values(BODY))));
  const mineIds = mine.map((r) => r.id);
  if (mineIds.length) {
    await db.delete(standingReceipt).where(inArray(standingReceipt.replyId, mineIds));
    await db.delete(reply).where(inArray(reply.id, mineIds)); // tags and reports go with them
  }
  await db.delete(correction).where(and(eq(correction.storyId, cms), eq(correction.text, CORRECTION_TEXT)));
  await db.delete(roleCheck).where(and(inArray(roleCheck.userId, [ines, lukas]), inArray(roleCheck.role, [ROLE_INES, ROLE_LUKAS])));

  // ---- Role checks: Ines confirmed (green tick), Lukas waiting on the Desk ---------------------------
  await db.insert(roleCheck).values([
    {
      userId: ines,
      role: ROLE_INES,
      checkedAgainst: "the project's page on drupal.org",
      evidenceUrl: "https://www.drupal.org/project/drupal_cms",
      status: "confirmed",
      decidedBy: EDITOR,
      decidedAt: new Date("2026-11-20T10:00:00Z"),
      createdAt: new Date("2026-11-20T09:00:00Z"),
    },
    {
      userId: lukas,
      role: ROLE_LUKAS,
      checkedAgainst: "drupal.org lists [username] as a maintainer of [module name]",
      status: "pending",
      createdAt: hours(2),
    },
  ]);

  // ---- Replies --------------------------------------------------------------------------------------
  type New = { key: string; storyId: number; userId: string; body: string; at: Date; parent?: string; status?: "published" | "held" | "removed" };
  const rows: New[] = [
    { key: "tomas", storyId: cms, userId: tomas, body: BODY.tomas, at: hours(5) },
    { key: "ines", storyId: cms, userId: ines, body: BODY.ines, at: hours(2) },
    { key: "ravi", storyId: cms, userId: ravi, body: BODY.ravi, at: hours(3) },
    { key: "sofia", storyId: cms, userId: sofia, body: BODY.sofia, at: hours(1), parent: "ravi" },
    { key: "kwame", storyId: cms, userId: kwame, body: BODY.kwame, at: mins(125) },
    { key: "mei", storyId: cms, userId: mei, body: BODY.mei, at: mins(50) },
    { key: "inesToMei", storyId: cms, userId: ines, body: BODY.inesToMei, at: mins(40), parent: "mei" },
    { key: "priyaDa", storyId: da, userId: PRIYA, body: BODY.priyaDa, at: hours(4) },
    { key: "inesToPriya", storyId: da, userId: ines, body: BODY.inesToPriya, at: hours(3), parent: "priyaDa" },
    { key: "marco", storyId: da, userId: marco, body: BODY.marco, at: hours(1) },
    { key: "priyaFoi", storyId: foi, userId: PRIYA, body: BODY.priyaFoi, at: hours(6) },
    { key: "femi", storyId: foi, userId: femi, body: BODY.femi, at: mins(18), status: "held" },
    { key: "priyaWcag", storyId: wcag, userId: PRIYA, body: BODY.priyaWcag, at: hours(26) },
    { key: "leahRemoved", storyId: cms, userId: LEAH, body: BODY.leahRemoved, at: hours(22), status: "removed" },
  ];
  const ids: Record<string, number> = {};
  for (const r of rows) {
    const [row] = await db
      .insert(reply)
      .values({
        storyId: r.storyId,
        userId: r.userId,
        body: r.body,
        parentId: r.parent ? ids[r.parent] : null,
        status: r.status ?? "published",
        createdAt: r.at,
        updatedAt: r.at,
      })
      .returning({ id: reply.id });
    ids[r.key] = row.id;
  }

  // Tomás's reply is the Top insight, pinned by the editor and On the record (+15 Standing in the article's topic).
  const pinnedAt = hours(4);
  await db.update(reply).set({ pinnedBy: EDITOR, pinnedAt, onRecordBy: EDITOR, onRecordAt: pinnedAt }).where(eq(reply.id, ids.tomas));
  const [topic] = await db
    .select({ id: subject.id })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(and(eq(storySubject.storyId, cms), eq(subject.kind, "topic")))
    .limit(1);
  const [primary] = topic ? [topic] : await db.select({ id: storySubject.subjectId }).from(storySubject).where(eq(storySubject.storyId, cms)).limit(1);
  const [cmsRow] = await db.select({ title: story.title }).from(story).where(eq(story.id, cms));
  if (primary) {
    await db.insert(standingReceipt).values({
      userId: tomas,
      topicId: primary.id,
      kind: "on_the_record",
      points: 15,
      replyId: ids.tomas,
      storyId: cms,
      why: `An editor marked your reply on "${cmsRow.title}" On the record.`,
      createdAt: pinnedAt,
    });
  }

  // ---- Tags, by members other than the author (and not Priya or Leah, so their buttons start unpressed) -----
  const others = await db.select({ id: user.id }).from(user).where(like(user.id, "seed-%"));
  const pool = [ines, ravi, tomas, kwame, mei, sofia, marco, lukas, "seed-harbour", "seed-brightfield", "seed-northgate", ...others.map((o) => o.id)].filter(
    (id, i, all) => all.indexOf(id) === i && id !== PRIYA && id !== LEAH && id !== EDITOR && id !== femi,
  );
  const counts: Record<string, [number, number, number, number]> = {
    tomas: [5, 3, 0, 0],
    ines: [6, 4, 1, 0],
    ravi: [2, 5, 0, 0],
    kwame: [3, 5, 2, 0],
    mei: [0, 0, 1, 0],
    inesToMei: [1, 0, 0, 0],
    priyaDa: [6, 4, 0, 1],
    inesToPriya: [2, 1, 0, 0],
    priyaFoi: [3, 1, 1, 0],
    priyaWcag: [2, 2, 0, 0],
  };
  const authorOf = Object.fromEntries(rows.map((r) => [r.key, r.userId]));
  const tagKeys: ReplyTag[] = ["helped", "backed", "new", "changed"];
  const tagRows: (typeof replyTag.$inferInsert)[] = [];
  for (const [key, n] of Object.entries(counts)) {
    const taggers = pool.filter((id) => id !== authorOf[key]);
    tagKeys.forEach((tag, t) => {
      for (let i = 0; i < n[t]; i++) tagRows.push({ replyId: ids[key], userId: taggers[(i + t) % taggers.length], tag, createdAt: mins(30 + i) });
    });
  }
  if (tagRows.length) await db.insert(replyTag).values(tagRows).onConflictDoNothing();

  // ---- One open report: two members reported Marco's reply as a personal attack ----------------------
  // Mei added a note. Sample AI triage suggests removing it; it is only shown to the editor, who decides.
  await db.insert(report).values([
    { reporterId: mei, replyId: ids.marco, reason: joinReason("a personal attack", MEI_NOTE), createdAt: mins(41) },
    {
      reporterId: sofia,
      replyId: ids.marco,
      reason: "a personal attack",
      createdAt: mins(38),
      triage: "remove",
      triageReason: "Calls the plan's authors incompetent rather than arguing with the plan (rule 2).",
    },
  ]);
  await db
    .update(reply)
    .set({ triage: "keep", triageReason: "An on-topic question about the module, with no rule broken." })
    .where(eq(reply.id, ids.femi));

  // ---- A removed reply and its open appeal (MO-03): Leah's reply, removed by the editor under rule 3 -----
  const removedAt = hours(20);
  await db
    .update(reply)
    .set({
      reviewNote: "Rule 3: Back up what you claim. Please link a source for the release date claim.",
      reviewedBy: EDITOR,
      reviewedAt: removedAt,
      updatedAt: removedAt,
    })
    .where(eq(reply.id, ids.leahRemoved));
  await db.insert(appeal).values({ userId: LEAH, kind: "removal", replyId: ids.leahRemoved, text: LEAH_APPEAL, createdAt: hours(3) });

  // ---- A sample Tribute (PL-02): published with the consent of the people named in consentNote ----------
  await db.delete(story).where(eq(story.slug, TRIBUTE_SLUG));
  const tributeAt = hours(24 * 9);
  await db.insert(story).values({
    slug: TRIBUTE_SLUG,
    title: "[Name], who looked after [module name] for twelve years",
    summary: "[Name] answered issues, reviewed patches and mentored new contributors for [module name] from [year]. Colleagues remember the work.",
    body: "[Name] became a maintainer of [module name] in [year] and stayed with it through four major versions of Drupal.\n\nColleagues at [company] and in the issue queue remember patient reviews, clear release notes and time given to first-time contributors.\n\n[Details to confirm with the family before publication.]",
    kind: "Tribute",
    author: "[Editor name]",
    status: "published",
    isSample: true,
    readMinutes: 2,
    consentNote: "[Name]'s family and the [module name] maintainers",
    publishedAt: tributeAt,
    createdAt: tributeAt,
    updatedAt: tributeAt,
  });

  // ---- One proposed correction, from Ravi, who is quoted in the article -----------------------------
  await db.insert(correction).values({
    storyId: cms,
    text: CORRECTION_TEXT,
    proposedBy: "Ravi Menon",
    proposedByUserId: ravi,
    proposedTitle: cmsRow.title,
    sourceLabel: "Drupal CMS 2.2.10 release notes",
    sourceUrl: "https://www.drupal.org/project/drupal_cms/releases/2.2.10",
    status: "proposed",
    createdAt: mins(6),
  });

  // The main seed's accepted correction: proposed by Ravi, accepted by the editor, with its Standing receipt.
  const [accepted] = await db
    .select({ id: correction.id, decidedAt: correction.decidedAt, createdAt: correction.createdAt })
    .from(correction)
    .where(and(eq(correction.storyId, cms), eq(correction.status, "accepted"), eq(correction.proposedBy, "Ravi Menon")))
    .limit(1);
  if (accepted) {
    await db
      .update(correction)
      .set({ proposedByUserId: ravi, decidedBy: EDITOR, decidedAt: accepted.decidedAt ?? accepted.createdAt })
      .where(eq(correction.id, accepted.id));
    const [has] = await db.select({ id: standingReceipt.id }).from(standingReceipt).where(eq(standingReceipt.correctionId, accepted.id)).limit(1);
    if (!has && primary) {
      await db.insert(standingReceipt).values({
        userId: ravi,
        topicId: primary.id,
        kind: "correction",
        points: 20,
        correctionId: accepted.id,
        storyId: cms,
        why: `Your correction to "${cmsRow.title}" was accepted by an editor and logged on the article.`,
        createdAt: accepted.decidedAt ?? accepted.createdAt,
      });
    }
  }
}
