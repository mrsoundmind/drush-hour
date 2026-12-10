// Seeds the database with the canvas sample content. Every story is marked is_sample and the UI labels it
// "Sample data". Square brackets mark details nobody has confirmed. Dates are relative to now (UTC), so the
// edition always looks current. This wipes app data: development and test databases only.
//
//   npm run db:seed                                   sample content (refused once real articles exist)
//   npm run db:seed -- --reference-only               only the topics, versions and Drupal projects; wipes nothing
//   npm run db:seed -- --wipe-real <database name>    sample content even over real articles, which it deletes
import { existsSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, bidCloseMoment, utcDate } from "@/lib/dates";

if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed a production database.");

const now = new Date();
const today = utcDate(now);
const at = (isoDate: string, time: string) => new Date(`${isoDate}T${time}:00Z`);

const subjects: { slug: string; name: string; kind: schema.FollowKind; description?: string }[] = [
  // Topics
  { slug: "accessibility", name: "Accessibility", kind: "topic" },
  { slug: "ai", name: "AI", kind: "topic" },
  { slug: "drupal-cms", name: "Drupal CMS", kind: "topic" },
  { slug: "drupal-core", name: "Drupal core", kind: "topic" },
  { slug: "security", name: "Security", kind: "topic" },
  { slug: "recipes", name: "Recipes", kind: "topic" },
  { slug: "site-building", name: "Site building", kind: "topic" },
  { slug: "front-end", name: "Front end", kind: "topic" },
  { slug: "localgov-drupal", name: "LocalGov Drupal", kind: "topic" },
  { slug: "events", name: "Events", kind: "topic" },
  { slug: "community", name: "Community", kind: "topic" },
  { slug: "drupal-association", name: "Drupal Association", kind: "topic" },
  { slug: "tutorials", name: "Tutorials", kind: "topic" },
  // Drupal versions
  { slug: "drupal-11", name: "Drupal 11", kind: "version" },
  { slug: "drupal-10", name: "Drupal 10", kind: "version" },
  { slug: "drupal-cms-2", name: "Drupal CMS 2", kind: "version" },
  { slug: "drupal-7", name: "Drupal 7", kind: "version", description: "Support ended on 5 January 2025." },
  // Projects
  { slug: "module-placeholder", name: "[Contributed module you follow]", kind: "module", description: "[machine_name]" },
  { slug: "webform", name: "Webform", kind: "module", description: "webform · forms and surveys" },
  { slug: "paragraphs", name: "Paragraphs", kind: "module", description: "paragraphs · content components" },
  { slug: "metatag", name: "Metatag", kind: "module", description: "metatag · meta tags for search and sharing" },
  { slug: "pathauto", name: "Pathauto", kind: "module", description: "pathauto · automatic URL aliases" },
  { slug: "gin", name: "Gin Admin Theme", kind: "module", description: "gin · admin theme" },
  { slug: "search-api", name: "Search API", kind: "module", description: "search_api · site search" },
  // People
  { slug: "ines-duarte", name: "Ines Duarte", kind: "person", description: "Maintainer, Drupal CMS · Harbour Labs" },
  { slug: "ravi-menon", name: "Ravi Menon", kind: "person", description: "Brightfield Digital" },
  { slug: "tomas-herrera", name: "Tomás Herrera", kind: "person", description: "Site builder · Independent" },
  { slug: "kwame-asante", name: "Kwame Asante", kind: "person", description: "Northgate Digital · Accessibility" },
  { slug: "mei-lin", name: "Mei Lin", kind: "person", description: "Independent · LocalGov Drupal" },
  // Companies
  { slug: "harbour-labs", name: "Harbour Labs", kind: "company", description: "Drupal agency" },
  { slug: "brightfield-digital", name: "Brightfield Digital", kind: "company", description: "Drupal agency · public sector" },
  { slug: "northgate-digital", name: "Northgate Digital", kind: "company", description: "Drupal agency · accessibility audits" },
  // Events
  { slug: "drupalcon", name: "[DrupalCon name]", kind: "event", description: "[Dates and city to confirm]" },
  { slug: "camp-2027", name: "[Camp name] 2027", kind: "event", description: "Asks open: speakers and reviewers" },
];

