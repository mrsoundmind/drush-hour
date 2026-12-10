// Live event rooms (App-Live). Each event day has a room; each session has its own thread of replies.
// Times are shown in the event's own time zone ("Times are local").
import "server-only";
import { io } from "next/cache";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { REPLY_TAGS, type ReplyStatus, type ReplyTag } from "@/db/schema";
import { FORMER_MEMBER_ID } from "@/lib/account";
import { addDays, formatDayMonth, formatLongDate, formatShortDate, utcDate } from "@/lib/dates";

const { event, eventSession, eventPresence, slidePhoto, reply, replyTag, subject, follow, user, company, roleCheck, edition, editionItem, story } =
  schema;

// The event table has no is_sample column. These are the main seed's sample event subjects, so their rooms
// carry the "Sample data" tag. [Add event.isSample if real and sample events will ever share a database.]
const SAMPLE_EVENT_SLUGS = new Set(["drupalcon", "camp-2027"]);

// Decision 9: a new member's first three replies wait for an editor on the Desk.
export const HELD_REPLIES = 3;

// How many people "Who is here" lists before "See everyone here".
const HERE_SHOWN = 8;
// How many of the newest replies a session in progress shows in the room; the rest are on the session's page.
const ROOM_REPLIES = 3;

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

function zoneParts(d: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { year: n("year"), month: n("month"), day: n("day"), hour: n("hour"), minute: n("minute"), second: n("second") };
}

