// Sample data for live rooms (App-Live), after the main seed:
//   npx tsx --env-file=.env.local scripts/seed/run.ts live
// One event over three days with the board's sessions, speakers, places, slides, replies and tags, and two members
// showing they're here. Today is always Day 2, and "Now" is the session running when the seed runs, so every state
// of the room shows. Day 1 has tagged replies too, for Today's "From yesterday's room" (LV-04). A second, later
// event has no published programme, so its room shows the closed state.
// Safe to run twice: it deletes its own rows first. Users it adds have ids starting "seed-live-".
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, utcDate } from "@/lib/dates";

const { event, eventSession, eventPresence, reply, replyTag, subject, user, company, story, storySubject, edition, editionItem } = schema;

const TZ = "Europe/Vienna";
const PICKED_SLUG = "live-sample-keynote-picked";

// The same arithmetic as src/lib/live.ts, which this script cannot import (it is server-only).
function parts(d: Date) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return { y: n("year"), m: n("month"), d: n("day"), h: n("hour"), min: n("minute") };
}
function localToday(d: Date) {
  const p = parts(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}
function at(isoDate: string, time: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(guess));
    guess += wall - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return new Date(guess);
}
const minutes = (n: number) => n * 60_000;

async function subjectId(slug: string): Promise<number | null> {
  const [row] = await db.select({ id: subject.id }).from(subject).where(eq(subject.slug, slug)).limit(1);
  return row?.id ?? null;
}

async function need(slug: string): Promise<number> {
  const id = await subjectId(slug);
  if (!id) throw new Error(`Run the main seed first: subject "${slug}" is missing.`);
  return id;
}

// A person subject other areas may also create. Never deleted here, only added when missing.
async function person(slug: string, name: string, description: string): Promise<number> {
  await db.insert(subject).values({ slug, name, kind: "person", description }).onConflictDoNothing();
  return need(slug);
}

// The member behind a person subject: reuse one another area linked, else add our own and link it.
async function memberFor(slug: string, name: string, email: string, extra: Partial<typeof user.$inferInsert> = {}): Promise<string> {
  const [s] = await db.select({ id: subject.id, userId: subject.userId }).from(subject).where(eq(subject.slug, slug)).limit(1);
  if (s?.userId) return s.userId;
  const [same] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  if (same) return same.id;
  const id = `seed-live-${slug.split("-")[0]}`;
  await db.insert(user).values({ id, name, email, role: "member", emailVerified: true, onboardedAt: new Date(), tourDoneAt: new Date(), ...extra });
  if (s) await db.update(subject).set({ userId: id }).where(and(eq(subject.id, s.id), isNull(subject.userId)));
  return id;
}