// Article images (1200 x 628, also the share preview), in public/images/articles. Four come from the canvas;
// the rest are drawn in the same style. Square brackets mark details nobody has confirmed.
const IMAGE_ALT: Record<string, string> = {
  "drupal-cms-2-2-10-fixes-installer-failure": "Drupal CMS 2.2.10, installer fixed, beside a terminal showing a clean install",
  "drupal-association-plans-one-website": "Three Drupal Association sites joining into one website",
  "localgov-drupal-seeks-funding-for-foi-module": "Freedom of information requests flowing into one shared disclosure module",
  "security-update-module-placeholder": "Security advisory: update now, [risk level] risk, [module name]",
  "drupal-10-end-of-life": "Drupal 10 end of life",
  "wcag-2-2-session-admin-themes": "WCAG 2.2 and Drupal admin themes",
  "drupalcon-day-2-decided": "[DrupalCon name], Day 2",
  "localgov-foi-module-councils-pledge": "[N] councils pledge to the LocalGov Drupal FOI module",
  "council-moves-to-localgov-drupal": "[A council] moves to LocalGov Drupal",
  "drupal-7-end-of-life-date-set": "Drupal 7 end of life: 5 January 2025",
  "installer-file-permissions-2023": "The Drupal installer and file permissions, 2023",
  "drupal-7-77-hotfix": "Drupal 7.77, one day after 7.76",
};

type StorySeed = {
  slug: string;
  title: string;
  summary: string;
  body: string;
  kind: string;
  author: string;
  status: "draft" | "ready" | "published";
  readMinutes: number;
  publishedAt: Date | null;
  subjects: string[]; // first is the kicker
  sources: { label: string; url: string }[];
  corrections?: { text: string; proposedBy?: string }[];
};