// "2026-12-03": the calendar date at the event, not in UTC.
export function localDate(d: Date, timeZone: string): string {
  const p = zoneParts(d, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

// "11:00", at the event.
export function localTime(d: Date, timeZone: string): string {
  const p = zoneParts(d, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

// The moment a wall-clock time at the event happens: zonedTime("2026-12-03", "11:00", "Europe/Vienna").
export function zonedTime(isoDate: string, time: string, timeZone: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wall;
  // Two passes settle the offset, including on the days the clocks change.
  for (let i = 0; i < 2; i++) {
    const p = zoneParts(new Date(guess), timeZone);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wall - seen;
  }
  return new Date(guess);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// "4 min", "2 h", then a date.
export function timeAgo(d: Date, now: Date = new Date()): string {
  const mins = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 60_000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  return formatShortDate(d);
}

function eventDays(startsOn: string, endsOn: string): string[] {
  const out: string[] = [];
  for (let d = startsOn; d <= endsOn && out.length < 31; d = addDays(d, 1)) out.push(d);
  return out;
}

// ---------------------------------------------------------------------------
// People: names, profile links, checked roles and where they work
// ---------------------------------------------------------------------------

export type Person = {
  id: string;
  name: string;
  // The member's own profile (a person subject with this user id), if there is one.
  subjectId: number | null;
  slug: string | null;
  // A role an editor confirmed ("Maintainer, Drupal CMS"), with what it was checked against.
  checked: { role: string; against: string; on: Date | null } | null;
  headline: string | null;
  // The employer once a work email is confirmed, else "Independent". Empty for the former-member placeholder.
  affiliation: string;
};

export async function people(userIds: string[]): Promise<Map<string, Person>> {
  const out = new Map<string, Person>();
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return out;
  const companySubject = alias(subject, "company_subject");
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      headline: user.headline,
      verified: user.workEmailVerifiedAt,
      companyName: companySubject.name,
    })
    .from(user)
    .leftJoin(company, eq(company.id, user.companyId))
    .leftJoin(companySubject, eq(companySubject.id, company.subjectId))
    .where(inArray(user.id, ids));
  const profiles = await db
    .select({ id: subject.id, slug: subject.slug, userId: subject.userId })
    .from(subject)
    .where(and(inArray(subject.userId, ids), eq(subject.kind, "person")));
  const roles = await db
    .select({ userId: roleCheck.userId, role: roleCheck.role, against: roleCheck.checkedAgainst, on: roleCheck.decidedAt })
    .from(roleCheck)
    .where(and(inArray(roleCheck.userId, ids), eq(roleCheck.status, "confirmed")))
    .orderBy(desc(roleCheck.decidedAt));
  for (const r of rows) {
    const profile = profiles.find((p) => p.userId === r.id);
    const role = roles.find((x) => x.userId === r.id);
    out.set(r.id, {
      id: r.id,
      name: r.name,
      subjectId: profile?.id ?? null,
      slug: profile?.slug ?? null,
      checked: role ? { role: role.role, against: role.against, on: role.on } : null,
      headline: r.headline,
      affiliation: r.id === FORMER_MEMBER_ID ? "" : r.verified && r.companyName ? r.companyName : "Independent",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Replies in session threads
// ---------------------------------------------------------------------------

export type ReplyView = {
  id: number;
  sessionId: number;
  parentId: number | null;
  body: string;
  status: ReplyStatus;
  reviewNote: string | null;
  createdAt: Date;
  ago: string;
  author: { id: string; name: string; slug: string | null; line: string; tick: string | null };
  counts: Record<ReplyTag, number>;
  mine: ReplyTag[];
  isOwn: boolean;
  totalTags: number;
  children: ReplyView[];
};

function emptyCounts(): Record<ReplyTag, number> {
  return { helped: 0, backed: 0, new: 0, changed: 0 };
}

// Every reply the viewer may see in these sessions: published ones, plus their own held or sent-back ones.
async function loadReplies(sessionIds: number[], viewerId: string | null, now: Date) {
  if (sessionIds.length === 0) return { bySession: new Map<number, ReplyView[]>(), counts: new Map<number, number>() };
  const visible = viewerId
    ? or(eq(reply.status, "published"), and(eq(reply.userId, viewerId), inArray(reply.status, ["held", "sent_back"])))
    : eq(reply.status, "published");
  const rows = await db
    .select()
    .from(reply)
    .where(and(inArray(reply.sessionId, sessionIds), visible))
    .orderBy(desc(reply.createdAt));
  const ids = rows.map((r) => r.id);
  const tagRows = ids.length
    ? await db
        .select({ replyId: replyTag.replyId, tag: replyTag.tag, n: sql<number>`count(*)::int` })
        .from(replyTag)
        .where(inArray(replyTag.replyId, ids))
        .groupBy(replyTag.replyId, replyTag.tag)
    : [];
  const mineRows =
    ids.length && viewerId
      ? await db
          .select({ replyId: replyTag.replyId, tag: replyTag.tag })
          .from(replyTag)
          .where(and(inArray(replyTag.replyId, ids), eq(replyTag.userId, viewerId)))
      : [];
  const who = await people(rows.map((r) => r.userId));

  const views = new Map<number, ReplyView>();
  for (const r of rows) {
    const p = who.get(r.userId);
    const counts = emptyCounts();
    for (const t of tagRows) if (t.replyId === r.id) counts[t.tag] = t.n;
    views.set(r.id, {
      id: r.id,
      sessionId: r.sessionId!,
      parentId: r.parentId,
      body: r.body,
      status: r.status,
      reviewNote: r.reviewNote,
      createdAt: r.createdAt,
      ago: timeAgo(r.createdAt, now),
      author: {
        id: r.userId,
        name: p?.name ?? "A member",
        slug: p?.slug ?? null,
        line: p?.checked?.role ?? p?.affiliation ?? "Independent",
        tick: p?.checked ? tickTitle(p.checked) : null,
      },
      counts,
      mine: mineRows.filter((m) => m.replyId === r.id).map((m) => m.tag),
      isOwn: r.userId === viewerId,
      totalTags: REPLY_TAGS.reduce((sum, t) => sum + counts[t], 0),
      children: [],
    });
  }
  // One level of nesting: a reply to a reply hangs under its parent, oldest first, so the exchange reads in order.
  const bySession = new Map<number, ReplyView[]>();
  for (const v of views.values()) {
    if (v.parentId) {
      const parent = views.get(v.parentId);
      if (parent) parent.children.unshift(v);
      continue;
    }
    const list = bySession.get(v.sessionId) ?? [];
    list.push(v);
    bySession.set(v.sessionId, list);
  }

  const countRows = await db
    .select({ sessionId: reply.sessionId, n: sql<number>`count(*)::int` })
    .from(reply)
    .where(and(inArray(reply.sessionId, sessionIds), eq(reply.status, "published")))
    .groupBy(reply.sessionId);
  const counts = new Map(countRows.map((c) => [c.sessionId!, c.n]));
  return { bySession, counts };
}

// Decision 9. Replies an editor removed do not count towards the three.
export async function holdsNextReply(userId: string, role: "member" | "editor"): Promise<boolean> {
  if (role === "editor") return false;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reply)
    .where(and(eq(reply.userId, userId), ne(reply.status, "removed")));
  return (row?.n ?? 0) < HELD_REPLIES;
}

// ---------------------------------------------------------------------------
// Events and sessions
// ---------------------------------------------------------------------------

type EventRow = typeof event.$inferSelect & { name: string; slug: string };

async function findEvent(slug: string): Promise<EventRow | null> {
  const [row] = await db
    .select({ e: event, name: subject.name, slug: subject.slug })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(eq(subject.slug, slug))
    .limit(1);
  return row ? { ...row.e, name: row.name, slug: row.slug } : null;
}

export type Speaker = { name: string; slug: string | null; line: string | null; checked: boolean };

export type SessionView = {
  id: number;
  title: string;
  startsAt: Date;
  endsAt: Date;
  // "11:00 to 11:45" and "12:00", at the event.
  span: string;
  start: string;
  place: string | null;
  topic: string | null;
  speaker: Speaker | null;
  slides: { url: string; count: number | null } | null;
  replyCount: number;
  replies: ReplyView[];
  topReply: ReplyView | null;
  photos: PhotoView[];
  picked: boolean;
  // "Each thread opens when its session starts."
  open: boolean;
  state: "now" | "later" | "earlier";
};

export type PhotoView = { id: number; url: string; alt: string; by: string; mine: boolean };

export type HerePerson = { id: string; name: string; slug: string | null; subjectId: number | null; line: string; checked: string | null; followed: boolean };

export type EventHeader = {
  id: number;
  slug: string;
  name: string;
  subjectId: number;
  city: string | null;
  online: boolean;
  timeZone: string;
  startsOn: string;
  endsOn: string;
  open: boolean;
  openedOn: Date | null;
  isSample: boolean;
  followed: boolean;
  host: { name: string; slug: string | null; role: string | null; tickTitle: string | null } | null;
};

export type Room = {
  event: EventHeader;
  days: { n: number; date: string; tab: string; long: string }[];
  day: { n: number; date: string; long: string; isToday: boolean; isPast: boolean; isFuture: boolean };
  now: SessionView[];
  later: SessionView[];
  earlier: SessionView[];
  here: { count: number; me: boolean; people: HerePerson[]; more: number };
};

// "Role checked by an editor: Speaker, this session, against the event's published programme on 3 Dec 2026".
function programmeTick(role: string, openedOn: Date | null) {
  return `Role checked by an editor: ${role}, against the event's published programme${openedOn ? ` on ${formatShortDate(openedOn)}` : ""}`;
}

export function tickTitle(checked: { role: string; against: string; on: Date | null }) {
  return `Role checked by an editor: ${checked.role}, against ${checked.against}${checked.on ? ` on ${formatShortDate(checked.on)}` : ""}`;
}

async function eventHeader(ev: EventRow, viewerId: string | null): Promise<EventHeader> {
  const now = new Date();
  let host: EventHeader["host"] = null;
  if (ev.hostSubjectId) {
    const [h] = await db.select({ name: subject.name, slug: subject.slug, userId: subject.userId }).from(subject).where(eq(subject.id, ev.hostSubjectId));
    if (h) {
      const role = ev.hostRole ?? null;
      host = {
        name: h.name,
        slug: h.userId ? h.slug : null,
        role,
        tickTitle: role && ev.programmeUrl && ev.roomsOpenedAt ? programmeTick(role, ev.roomsOpenedAt) : null,
      };
    }
  }
  const followed = viewerId
    ? (await db.select({ s: follow.subjectId }).from(follow).where(and(eq(follow.userId, viewerId), eq(follow.subjectId, ev.subjectId)))).length > 0
    : false;
  return {
    id: ev.id,
    slug: ev.slug,
    name: ev.name,
    subjectId: ev.subjectId,
    city: ev.city,
    online: ev.online,
    timeZone: ev.timeZone,
    startsOn: ev.startsOn,
    endsOn: ev.endsOn,
    open: Boolean(ev.roomsOpenedAt && ev.roomsOpenedAt <= now),
    openedOn: ev.roomsOpenedAt,
    isSample: SAMPLE_EVENT_SLUGS.has(ev.slug),
    followed,
    host,
  };
}

async function sessionsFor(eventId: number, where?: ReturnType<typeof eq>) {
  const topic = alias(subject, "topic");
  const speaker = alias(subject, "speaker");
  return db
    .select({
      s: eventSession,
      topicName: topic.name,
      speakerName: speaker.name,
      speakerSlug: speaker.slug,
      speakerUserId: speaker.userId,
      speakerDescription: speaker.description,
    })
    .from(eventSession)
    .leftJoin(topic, eq(topic.id, eventSession.topicId))
    .leftJoin(speaker, eq(speaker.id, eventSession.speakerSubjectId))
    .where(where ? and(eq(eventSession.eventId, eventId), where) : eq(eventSession.eventId, eventId))
    .orderBy(asc(eventSession.startsAt));
}

type SessionRow = Awaited<ReturnType<typeof sessionsFor>>[number];

function speakerOf(r: SessionRow, ev: EventRow, now: Date, who: Map<string, Person>): Speaker | null {
  if (r.speakerName) {
    const member = r.speakerUserId ? who.get(r.speakerUserId) : undefined;
    // An unclaimed profile has no member behind it: its description says who they work with.
    const where = member ? member.affiliation : (r.speakerDescription?.split(" · ")[0] ?? null);
    const isNow = r.s.startsAt <= now && now < r.s.endsAt;
    const role = isNow ? "Speaker, this session" : "Speaker";
    return {
      name: r.speakerName,
      slug: r.speakerUserId ? r.speakerSlug : null,
      line: [role, where].filter(Boolean).join(" · "),
      checked: Boolean(ev.programmeUrl && ev.roomsOpenedAt),
    };
  }
  if (r.s.speakerLabel) return { name: r.s.speakerLabel, slug: null, line: null, checked: false };
  return null;
}

async function photosFor(sessionIds: number[], viewer: { id: string; role: string } | null): Promise<Map<number, PhotoView[]>> {
  const out = new Map<number, PhotoView[]>();
  if (sessionIds.length === 0) return out;
  const rows = await db
    .select({ id: slidePhoto.id, sessionId: slidePhoto.sessionId, url: slidePhoto.imageUrl, alt: slidePhoto.imageAlt, userId: slidePhoto.userId, by: user.name })
    .from(slidePhoto)
    .innerJoin(user, eq(user.id, slidePhoto.userId))
    .where(and(inArray(slidePhoto.sessionId, sessionIds), isNull(slidePhoto.removedAt)))
    .orderBy(asc(slidePhoto.createdAt));
  for (const r of rows) {
    const list = out.get(r.sessionId) ?? [];
    list.push({ id: r.id, url: r.url, alt: r.alt, by: r.by, mine: viewer ? r.userId === viewer.id || viewer.role === "editor" : false });
    out.set(r.sessionId, list);
  }
  return out;
}

// Sessions an editor picked for tomorrow's edition ("Picked for tomorrow's edition").
async function pickedFor(sessionIds: number[]): Promise<Set<number>> {
  if (sessionIds.length === 0) return new Set();
  const rows = await db
    .select({ sessionId: story.sessionId })
    .from(editionItem)
    .innerJoin(edition, eq(edition.id, editionItem.editionId))
    .innerJoin(story, eq(story.id, editionItem.storyId))
    .where(and(eq(edition.date, addDays(utcDate(), 1)), inArray(story.sessionId, sessionIds), isNull(story.deletedAt)));
  return new Set(rows.map((r) => r.sessionId!));
}

function stateOf(s: { startsAt: Date; endsAt: Date }, now: Date): SessionView["state"] {
  if (now < s.startsAt) return "later";
  if (now >= s.endsAt) return "earlier";
  return "now";
}

async function buildSessions(
  rows: SessionRow[],
  ev: EventRow,
  viewer: { id: string; role: string } | null,
  now: Date,
  opts: { full: boolean },
): Promise<SessionView[]> {
  const ids = rows.map((r) => r.s.id);
  const [{ bySession, counts }, photos, picked] = await Promise.all([
    loadReplies(ids, viewer?.id ?? null, now),
    photosFor(ids, viewer),
    pickedFor(ids),
  ]);
  const speakerUsers = rows.map((r) => r.speakerUserId).filter((x): x is string => Boolean(x));
  const who = await people(speakerUsers);
  return rows.map((r) => {
    const state = stateOf(r.s, now);
    const all = bySession.get(r.s.id) ?? [];
    const published = all.filter((x) => x.status === "published");
    const top = [...published].sort((a, b) => b.totalTags - a.totalTags || a.createdAt.getTime() - b.createdAt.getTime())[0] ?? null;
    return {
      id: r.s.id,
      title: r.s.title,
      startsAt: r.s.startsAt,
      endsAt: r.s.endsAt,
      span: `${localTime(r.s.startsAt, ev.timeZone)} to ${localTime(r.s.endsAt, ev.timeZone)}`,
      start: localTime(r.s.startsAt, ev.timeZone),
      place: r.s.place,
      topic: r.topicName,
      speaker: speakerOf(r, ev, now, who),
      slides: r.s.slidesUrl ? { url: r.s.slidesUrl, count: r.s.slidesCount } : null,
      replyCount: counts.get(r.s.id) ?? 0,
      replies: opts.full ? all : all.slice(0, ROOM_REPLIES),
      topReply: top && top.totalTags > 0 ? top : null,
      photos: photos.get(r.s.id) ?? [],
      picked: picked.has(r.s.id),
      open: state !== "later",
      state,
    };
  });
}

async function whoIsHere(ev: EventRow, viewerId: string | null, all: boolean, sessions: SessionRow[], now: Date): Promise<Room["here"]> {
  const rows = await db
    .select({ userId: eventPresence.userId, at: eventPresence.createdAt })
    .from(eventPresence)
    .where(eq(eventPresence.eventId, ev.id))
    .orderBy(desc(eventPresence.createdAt));
  const me = rows.some((r) => r.userId === viewerId);
  const others = rows.filter((r) => r.userId !== viewerId);
  const who = await people(others.map((r) => r.userId));
  const followed = viewerId ? new Set((await db.select({ s: follow.subjectId }).from(follow).where(eq(follow.userId, viewerId))).map((r) => r.s)) : new Set<number>();
  const [hostSubject] = ev.hostSubjectId ? await db.select({ userId: subject.userId }).from(subject).where(eq(subject.id, ev.hostSubjectId)) : [];
  const speaking = new Map(
    sessions.filter((s) => s.speakerUserId).map((s) => [s.speakerUserId!, s.s.startsAt <= now && now < s.s.endsAt ? "Speaker, this session" : "Speaker"]),
  );
  const checkedByProgramme = Boolean(ev.programmeUrl && ev.roomsOpenedAt);

  const list: HerePerson[] = others.map((r) => {
    const p = who.get(r.userId);
    let line = [p?.headline, p?.affiliation].filter(Boolean).join(" · ") || "Independent";
    let checked: string | null = null;
    if (hostSubject?.userId === r.userId && ev.hostRole) {
      line = ev.hostRole;
      checked = checkedByProgramme ? programmeTick(ev.hostRole, ev.roomsOpenedAt) : null;
    } else if (speaking.has(r.userId)) {
      line = speaking.get(r.userId)!;
      checked = checkedByProgramme ? programmeTick(line, ev.roomsOpenedAt) : null;
    } else if (p?.checked) {
      line = p.checked.role;
      checked = tickTitle(p.checked);
    }
    return {
      id: r.userId,
      name: p?.name ?? "A member",
      slug: p?.slug ?? null,
      subjectId: p?.subjectId ?? null,
      line,
      checked,
      followed: p?.subjectId ? followed.has(p.subjectId) : false,
    };
  });
  // "People you follow come first."
  list.sort((a, b) => Number(b.followed) - Number(a.followed));
  const shown = all ? list.slice(0, 500) : list.slice(0, HERE_SHOWN);
  return { count: rows.length, me, people: shown, more: list.length - shown.length };
}

export async function getRoom(
  slug: string,
  opts: { day?: string; viewer: { id: string; role: string } | null; everyoneHere?: boolean },
): Promise<Room | null> {
  await io();
  const ev = await findEvent(slug);
  if (!ev) return null;
  const now = new Date();
  const header = await eventHeader(ev, opts.viewer?.id ?? null);
  const dates = eventDays(ev.startsOn, ev.endsOn);
  const today = localDate(now, ev.timeZone);

  // The current day by default; before the event, Day 1; after it, the last day.
  const asked = Number(opts.day);
  const fallback = today < ev.startsOn ? 1 : today > ev.endsOn ? dates.length : dates.indexOf(today) + 1;
  const n = Number.isInteger(asked) && asked >= 1 && asked <= dates.length ? asked : Math.max(1, fallback);
  const date = dates[n - 1];

  const days = dates.map((d, i) => ({ n: i + 1, date: d, tab: `Day ${i + 1} · ${formatDayMonth(d)}`, long: formatLongDate(d) }));
  const allRows = header.open ? await sessionsFor(ev.id) : [];
  const dayRows = allRows.filter((r) => localDate(r.s.startsAt, ev.timeZone) === date);
  const sessions = header.open ? await buildSessions(dayRows, ev, opts.viewer, now, { full: false }) : [];
  const here = await whoIsHere(ev, opts.viewer?.id ?? null, Boolean(opts.everyoneHere), allRows, now);

  return {
    event: header,
    days,
    day: { n, date, long: formatLongDate(date), isToday: date === today, isPast: date < today, isFuture: date > today },
    now: sessions.filter((s) => s.state === "now"),
    later: sessions.filter((s) => s.state === "later"),
    earlier: sessions.filter((s) => s.state === "earlier").reverse(),
    here,
  };
}

export type SessionPage = {
  event: EventHeader;
  dayN: number;
  dayLong: string;
  session: SessionView;
};

export async function getSessionThread(slug: string, sessionId: number, viewer: { id: string; role: string } | null): Promise<SessionPage | null> {
  await io();
  const ev = await findEvent(slug);
  if (!ev) return null;
  const header = await eventHeader(ev, viewer?.id ?? null);
  if (!header.open) return null;
  const rows = await sessionsFor(ev.id, eq(eventSession.id, sessionId));
  if (rows.length === 0) return null;
  const [session] = await buildSessions(rows, ev, viewer, new Date(), { full: true });
  const date = localDate(session.startsAt, ev.timeZone);
  const dates = eventDays(ev.startsOn, ev.endsOn);
  return { event: header, dayN: Math.max(1, dates.indexOf(date) + 1), dayLong: formatLongDate(date), session };
}

// ---------------------------------------------------------------------------
// /live: current and upcoming events
// ---------------------------------------------------------------------------

export type EventListItem = EventHeader & {
  state: "live" | "upcoming";
  dayN: number | null;
  dayCount: number;
  here: number;
  sessions: number;
};

export async function listEvents(viewerId: string | null): Promise<EventListItem[]> {
  await io();
  const now = new Date();
  const rows = await db
    .select({ e: event, name: subject.name, slug: subject.slug })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    // A day either side of UTC covers every time zone; the exact check is below.
    .where(sql`${event.endsOn} >= ${addDays(utcDate(now), -1)}`)
    .orderBy(asc(event.startsOn));
  const out: EventListItem[] = [];
  for (const r of rows) {
    const ev: EventRow = { ...r.e, name: r.name, slug: r.slug };
    const today = localDate(now, ev.timeZone);
    if (today > ev.endsOn) continue;
    const header = await eventHeader(ev, viewerId);
    const dates = eventDays(ev.startsOn, ev.endsOn);
    const live = today >= ev.startsOn;
    const [here] = await db.select({ n: sql<number>`count(*)::int` }).from(eventPresence).where(eq(eventPresence.eventId, ev.id));
    const [count] = await db.select({ n: sql<number>`count(*)::int` }).from(eventSession).where(eq(eventSession.eventId, ev.id));
    out.push({
      ...header,
      state: live ? "live" : "upcoming",
      dayN: live ? dates.indexOf(today) + 1 : null,
      dayCount: dates.length,
      here: here?.n ?? 0,
      sessions: count?.n ?? 0,
    });
  }
  return out;
}

// "Wed 2 Dec to Fri 4 Dec 2026".
export function eventDates(startsOn: string, endsOn: string): string {
  const year = endsOn.slice(0, 4);
  if (startsOn === endsOn) return `${formatDayMonth(startsOn)} ${year}`;
  return `${formatDayMonth(startsOn)} to ${formatDayMonth(endsOn)} ${year}`;
}

// For actions: the session, its event, and whether its thread is open.
export async function sessionForWrite(sessionId: number) {
  const [row] = await db
    .select({ s: eventSession, e: event, name: subject.name, slug: subject.slug })
    .from(eventSession)
    .innerJoin(event, eq(event.id, eventSession.eventId))
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(eq(eventSession.id, sessionId))
    .limit(1);
  if (!row) return null;
  const now = new Date();
  return {
    session: row.s,
    event: { ...row.e, name: row.name, slug: row.slug },
    roomOpen: Boolean(row.e.roomsOpenedAt && row.e.roomsOpenedAt <= now),
    started: row.s.startsAt <= now,
  };
}

export function sessionHref(eventSlug: string, sessionId: number, replyId?: number) {
  return `/live/${eventSlug}/sessions/${sessionId}${replyId ? `#reply-${replyId}` : ""}`;
}

// For page titles.
export async function eventName(slug: string): Promise<string | null> {
  const [row] = await db
    .select({ name: subject.name })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(eq(subject.slug, slug))
    .limit(1);
  return row?.name ?? null;
}

// ---------------------------------------------------------------------------
// LV-04: "From yesterday's room" on Today. The most-tagged session replies from the event day before today, at the
// event, then the busiest sessions, up to three, each linking to its thread. Null when no room was open yesterday.
// ---------------------------------------------------------------------------

export type YesterdayItem =
  | {
      kind: "reply";
      key: string;
      href: string;
      eventName: string;
      sessionTitle: string;
      body: string;
      author: { name: string; slug: string | null; line: string; tick: string | null };
      counts: Record<ReplyTag, number>;
      tags: number;
    }
  | { kind: "session"; key: string; href: string; eventName: string; sessionTitle: string; time: string; place: string | null; replies: number; tags: number };

export type YesterdaysRoom = {
  rooms: { slug: string; name: string; dayN: number; date: string; long: string; isSample: boolean }[];
  items: YesterdayItem[];
};

const YESTERDAY_ITEMS = 3;

export async function getYesterdaysRoom(now: Date = new Date()): Promise<YesterdaysRoom | null> {
  await io();
  // A day either side of UTC covers every time zone; each event is then checked at the event.
  const rows = await db
    .select({ e: event, name: subject.name, slug: subject.slug })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .where(
      and(
        sql`${event.roomsOpenedAt} is not null`,
        sql`${event.startsOn} <= ${addDays(utcDate(now), 1)}`,
        sql`${event.endsOn} >= ${addDays(utcDate(now), -2)}`,
      ),
    )
    .orderBy(asc(event.startsOn));

  const rooms: (YesterdaysRoom["rooms"][number] & { ev: EventRow })[] = [];
  for (const r of rows) {
    const ev: EventRow = { ...r.e, name: r.name, slug: r.slug };
    const today = localDate(now, ev.timeZone);
    const yesterday = addDays(today, -1);
    if (yesterday < ev.startsOn || yesterday > ev.endsOn) continue;
    // The room was open yesterday: opened before midnight at the event.
    if (!ev.roomsOpenedAt || ev.roomsOpenedAt >= zonedTime(today, "00:00", ev.timeZone)) continue;
    const dates = eventDays(ev.startsOn, ev.endsOn);
    rooms.push({ slug: ev.slug, name: ev.name, dayN: dates.indexOf(yesterday) + 1, date: yesterday, long: formatLongDate(yesterday), isSample: SAMPLE_EVENT_SLUGS.has(ev.slug), ev });
  }
  if (rooms.length === 0) return null;

  const sessions = (
    await db
      .select({ id: eventSession.id, eventId: eventSession.eventId, title: eventSession.title, startsAt: eventSession.startsAt, place: eventSession.place })
      .from(eventSession)
      .where(inArray(eventSession.eventId, rooms.map((r) => r.ev.id)))
      .orderBy(asc(eventSession.startsAt))
  ).flatMap((s) => {
    const room = rooms.find((r) => r.ev.id === s.eventId)!;
    return localDate(s.startsAt, room.ev.timeZone) === room.date ? [{ ...s, room }] : [];
  });
  const shownRooms = rooms.map((r) => ({ slug: r.slug, name: r.name, dayN: r.dayN, date: r.date, long: r.long, isSample: r.isSample }));
  if (sessions.length === 0) return { rooms: shownRooms, items: [] };

  const replies = await db
    .select({ id: reply.id, sessionId: reply.sessionId, userId: reply.userId, body: reply.body, createdAt: reply.createdAt })
    .from(reply)
    .where(and(inArray(reply.sessionId, sessions.map((s) => s.id)), eq(reply.status, "published")));
  const tagRows = replies.length
    ? await db
        .select({ replyId: replyTag.replyId, tag: replyTag.tag, n: sql<number>`count(*)::int` })
        .from(replyTag)
        .where(inArray(replyTag.replyId, replies.map((r) => r.id)))
        .groupBy(replyTag.replyId, replyTag.tag)
    : [];
  const countsOf = (replyId: number) => {
    const c = emptyCounts();
    for (const t of tagRows) if (t.replyId === replyId) c[t.tag] = t.n;
    return c;
  };
  const total = (c: Record<ReplyTag, number>) => REPLY_TAGS.reduce((n, t) => n + c[t], 0);

  // The most-tagged replies first; ties go to the earlier reply.
  const ranked = replies
    .map((r) => ({ r, counts: countsOf(r.id) }))
    .map((x) => ({ ...x, tags: total(x.counts) }))
    .filter((x) => x.tags > 0)
    .sort((a, b) => b.tags - a.tags || a.r.createdAt.getTime() - b.r.createdAt.getTime())
    .slice(0, YESTERDAY_ITEMS);
  const who = await people(ranked.map((x) => x.r.userId));
  const items: YesterdayItem[] = ranked.map(({ r, counts, tags }) => {
    const s = sessions.find((x) => x.id === r.sessionId)!;
    const p = who.get(r.userId);
    return {
      kind: "reply",
      key: `r${r.id}`,
      href: sessionHref(s.room.slug, s.id, r.id),
      eventName: s.room.name,
      sessionTitle: s.title,
      body: r.body,
      author: {
        name: p?.name ?? "A member",
        slug: p?.slug ?? null,
        line: p?.checked?.role ?? p?.affiliation ?? "Independent",
        tick: p?.checked ? tickTitle(p.checked) : null,
      },
      counts,
      tags,
    };
  });

  // Then the busiest sessions not already shown, so the section always points at yesterday's threads.
  if (items.length < YESTERDAY_ITEMS) {
    const shown = new Set(ranked.map((x) => x.r.sessionId));
    const busiest = sessions
      .filter((s) => !shown.has(s.id))
      .map((s) => {
        const mine = replies.filter((r) => r.sessionId === s.id);
        return { s, replies: mine.length, tags: mine.reduce((n, r) => n + total(countsOf(r.id)), 0) };
      })
      .sort((a, b) => b.replies - a.replies || b.tags - a.tags || a.s.startsAt.getTime() - b.s.startsAt.getTime())
      .slice(0, YESTERDAY_ITEMS - items.length);
    for (const b of busiest) {
      items.push({
        kind: "session",
        key: `s${b.s.id}`,
        href: sessionHref(b.s.room.slug, b.s.id),
        eventName: b.s.room.name,
        sessionTitle: b.s.title,
        time: localTime(b.s.startsAt, b.s.room.ev.timeZone),
        place: b.s.place,
        replies: b.replies,
        tags: b.tags,
      });
    }
  }
  return { rooms: shownRooms, items };
}