export default async function seed() {
  const now = new Date();

  // ---- Clear our own rows -------------------------------------------------------------------------------
  const drupalcon = await need("drupalcon");
  const camp = await need("camp-2027");
  await db.delete(story).where(eq(story.slug, PICKED_SLUG));
  // Sessions, their replies and tags, presence and slide photos go with the events.
  await db.delete(event).where(inArray(event.subjectId, [drupalcon, camp]));
  await db.delete(user).where(like(user.id, "seed-live-%"));

  // ---- People ---------------------------------------------------------------------------------------------
  const aisha = await person("aisha-rahman", "Aisha Rahman", "Organiser, [DrupalCon name]");
  const sofiaSubject = await person("sofia-marin", "Sofia Marin", "Independent · Recipes");
  const [brightfield] = await db
    .select({ id: company.id })
    .from(company)
    .innerJoin(subject, eq(subject.id, company.subjectId))
    .where(eq(subject.slug, "brightfield-digital"))
    .limit(1);
  const mei = await memberFor("mei-lin", "Mei Lin", "mei.lin@example.com");
  const ravi = await memberFor(
    "ravi-menon",
    "Ravi Menon",
    "ravi.menon@example.com",
    // Employer shows only once a work email is confirmed, and only if the company page exists.
    brightfield ? { companyId: brightfield.id, workEmail: "ravi@brightfield.example", workEmailVerifiedAt: new Date() } : {},
  );
  const sofia = await memberFor("sofia-marin", "Sofia Marin", "sofia.marin@example.com");
  // Members who only tag replies, so the counts match the board.
  const extras = Array.from({ length: 6 }, (_, i) => ({
    id: `seed-live-member-${i + 1}`,
    name: `[Sample member ${i + 1}]`,
    email: `live-member-${i + 1}@example.com`,
    role: "member",
    emailVerified: true,
  }));
  await db.insert(user).values(extras);

  // ---- The event: yesterday, today and tomorrow at the event --------------------------------------------
  const today = localToday(now);
  const day1 = addDays(today, -1);
  const day3 = addDays(today, 1);
  const [ev] = await db
    .insert(event)
    .values({
      subjectId: drupalcon,
      city: "[City]",
      online: false,
      startsOn: day1,
      endsOn: day3,
      timeZone: TZ,
      hostSubjectId: aisha,
      hostRole: "Organiser, [DrupalCon name]",
      programmeUrl: "https://example.com/drupalcon/programme",
      roomsOpenedAt: at(day1, "07:00"),
      roomsOpenedBy: "seed-editor",
    })
    .returning({ id: event.id });

  const topics = {
    accessibility: await need("accessibility"),
    community: await need("community"),
    core: await need("drupal-core"),
    recipes: await need("recipes"),
    cms: await need("drupal-cms"),
  };
  const kwame = await need("kwame-asante");
  const tomas = await need("tomas-herrera");
  const slides = (url: string, count: number) => ({ slidesUrl: url, slidesCount: count, slidesPostedBy: "seed-editor" });

  // Day 2 runs around the moment the seed runs: the board's 11:00 session is "Now", ten minutes in.
  const start = new Date(Math.floor((now.getTime() - minutes(10)) / minutes(15)) * minutes(15));
  const span = (from: number, length: number) => ({ startsAt: new Date(start.getTime() + minutes(from)), endsAt: new Date(start.getTime() + minutes(from + length)) });

  const rows = await db
    .insert(eventSession)
    .values([
      // Day 1
      { eventId: ev.id, title: "Opening: [opening session title]", ...{ startsAt: at(day1, "09:00"), endsAt: at(day1, "10:00") }, place: "Auditorium", topicId: topics.community, speakerLabel: "[Opening speaker]" },
      { eventId: ev.id, title: "[Session title]", ...{ startsAt: at(day1, "11:00"), endsAt: at(day1, "11:45") }, place: "Hall B", topicId: topics.recipes, speakerLabel: "Joana Pires" },
      // Day 2, as on the board
      { eventId: ev.id, title: "Keynote: [keynote title]", ...span(-120, 60), place: "Auditorium", topicId: topics.community, speakerLabel: "[Keynote speaker]", ...slides("https://example.com/drupalcon/slides/keynote", 40) },
      { eventId: ev.id, title: "Drupal 12 readiness: what to test now", ...span(-45, 30), place: "Hall B", topicId: topics.core, speakerSubjectId: tomas, ...slides("https://example.com/drupalcon/slides/drupal-12-readiness", 18) },
      { eventId: ev.id, title: "Making Drupal CMS site templates pass WCAG 2.2", ...span(0, 45), place: "Auditorium", topicId: topics.accessibility, speakerSubjectId: kwame, ...slides("https://example.com/drupalcon/slides/wcag-2-2-site-templates", 24) },
      { eventId: ev.id, title: "Recipes in practice: shipping a site in a week", ...span(60, 45), place: "Hall B", topicId: topics.recipes, speakerSubjectId: sofiaSubject },
      { eventId: ev.id, title: "Community Honours 2026", ...span(180, 45), place: "Auditorium", topicId: topics.community, speakerLabel: "The Honours panel" },
      { eventId: ev.id, title: "Contribution day briefing", ...span(270, 30), place: "Room C", topicId: topics.cms, speakerLabel: "[Mentor team]" },
      // Day 3
      { eventId: ev.id, title: "Contribution day", ...{ startsAt: at(day3, "09:00"), endsAt: at(day3, "16:00") }, place: "Room C", topicId: topics.cms, speakerLabel: "[Mentor team]" },
      { eventId: ev.id, title: "Closing: [closing session title]", ...{ startsAt: at(day3, "16:30"), endsAt: at(day3, "17:15") }, place: "Auditorium", topicId: topics.community, speakerLabel: "[Closing speaker]" },
    ])
    .returning({ id: eventSession.id, title: eventSession.title });
  const sid = (title: string) => rows.find((r) => r.title === title)!.id;
  const keynote = sid("Keynote: [keynote title]");
  const wcag = sid("Making Drupal CMS site templates pass WCAG 2.2");

  // ---- Replies and tags, as on the board ----------------------------------------------------------------
  const ago = (m: number) => new Date(now.getTime() - minutes(m));
  const [rMei, rRavi, rSofia] = await db
    .insert(reply)
    .values([
      { sessionId: wcag, userId: mei, body: "Question for Kwame: does the audit cover the admin theme too, or only the front-end templates?", createdAt: ago(4), updatedAt: ago(4) },
      {
        sessionId: wcag,
        userId: ravi,
        body: "We ran the same checks on our council sites last month. Focus order in the main menu was our biggest failure, so it's good to see it on his list.",
        createdAt: ago(7),
        updatedAt: ago(7),
      },
      {
        sessionId: keynote,
        userId: sofia,
        body: "For anyone who missed it: the organisers have pinned the slides and every issue the keynote cited at the top of this thread.",
        createdAt: ago(120),
        updatedAt: ago(120),
      },
    ])
    .returning({ id: reply.id });

  const pool = ["seed-editor", "seed-leah", "seed-harbour", "seed-brightfield", "seed-northgate", mei, ravi, sofia, ...extras.map((e) => e.id)];
  const taggers = (author: string) => pool.filter((u) => u !== author);
  const tag = (replyId: number, author: string, counts: [number, number, number, number], first: string[] = []) => {
    const names = ["helped", "backed", "new", "changed"] as const;
    // The members in `first` press only the first tag.
    const people = (i: number) => (i === 0 ? [...first, ...taggers(author).filter((u) => !first.includes(u))] : taggers(author));
    return names.flatMap((t, i) => people(i).slice(0, counts[i]).map((userId) => ({ replyId, userId, tag: t })));
  };
  await db.insert(replyTag).values([
    ...tag(rMei.id, mei, [0, 0, 2, 0]),
    ...tag(rRavi.id, ravi, [3, 4, 0, 1]),
    // Priya is among the fourteen, so her pressed "Helped me" shows.
    ...tag(rSofia.id, sofia, [14, 6, 3, 0], ["seed-priya"]),
  ]);

  // ---- Day 1 replies and tags, for Today's "From yesterday's room" (LV-04) ---------------------------------
  const opening = sid("Opening: [opening session title]");
  const day1Session = sid("[Session title]");
  const onDay1 = (time: string, plus: number) => {
    const d = new Date(at(day1, time).getTime() + minutes(plus));
    return { createdAt: d, updatedAt: d };
  };
  const [y1, y2, y3] = await db
    .insert(reply)
    .values([
      {
        sessionId: day1Session,
        userId: sofia,
        body: "Joana's advice to keep each recipe small held up for us: we split one large recipe into four and the installs stopped failing halfway. Her slides list how she splits them.",
        ...onDay1("11:00", 32),
      },
      {
        sessionId: opening,
        userId: ravi,
        body: "Worth knowing: every session thread stays open after the event, so questions asked here today can still be answered next week.",
        ...onDay1("09:00", 40),
      },
      {
        sessionId: day1Session,
        userId: mei,
        body: "Is there a list of the recipes Joana showed? I could not read the names from the back of Hall B.",
        ...onDay1("11:00", 41),
      },
    ])
    .returning({ id: reply.id });
  await db.insert(replyTag).values([...tag(y1.id, sofia, [5, 3, 2, 1]), ...tag(y2.id, ravi, [2, 4, 0, 0]), ...tag(y3.id, mei, [0, 0, 3, 0])]);

  // ---- Who is here: two members chose to show it ---------------------------------------------------------
  await db.insert(eventPresence).values([
    { eventId: ev.id, userId: ravi, createdAt: ago(50) },
    { eventId: ev.id, userId: mei, createdAt: ago(30) },
  ]);

  // ---- "Picked for tomorrow's edition": the keynote, as a From the rooms article in tomorrow's draft ------
  const [tomorrow] = await db.select({ id: edition.id }).from(edition).where(eq(edition.date, addDays(utcDate(now), 1))).limit(1);
  if (tomorrow) {
    const [picked] = await db
      .insert(story)
      .values({
        slug: PICKED_SLUG,
        title: "Keynote: [keynote title]",
        summary: "[Two-line summary of the keynote, drafted from the room's threads and approved by an editor.]",
        body: "[Report from the keynote, drawn from the session thread. To write.]",
        kind: "From the rooms",
        author: "[Reporter name]",
        status: "ready",
        isSample: true,
        sessionId: keynote,
      })
      .returning({ id: story.id });
    await db.insert(storySubject).values([
      { storyId: picked.id, subjectId: topics.community, primary: true },
      { storyId: picked.id, subjectId: drupalcon },
    ]);
    await db.insert(editionItem).values({ editionId: tomorrow.id, storyId: picked.id, slot: "from_rooms", position: 90, pickedBy: "seed-editor", pickedAt: now });
  }

  // ---- A later event whose programme is not published yet: its room is closed ---------------------------
  const campStart = addDays(utcDate(now), 98);
  await db.insert(event).values({
    subjectId: camp,
    city: "[City]",
    startsOn: campStart,
    endsOn: addDays(campStart, 1),
    timeZone: "Europe/London",
    hostRole: "[Organiser role]",
  });

  console.log(`Live: [DrupalCon name] ${day1} to ${day3} (${TZ}), ${rows.length} sessions, "Now" from ${start.toISOString()}; camp from ${campStart}.`);
}