const stories: StorySeed[] = [
  {
    slug: "drupal-cms-2-2-10-fixes-installer-failure",
    title: "Drupal CMS 2.2.10 fixes installer failure after core 11.4.13",
    summary:
      "A point release resolves an installer failure that followed Drupal core 11.4.13. Site builders in the thread compare notes on the fix.",
    body: [
      "Drupal CMS 2.2.10 fixes a failure that stopped new sites from installing after Drupal core 11.4.13. According to the release notes, people setting up a new site saw an access-denied error straight after choosing a site template. The release came out on 19 November, the day after the core update.",
      "## Who is affected",
      "Only new installations. Sites already running Drupal CMS were not affected. The release also carries [three other fixes, to list from the release notes].",
      "## What changed in core",
      "Drupal core 11.4.13, a security release published on 18 November, changed how the installer treats a settings.php file it cannot write to. The installer used to try to fix the file's permissions itself; now it stops with an error. The core release notes say existing sites are unaffected, but every new installation is.",
      "The Drupal CMS release notes do not say that this change caused the access-denied error, so the link between the two is not confirmed.",
      "## What to do",
      "If you build new sites from Drupal CMS, install 2.2.10 or later. Separately, the core security advisory asks sites on 11.4.x to update to 11.4.13, and sites on 11.3.x to move to 11.3.22.",
    ].join("\n\n"),
    kind: "Report",
    author: "[Editor name]",
    status: "published",
    readMinutes: 1,
    publishedAt: at(addDays(today, -1), "14:00"),
    subjects: ["drupal-cms", "drupal-core", "drupal-11", "drupal-cms-2", "ines-duarte", "ravi-menon", "tomas-herrera", "harbour-labs"],
    sources: [
      { label: "Drupal CMS releases, drupal.org", url: "https://www.drupal.org/project/drupal_cms/releases" },
      { label: "Drupal core releases, drupal.org", url: "https://www.drupal.org/project/drupal/releases" },
    ],
    corrections: [{ text: "An earlier version gave the wrong release number for the fix.", proposedBy: "Ravi Menon" }],
  },
  {
    slug: "drupal-association-plans-one-website",
    title: "Drupal Association plans one website as the GitLab migration advances",
    summary:
      "The Drupal Association plans to bring its separate websites together as one, while the move of Drupal's code hosting to GitLab continues.",
    body: [
      "The Drupal Association plans to bring its separate websites together as one site, according to [the Association's announcement, to link]. The work runs alongside the move of Drupal's code hosting and issue queues to GitLab, which [stage of the migration, to confirm].",
      "## What changes for contributors",
      "[What moves first, and when, from the announcement.] Nothing changes for site owners running Drupal today.",
      "## What is not decided",
      "The announcement does not give a date for the single site. [Ask the Association whether drupal.org project pages keep their addresses.]",
    ].join("\n\n"),
    kind: "Report",
    author: "[Editor name]",
    status: "published",
    readMinutes: 3,
    publishedAt: at(addDays(today, -1), "10:30"),
    subjects: ["community", "kwame-asante"],
    sources: [{ label: "Drupal Association news, drupal.org", url: "https://www.drupal.org/association" }],
  },
  {
    slug: "localgov-drupal-seeks-funding-for-foi-module",
    title: "LocalGov Drupal seeks funding for a shared FOI disclosure module",
    summary:
      "Councils on LocalGov Drupal want one module for publishing Freedom of Information disclosures, and are looking for funders to build it.",
    body: [
      "Councils that run LocalGov Drupal want to build one shared module for publishing Freedom of Information disclosures, instead of each council keeping its own, according to [the proposal, to link]. They are looking for funders.",
      "## What the module would do",
      "[Scope from the proposal: publishing a disclosure log, redaction notes and search.]",
      "## Who is behind it",
      "[Which councils have signed the proposal, and how much funding it asks for, to confirm with the LocalGov Drupal team.]",
    ].join("\n\n"),
    kind: "Report",
    author: "[Editor name]",
    status: "published",
    readMinutes: 2,
    publishedAt: at(addDays(today, -1), "09:15"),
    subjects: ["localgov-drupal", "community", "mei-lin"],
    sources: [{ label: "LocalGov Drupal", url: "https://localgovdrupal.org" }],
  },
  {
    slug: "wcag-2-2-session-admin-themes",
    title: "WCAG 2.2 session at [DrupalCon name]: what changes for Drupal admin themes",
    summary:
      "A conference session walked through the WCAG 2.2 criteria that Drupal admin themes most often miss. Speakers pointed to focus appearance and drag-and-drop alternatives.",
    body: [
      "A session at [DrupalCon name] on Day 2 looked at how Drupal admin themes measure up against WCAG 2.2, the version of the Web Content Accessibility Guidelines published by the W3C in October 2023.",
      "## What the speakers found",
      "[Speaker names and findings to confirm from the session recording.] Two criteria came up most: focus not obscured, and an alternative to dragging for anything that can be reordered.",
      "## What it means for Gin",
      "[Whether the Gin maintainers have an open issue for the drag-and-drop criterion, to confirm.]",
    ].join("\n\n"),
    kind: "From the rooms",
    author: "[Reporter name]",
    status: "published",
    readMinutes: 2,
    publishedAt: at(today, "06:10"),
    subjects: ["accessibility", "events", "gin", "drupalcon", "kwame-asante", "northgate-digital"],
    sources: [{ label: "WCAG 2.2, W3C", url: "https://www.w3.org/TR/WCAG22/" }],
  },
  {
    slug: "security-update-module-placeholder",
    title: "Security update for [module name]: [risk level] risk",
    summary:
      "A security advisory for [module name] was published on drupal.org. Sites that use it should update to the fixed version.",
    body: [
      "drupal.org published a security advisory for [module name], [SA-CONTRIB-YYYY-NNN]. The advisory rates the risk as [risk level].",
      "## Who is affected",
      "Sites running [affected versions]. The fixed version is [fixed version].",
      "## What to do",
      "Update to the fixed version. The advisory has the full details and is the source to trust over this summary.",
    ].join("\n\n"),
    kind: "Security advisory",
    author: "Posted from drupal.org",
    status: "published",
    readMinutes: 1,
    publishedAt: at(today, "05:40"),
    subjects: ["security", "module-placeholder"],
    sources: [{ label: "Security advisories for contributed projects, drupal.org", url: "https://www.drupal.org/security/contrib" }],
  },
  {
    slug: "drupal-10-end-of-life",
    title: "Drupal 10 reaches end of life next Wednesday",
    summary:
      "Security support for Drupal 10 ends [date to confirm against the core release schedule]. Here is what that means for sites still on it.",
    body: [
      "Security support for Drupal 10 ends on [date], according to the core release schedule on drupal.org.",
      "## What ends",
      "[What stops after the date: security releases, bug fixes.]",
      "## What to do",
      "Plan the move to Drupal 11. [Link the upgrade guide.]",
    ].join("\n\n"),
    kind: "Explainer",
    author: "[Reporter name]",
    status: "ready",
    readMinutes: 3,
    publishedAt: null,
    subjects: ["drupal-core", "drupal-10", "drupal-11"],
    sources: [{ label: "Drupal core release cycle, drupal.org", url: "https://www.drupal.org/about/core/policies/core-release-cycles/schedule" }],
  },
  {
    slug: "drupalcon-day-2-decided",
    title: "[DrupalCon name] closes: what Day 2 decided",
    summary: "The main decisions from the second day of [DrupalCon name], from the keynote to the contribution room.",
    body: ["[Report due at 22:00 UTC.]"].join("\n\n"),
    kind: "Report",
    author: "[Reporter name]",
    status: "draft",
    readMinutes: 4,
    publishedAt: null,
    subjects: ["events", "drupalcon"],
    sources: [],
  },
  {
    slug: "localgov-foi-module-councils-pledge",
    title: "LocalGov Drupal FOI module: [N] councils pledge",
    summary: "[N] councils have pledged money towards the shared FOI disclosure module.",
    body: ["[Follow-up to the funding story. Waiting on one quote.]"].join("\n\n"),
    kind: "Follow-up",
    author: "[Reporter name]",
    status: "ready",
    readMinutes: 2,
    publishedAt: null,
    subjects: ["localgov-drupal", "mei-lin"],
    sources: [],
  },
  {
    slug: "council-moves-to-localgov-drupal",
    title: "[A council] moves its website to LocalGov Drupal",
    summary: "[A council] has rebuilt its website on LocalGov Drupal, the shared distribution for UK councils.",
    body: [
      "[A council] has moved its website to LocalGov Drupal, the distribution that UK councils build and maintain together.",
      "[Details of the move to confirm with the council's web team.]",
    ].join("\n\n"),
    kind: "Report",
    author: "[Reporter name]",
    status: "published",
    readMinutes: 2,
    publishedAt: new Date("2026-09-18T09:00:00Z"),
    subjects: ["localgov-drupal"],
    sources: [{ label: "LocalGov Drupal", url: "https://localgovdrupal.org" }],
  },
  {
    slug: "drupal-7-end-of-life-date-set",
    title: "Drupal 7 end of life set for 5 January 2025",
    summary: "The Drupal Security Team gave Drupal 7 a final end-of-life date: 5 January 2025.",
    body: [
      "Drupal 7 will reach end of life on 5 January 2025, according to a public service announcement from the Drupal Security Team.",
      "## What ends",
      "After that date there are no more security releases for Drupal 7 core or its contributed projects from the Security Team.",
      "## What to do",
      "Plan a move to a supported version, or arrange extended support from a vendor. [Link the list of extended support vendors.]",
    ].join("\n\n"),
    kind: "Report",
    author: "[Reporter name]",
    status: "published",
    readMinutes: 2,
    publishedAt: new Date("2023-06-07T15:00:00Z"),
    subjects: ["drupal-7", "drupal-core", "security"],
    sources: [{ label: "PSA-2023-06-07, drupal.org", url: "https://www.drupal.org/psa-2023-06-07" }],
  },
  {
    slug: "installer-file-permissions-2023",
    title: "[Story on installer file permissions, 2023]",
    summary: "The Drupal installer stopped on file permissions for settings.php in [an older core version].",
    body: [
      "The Drupal installer stopped with an error when it could not write to settings.php in [an older core version], according to [the issue, to link].",
      "The workaround at the time was to make the file writable before installing and lock it again afterwards. [Confirm whether this still applies.]",
    ].join("\n\n"),
    kind: "Tutorial",
    author: "[Reporter name]",
    status: "published",
    readMinutes: 2,
    publishedAt: new Date("2023-09-12T10:00:00Z"),
    subjects: ["drupal-core", "site-building", "tutorials"],
    sources: [{ label: "Drupal core issue queue, drupal.org", url: "https://www.drupal.org/project/issues/drupal" }],
  },
  {
    slug: "drupal-7-77-hotfix",
    title: "Drupal 7.77 shipped one day after 7.76",
    summary: "A hotfix release, published a day after the one it fixed.",
    body: [
      "On 3 December 2020, Drupal 7.77 came out as a hotfix for a bug in Drupal 7.76, which had been released the day before. According to the release page, it changed none of the .htaccess, web.config, robots.txt or default settings.php files, so sites with their own versions of those files had nothing to merge. [Name the bug it fixed, from the 7.76 and 7.77 release notes.]",
      "Drupal 7 reached end of life on 5 January 2025.",
    ].join("\n\n"),
    kind: "This day in Drupal",
    author: "[Editor name]",
    status: "published",
    readMinutes: 1,
    publishedAt: new Date("2020-12-03T12:00:00Z"),
    subjects: ["drupal-7", "drupal-core"],
    sources: [{ label: "Drupal 7.77 release page, drupal.org", url: "https://www.drupal.org/project/drupal/releases/7.77" }],
  },
];

const people = [
  { id: "seed-editor", name: "[Editor name]", email: "editor@example.com", role: "editor", follows: ["drupal-core", "security"] },
  {
    id: "seed-priya",
    name: "Priya Nair",
    email: "priya@example.com",
    role: "member",
    follows: ["accessibility", "drupal-cms", "drupal-11", "gin", "kwame-asante", "drupalcon"],
  },
  // A member with no follows yet, to see the first-visit state.
  { id: "seed-leah", name: "Leah Okoro", email: "leah@example.com", role: "member", follows: [] },
  // Sample sponsors' accounts, for the bids below (SP-01). The companies are the canvas's sample companies.
  { id: "seed-harbour", name: "[Harbour Labs contact]", email: "harbour@example.com", role: "member", follows: [] },
  { id: "seed-brightfield", name: "[Brightfield Digital contact]", email: "brightfield@example.com", role: "member", follows: [] },
  { id: "seed-northgate", name: "[Northgate Digital contact]", email: "northgate@example.com", role: "member", follows: [] },
];

// Sample ads. Links go to example.com so no sample ad points at a real business.
const ads = {
  harbour: {
    userId: "seed-harbour",
    sponsorName: "Harbour Labs",
    headline: "Drupal 11 upgrade audits in ten days",
    line: "A fixed-price review of your modules, theme and hosting, with a written upgrade plan.",
    url: "https://example.com/harbour-labs",
  },
  brightfield: {
    userId: "seed-brightfield",
    sponsorName: "Brightfield Digital",
    headline: "Hosting for LocalGov Drupal councils",
    line: "Managed hosting, with security updates applied on the day they are released.",
    url: "https://example.com/brightfield-digital",
  },
  northgate: {
    userId: "seed-northgate",
    sponsorName: "Northgate Digital",
    headline: "WCAG 2.2 audits for Drupal sites",
    line: "A manual audit against WCAG 2.2 AA, with each fix written up as a Drupal issue.",
    url: "https://example.com/northgate-digital",
  },
};

const args = process.argv.slice(2);
const referenceOnly = args.includes("--reference-only");
const wipeReal = args.includes("--wipe-real") ? (args[args.indexOf("--wipe-real") + 1] ?? "") : null;

// The subjects a real Drush Hour needs: topics, Drupal versions and real projects, never placeholders or made-up
// people, companies and events.
const REFERENCE = subjects.filter((s) => ["topic", "version", "module"].includes(s.kind) && !s.name.startsWith("["));

// Seeding wipes every table. Once real articles exist it refuses, unless told the database's name.
async function guard(): Promise<boolean> {
  const [row] = (await db.execute(
    sql`select current_database() as name, (select count(*) from story where not is_sample)::int as real`,
  )) as unknown as { name: string; real: number }[];
  if (referenceOnly) {
    const added = await db.insert(schema.subject).values(REFERENCE).onConflictDoNothing().returning({ id: schema.subject.id });
    console.log(`Added ${added.length} of ${REFERENCE.length} reference subjects to ${row.name}; the rest were there already. Nothing was wiped.`);
    return false;
  }
  if (row.real > 0 && wipeReal !== row.name) {
    throw new Error(
      `Refusing to seed ${row.name}: it has ${row.real} real articles, and seeding wipes every table. ` +
        `Use --reference-only to add only topics and projects, or --wipe-real ${row.name} if you mean to delete them.`,
    );
  }
  return true;
}

async function main() {
  await db.execute(sql`
    TRUNCATE sponsor_bid, sponsor_day, archive_question, edition_item, edition, correction, story_source, story_subject, story,
             follow, subject, dev_outbox, verification, session, account, "user",
             appeal, feed_token, admin_activity, admin_session, admin_invite, admin_credential, claude_run, claude_seen, claude_source, claude_setting,
             notification, dismissal, email_send, report, role_check,
             reply_tag, reply, thank_you_note, honour, standing_receipt, profile_request, company,
             answer_vote, ask_vote, ask_save, ask_answer, ask,
             event_presence, event_session, slide_photo, event, security_advisory
    RESTART IDENTITY CASCADE`);

  const subjectRows = await db.insert(schema.subject).values(subjects).returning();
  const subjectId = new Map(subjectRows.map((s) => [s.slug, s.id]));
  const sid = (slug: string) => {
    const id = subjectId.get(slug);
    if (!id) throw new Error(`Unknown subject ${slug}`);
    return id;
  };

  const storyId = new Map<string, number>();
  for (const s of stories) {
    const [row] = await db
      .insert(schema.story)
      .values({
        slug: s.slug,
        title: s.title,
        summary: s.summary,
        body: s.body,
        kind: s.kind,
        author: s.author,
        status: s.status,
        readMinutes: s.readMinutes,
        isSample: true,
        publishedAt: s.publishedAt,
        imageUrl: IMAGE_ALT[s.slug] ? `/images/articles/${s.slug}.svg` : null,
        imageAlt: IMAGE_ALT[s.slug] ?? null,
      })
      .returning({ id: schema.story.id });
    storyId.set(s.slug, row.id);
    await db.insert(schema.storySubject).values(
      s.subjects.map((slug, i) => ({ storyId: row.id, subjectId: sid(slug), primary: i === 0 })),
    );
    if (s.sources.length) {
      await db
        .insert(schema.storySource)
        .values(s.sources.map((src, i) => ({ storyId: row.id, label: src.label, url: src.url, position: i })));
    }
    for (const c of s.corrections ?? []) {
      await db.insert(schema.correction).values({
        storyId: row.id,
        text: c.text,
        proposedBy: c.proposedBy,
        createdAt: at(addDays(today, -1), "14:20"),
      });
    }
  }

  for (const p of people) {
    await db.insert(schema.user).values({ id: p.id, name: p.name, email: p.email, role: p.role, emailVerified: true });
    if (p.follows.length) {
      await db.insert(schema.follow).values(p.follows.map((slug) => ({ userId: p.id, subjectId: sid(slug) })));
    }
  }

  const st = (slug: string) => storyId.get(slug)!;

  // Today's edition, published at the 06:30 lock.
  const [todayEd] = await db
    .insert(schema.edition)
    .values({
      date: today,
      title: "Drupal CMS fixes its installer",
      intro: "Three articles today, picked by the editors. Your follows decide what comes after them.",
      status: "published",
      publishedAt: at(today, "06:30"),
      updatedBy: "seed-editor",
    })
    .returning();
  await db.insert(schema.editionItem).values([
    { editionId: todayEd.id, storyId: st("drupal-cms-2-2-10-fixes-installer-failure"), slot: "lead", position: 0 },
    // Editors placed the FOI story first; Priya follows Kwame Asante, so the DA story moves up for her.
    { editionId: todayEd.id, storyId: st("localgov-drupal-seeks-funding-for-foi-module"), slot: "pick", position: 1 },
    { editionId: todayEd.id, storyId: st("drupal-association-plans-one-website"), slot: "pick", position: 2 },
    { editionId: todayEd.id, storyId: st("drupal-7-77-hotfix"), slot: "this_day", position: 3 },
  ]);

  // Tomorrow's edition: a draft on the Desk with the lead still to pick.
  await db.insert(schema.edition).values({
    date: addDays(today, 1),
    title: "",
    intro: "",
    status: "draft",
    updatedBy: "seed-editor",
  });

  // Sponsored slot (SP-01 to SP-04). Today's line was won yesterday and approved by an editor.
  await db.insert(schema.sponsorDay).values({ date: today, closesAt: bidCloseMoment(today) });
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60 * 1000);
  const reviewed = { reviewedBy: "seed-editor", reviewedAt: at(addDays(today, -1), "18:40") };
  await db.insert(schema.sponsorBid).values([
    { date: today, ...ads.northgate, amountCents: 1200, review: "approved", ...reviewed, isSample: true, createdAt: at(addDays(today, -1), "09:15") },
    { date: today, ...ads.brightfield, amountCents: 3500, review: "approved", ...reviewed, isSample: true, createdAt: at(addDays(today, -1), "14:02") },
    { date: today, ...ads.harbour, amountCents: 4200, review: "approved", ...reviewed, isSample: true, createdAt: at(addDays(today, -1), "17:51") },
  ]);

  // The open auction: tomorrow until 18:00 UTC today, then the day after. Four bids so far, none reviewed.
  const tomorrow = addDays(today, 1);
  const openDate = now < bidCloseMoment(tomorrow) ? tomorrow : addDays(tomorrow, 1);
  await db.insert(schema.sponsorDay).values({ date: openDate, closesAt: bidCloseMoment(openDate) });
  await db.insert(schema.sponsorBid).values([
    { date: openDate, ...ads.northgate, amountCents: 100, isSample: true, createdAt: ago(300) },
    { date: openDate, ...ads.brightfield, amountCents: 300, isSample: true, createdAt: ago(240) },
    { date: openDate, ...ads.northgate, amountCents: 800, isSample: true, createdAt: ago(130) },
    { date: openDate, ...ads.brightfield, amountCents: 1400, isSample: true, createdAt: ago(40) },
  ]);

  console.log(
    `Seeded ${subjects.length} subjects, ${stories.length} stories, ${people.length} people; editions for ${today} (published) and ${addDays(today, 1)} (draft); sponsor running ${today}, bidding open for ${openDate}.`,
  );
}

// Each area's sample data, written by the area that owns the screens (scripts/seed/<area>.ts).
// Order matters. Live before thread: thread replies belong to the live area's people, and the live seed
// recreates them. Community after them: it claims profiles and adds lines to rows the thread and today seeds make.
// Comments last: they answer articles and use people the other areas make.
const AREAS = ["live", "thread", "today", "community", "sponsor", "pipeline", "comments"];

async function seedAreas() {
  for (const area of AREAS) {
    if (!existsSync(path.join(__dirname, "seed", `${area}.ts`))) continue;
    const mod = (await import(`./seed/${area}`)) as { default: () => Promise<void> };
    await mod.default();
    console.log(`Seeded ${area}.`);
  }
}

guard()
  .then(async (go) => {
    if (!go) return;
    await main();
    await seedAreas();
  })
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
