// Today (Onboarding-Today board) and the joining steps (Onboarding-0 to -3): the data they read.
// Everything here queries the tables directly and renders per request.
import "server-only";
import { io } from "next/cache";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { EditionSlot, ReplyTag } from "@/db/schema";
import { FORMER_MEMBER_ID } from "@/lib/account";
import { addDays, lockMoment, utcDate } from "@/lib/dates";
import { risingInTopic, risingTopicFor, risingTopicsThisWeek, weekReceiptsInTopic, weekStart, type Receipt } from "@/lib/standing";

const {
  user,
  subject,
  follow,
  story,
  storySubject,
  storySource,
  edition,
  editionItem,
  reply,
  replyTag,
  roleCheck,
  company,
  standingReceipt,
  dismissal,
  honour,
  ask,
  askAnswer,
  event,
  eventSession,
  eventPresence,
} = schema;

// ---------------------------------------------------------------------------
// The member's own flags
// ---------------------------------------------------------------------------

export type MemberFlags = {
  name: string;
  email: string;
  onboardedAt: Date | null;
  tourDoneAt: Date | null;
  emailMorning: boolean;
  emailWeekly: boolean;
};

export async function getMemberFlags(userId: string): Promise<MemberFlags | null> {
  const [row] = await db
    .select({
      name: user.name,
      email: user.email,
      onboardedAt: user.onboardedAt,
      tourDoneAt: user.tourDoneAt,
      emailMorning: user.emailMorning,
      emailWeekly: user.emailWeekly,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

// The seed's content is labelled "Sample data" on screen. Tables without an isSample column (receipts, honours,
// events) count as sample while the archive still holds seeded articles.
export async function isSampleMode(): Promise<boolean> {
  const [row] = await db.select({ id: story.id }).from(story).where(eq(story.isSample, true)).limit(1);
  return Boolean(row);
}

// ---------------------------------------------------------------------------
// Forecasts: the public track record (/forecasts), linked from every Forecast card and article.
// ---------------------------------------------------------------------------

export const FORECAST_KIND = "Forecast";
export type ForecastConfidence = "low" | "medium" | "high";
export type ForecastOutcome = "right" | "wrong" | "partly";

export type ForecastRow = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  publishedAt: Date | null;
  confidence: ForecastConfidence | null;
  due: string | null;
  outcome: ForecastOutcome | null;
  outcomeNote: string | null;
  checkedAt: Date | null;
  isSample: boolean;
  kicker: string | null;
};

export type ForecastRecord = { rows: ForecastRow[]; checked: number; right: number; partly: number; wrong: number; waiting: number };

// Every published Forecast, newest first, with how it turned out. Nothing is left out, right or wrong.
export async function getForecasts(): Promise<ForecastRecord> {
  await io();
  const rows = await db
    .select({
      id: story.id,
      slug: story.slug,
      title: story.title,
      summary: story.summary,
      publishedAt: story.publishedAt,
      confidence: story.forecastConfidence,
      due: story.forecastDue,
      outcome: story.forecastOutcome,
      outcomeNote: story.forecastOutcomeNote,
      checkedAt: story.forecastCheckedAt,
      isSample: story.isSample,
      // "story"."id" written out: in a one-table select Drizzle prints ${story.id} as a bare "id", which the subquery
      // would read as the topic's own id.
      kicker: sql<string | null>`(select s.name from ${storySubject} ss join ${subject} s on s.id = ss.subject_id
        where ss.story_id = "story"."id" order by ss."primary" desc, s.id limit 1)`,
    })
    .from(story)
    .where(and(eq(story.kind, FORECAST_KIND), eq(story.status, "published"), isNull(story.deletedAt), lte(story.publishedAt, new Date())))
    .orderBy(desc(story.publishedAt), desc(story.id));
  const count = (o: ForecastOutcome) => rows.filter((r) => r.outcome === o).length;
  const right = count("right");
  const partly = count("partly");
  const wrong = count("wrong");
  return { rows, checked: right + partly + wrong, right, partly, wrong, waiting: rows.length - right - partly - wrong };
}

// ---------------------------------------------------------------------------
// Joining (Onboarding-1 to -3)
// ---------------------------------------------------------------------------

// The twelve topics and six projects on step 2, in the board's order.
export const ONBOARDING_TOPIC_SLUGS = [
  "accessibility",
  "ai",
  "drupal-cms",
  "drupal-core",
  "security",
  "recipes",
  "site-building",
  "front-end",
  "localgov-drupal",
  "events",
  "community",
  "tutorials",
] as const;
export const ONBOARDING_PROJECT_SLUGS = ["webform", "paragraphs", "metatag", "pathauto", "gin", "search-api"] as const;

export type ChoiceSubject = { id: number; slug: string; name: string; kind: "topic" | "module" };

export async function getOnboardingSubjects(): Promise<{ topics: ChoiceSubject[]; projects: ChoiceSubject[] }> {
  const slugs = [...ONBOARDING_TOPIC_SLUGS, ...ONBOARDING_PROJECT_SLUGS];
  const rows = await db.select({ id: subject.id, slug: subject.slug, name: subject.name, kind: subject.kind }).from(subject).where(inArray(subject.slug, slugs));
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const pick = (list: readonly string[], kind: "topic" | "module") =>
    list.flatMap((slug) => {
      const r = bySlug.get(slug);
      return r && r.kind === kind ? [{ id: r.id, slug: r.slug, name: r.name, kind }] : [];
    });
  return { topics: pick(ONBOARDING_TOPIC_SLUGS, "topic"), projects: pick(ONBOARDING_PROJECT_SLUGS, "module") };
}

export async function followedAmong(userId: string, subjectIds: number[]): Promise<number[]> {
  if (subjectIds.length === 0) return [];
  const rows = await db
    .select({ id: follow.subjectId })
    .from(follow)
    .where(and(eq(follow.userId, userId), inArray(follow.subjectId, subjectIds)));
  return rows.map((r) => r.id);
}

// The primary subject of the article a member joined from, so step 2 starts with it ticked.
export async function primarySubjectOf(articleSlug: string): Promise<number | null> {
  const [row] = await db
    .select({ id: storySubject.subjectId })
    .from(storySubject)
    .innerJoin(story, eq(story.id, storySubject.storyId))
    .where(and(eq(story.slug, articleSlug), eq(storySubject.primary, true)))
    .limit(1);
  return row?.id ?? null;
}

export type PreviewRow = {
  id: number;
  title: string;
  topic: string | null;
  topicSlug: string | null;
  imageUrl: string | null;
  readMinutes: number;
  subjectIds: number[];
  lead: boolean;
  editorPick: boolean;
  isSample: boolean;
};

// Step 2's "Your edition" preview: the latest edition's lead and picks, plus recent articles that only a follow
// would add. Null when no edition has been published, so the step falls back to the board's sample rows.
export async function getEditionPreview(): Promise<PreviewRow[] | null> {
  await io();
  const today = utcDate();
  const [ed] = await db
    .select()
    .from(edition)
    .where(and(eq(edition.status, "published"), lte(edition.date, today)))
    .orderBy(desc(edition.date))
    .limit(1);
  if (!ed) return null;
  const items = await db.select().from(editionItem).where(eq(editionItem.editionId, ed.id)).orderBy(asc(editionItem.position));
  const inEdition = items.filter((i) => i.slot === "lead" || i.slot === "pick");
  if (!inEdition.some((i) => i.slot === "lead")) return null;
  const since = lockMoment(addDays(ed.date, -1));
  const extra = await db
    .select({ id: story.id })
    .from(story)
    .where(
      and(
        eq(story.status, "published"),
        isNull(story.deletedAt),
        gte(story.publishedAt, since),
        lte(story.publishedAt, new Date()),
        items.length ? sql`${story.id} NOT IN ${items.map((i) => i.storyId)}` : undefined,
      ),
    )
    .orderBy(desc(story.publishedAt))
    .limit(8);
  const ids = [...inEdition.map((i) => i.storyId), ...extra.map((e) => e.id)];
  const cards = await cardBasics(ids);
  return ids.flatMap((id) => {
    const c = cards.get(id);
    if (!c) return [];
    const item = inEdition.find((i) => i.storyId === id);
    return [
      {
        id,
        title: c.title,
        topic: c.kicker?.name ?? null,
        topicSlug: c.kicker?.slug ?? null,
        imageUrl: c.imageUrl,
        readMinutes: c.readMinutes,
        subjectIds: c.subjectIds,
        lead: item?.slot === "lead",
        editorPick: Boolean(item),
        isSample: c.isSample,
      },
    ];
  });
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

type Basic = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  body: string;
  readMinutes: number;
  publishedAt: Date | null;
  isSample: boolean;
  imageUrl: string | null;
  imageAlt: string | null;
  kicker: { slug: string; name: string } | null;
  subjectIds: number[];
  kind: string;
  // Forecasts (kind "Forecast"): shown on the card with a link to the public track record at /forecasts.
  forecast: { confidence: ForecastConfidence | null; due: string | null; outcome: ForecastOutcome | null } | null;
};

async function cardBasics(ids: number[]): Promise<Map<number, Basic>> {
  const out = new Map<number, Basic>();
  if (ids.length === 0) return out;
  const [rows, subs] = await Promise.all([
    db.select().from(story).where(and(inArray(story.id, ids), isNull(story.deletedAt))),
    db
      .select({ storyId: storySubject.storyId, subjectId: subject.id, slug: subject.slug, name: subject.name, primary: storySubject.primary })
      .from(storySubject)
      .innerJoin(subject, eq(subject.id, storySubject.subjectId))
      .where(inArray(storySubject.storyId, ids)),
  ]);
  for (const r of rows) {
    const mine = subs.filter((s) => s.storyId === r.id);
    const k = mine.find((s) => s.primary) ?? mine[0];
    out.set(r.id, {
      id: r.id,
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      body: r.body,
      readMinutes: r.readMinutes,
      publishedAt: r.publishedAt,
      isSample: r.isSample,
      imageUrl: r.imageUrl,
      imageAlt: r.imageAlt,
      kicker: k ? { slug: k.slug, name: k.name } : null,
      subjectIds: mine.map((s) => s.subjectId),
      kind: r.kind,
      forecast: r.kind === FORECAST_KIND ? { confidence: r.forecastConfidence, due: r.forecastDue, outcome: r.forecastOutcome } : null,
    });
  }
  return out;
}

export const TAG_ORDER: ReplyTag[] = ["helped", "backed", "new", "changed"];
export type TagCounts = Record<ReplyTag, number>;

export type TopInsight = {
  replyId: number;
  body: string;
  authorName: string;
  authorSlug: string | null;
  // "Quoted in this article", shown with the green tick, and the tick's title.
  role: string | null;
  roleTitle: string | null;
  // "Site builder · Independent".
  detail: string;
  onRecord: boolean;
  tags: TagCounts;
  mine: ReplyTag[];
  own: boolean;
};

export type TodayCard = Omit<Basic, "body"> & {
  replies: number;
  repliesFromPeople: number;
  insight: TopInsight | null;
  pickedBy: string | null;
};

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

async function decorate(basics: Basic[], viewerId: string | null, pickedBy: Map<number, string | null>): Promise<TodayCard[]> {
  const ids = basics.map((b) => b.id);
  if (ids.length === 0) return [];

  const [counts, pinned] = await Promise.all([
    db
      .select({
        storyId: reply.storyId,
        n: sql<number>`count(*)::int`,
        // "reply"."…" written out: in a one-table select Drizzle prints ${reply.storyId} as a bare "story_id", which the
        // subquery would read as its own column, so every reply would count.
        people: sql<number>`(count(*) filter (where exists (
          select 1 from ${storySubject} ss join ${subject} s on s.id = ss.subject_id
          where ss.story_id = "reply"."story_id" and s.user_id = "reply"."user_id")))::int`,
      })
      .from(reply)
      .where(and(inArray(reply.storyId, ids), eq(reply.status, "published")))
      .groupBy(reply.storyId),
    db
      .select({
        id: reply.id,
        storyId: reply.storyId,
        userId: reply.userId,
        body: reply.body,
        onRecordAt: reply.onRecordAt,
        name: user.name,
        headline: user.headline,
        companyId: user.companyId,
        workEmailVerifiedAt: user.workEmailVerifiedAt,
      })
      .from(reply)
      .innerJoin(user, eq(user.id, reply.userId))
      .where(and(inArray(reply.storyId, ids), isNotNull(reply.pinnedAt), eq(reply.status, "published"))),
  ]);

  const replyIds = pinned.map((p) => p.id);
  const authorIds = [...new Set(pinned.map((p) => p.userId))];
  const companyIds = [...new Set(pinned.flatMap((p) => (p.companyId && p.workEmailVerifiedAt ? [p.companyId] : [])))];
  const [tagRows, myTags, people, roles, checks, companies] = await Promise.all([
    replyIds.length
      ? db
          .select({ replyId: replyTag.replyId, tag: replyTag.tag, n: sql<number>`count(*)::int` })
          .from(replyTag)
          .where(inArray(replyTag.replyId, replyIds))
          .groupBy(replyTag.replyId, replyTag.tag)
      : [],
    replyIds.length && viewerId
      ? db
          .select({ replyId: replyTag.replyId, tag: replyTag.tag })
          .from(replyTag)
          .where(and(inArray(replyTag.replyId, replyIds), eq(replyTag.userId, viewerId)))
      : [],
    authorIds.length
      ? db.select({ id: subject.id, slug: subject.slug, userId: subject.userId }).from(subject).where(and(inArray(subject.userId, authorIds), eq(subject.kind, "person")))
      : [],
    authorIds.length
      ? db
          .select({ storyId: storySubject.storyId, userId: subject.userId, role: storySubject.role })
          .from(storySubject)
          .innerJoin(subject, eq(subject.id, storySubject.subjectId))
          .where(and(inArray(storySubject.storyId, ids), inArray(subject.userId, authorIds), isNotNull(storySubject.role)))
      : [],
    authorIds.length
      ? db
          .select({ userId: roleCheck.userId, role: roleCheck.role, checkedAgainst: roleCheck.checkedAgainst, decidedAt: roleCheck.decidedAt })
          .from(roleCheck)
          .where(and(inArray(roleCheck.userId, authorIds), eq(roleCheck.status, "confirmed")))
          .orderBy(desc(roleCheck.decidedAt))
      : [],
    companyIds.length
      ? db.select({ id: company.id, name: subject.name }).from(company).innerJoin(subject, eq(subject.id, company.subjectId)).where(inArray(company.id, companyIds))
      : [],
  ]);

  return basics.map((b) => {
    const c = counts.find((x) => x.storyId === b.id);
    const p = pinned.find((x) => x.storyId === b.id);
    let insight: TopInsight | null = null;
    if (p) {
      const tags: TagCounts = { helped: 0, backed: 0, new: 0, changed: 0 };
      for (const t of tagRows) if (t.replyId === p.id) tags[t.tag] = t.n;
      const articleRole = roles.find((r) => r.storyId === b.id && r.userId === p.userId)?.role ?? null;
      const checked = checks.find((r) => r.userId === p.userId);
      const role = articleRole ?? checked?.role ?? null;
      const roleTitle = articleRole
        ? `Role checked by an editor: ${articleRole}, against the article${b.publishedAt ? ` on ${shortDate.format(b.publishedAt)}` : ""}`
        : checked
          ? `Role checked by an editor: ${checked.role}, against ${checked.checkedAgainst}${checked.decidedAt ? ` on ${shortDate.format(checked.decidedAt)}` : ""}`
          : null;
      const employer = p.companyId && p.workEmailVerifiedAt ? (companies.find((x) => x.id === p.companyId)?.name ?? null) : null;
      insight = {
        replyId: p.id,
        body: p.body,
        authorName: p.name,
        authorSlug: people.find((x) => x.userId === p.userId)?.slug ?? null,
        role,
        roleTitle,
        // The former-member placeholder holds a deleted member's replies: no headline or employer to show.
        detail: p.userId === FORMER_MEMBER_ID ? "" : [p.headline, employer ?? "Independent"].filter(Boolean).join(" · "),
        onRecord: Boolean(p.onRecordAt),
        tags,
        mine: myTags.filter((t) => t.replyId === p.id).map((t) => t.tag),
        own: viewerId === p.userId,
      };
    }
    const { body: _body, ...rest } = b;
    void _body;
    return { ...rest, replies: c?.n ?? 0, repliesFromPeople: c?.people ?? 0, insight, pickedBy: pickedBy.get(b.id) ?? null };
  });
}

// ---------------------------------------------------------------------------
// Today's edition: lead, picks ordered by follows, from follows, and This day in Drupal
// ---------------------------------------------------------------------------

export type ThisDay = TodayCard & {
  paragraphs: string[];
  source: { label: string; url: string } | null;
};

export type Edition = {
  date: string;
  isToday: boolean;
  title: string;
  intro: string;
  lead: TodayCard | null;
  picks: (TodayCard & { followed: boolean; movedUp: boolean })[];
  fromFollows: TodayCard[];
  thisDay: ThisDay | null;
  followCount: number;
  // No editor published it by the lock, so Drush Hour put it together itself.
  autoPicked: boolean;
};

const FROM_FOLLOWS_LIMIT = 5;

export async function getEdition(viewerId: string | null): Promise<Edition | null> {
  await io();
  const today = utcDate();
  const [ed] = await db
    .select()
    .from(edition)
    .where(and(eq(edition.status, "published"), lte(edition.date, today)))
    .orderBy(desc(edition.date))
    .limit(1);
  if (!ed) return null;

  const items = await db.select().from(editionItem).where(eq(editionItem.editionId, ed.id)).orderBy(asc(editionItem.position));
  const followed = new Set(
    viewerId ? (await db.select({ id: follow.subjectId }).from(follow).where(eq(follow.userId, viewerId))).map((r) => r.id) : [],
  );

  // Articles since the previous edition locked that match the member's follows and that editors did not pick.
  let extraIds: number[] = [];
  if (followed.size > 0) {
    const rows = await db
      .selectDistinct({ id: story.id })
      .from(story)
      .innerJoin(storySubject, eq(storySubject.storyId, story.id))
      .where(
        and(
          eq(story.status, "published"),
          isNull(story.deletedAt),
          gte(story.publishedAt, lockMoment(addDays(ed.date, -1))),
          lte(story.publishedAt, new Date()),
          inArray(storySubject.subjectId, [...followed]),
          items.length ? sql`${story.id} NOT IN ${items.map((i) => i.storyId)}` : undefined,
        ),
      );
    extraIds = rows.map((r) => r.id);
  }

  const pickerIds = [...new Set(items.flatMap((i) => (i.pickedBy ? [i.pickedBy] : [])))];
  const [basics, pickers] = await Promise.all([
    cardBasics([...items.map((i) => i.storyId), ...extraIds]),
    pickerIds.length ? db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, pickerIds)) : [],
  ]);
  const pickedBy = new Map(items.map((i) => [i.storyId, pickers.find((p) => p.id === i.pickedBy)?.name ?? null]));
  const all = await decorate([...basics.values()], viewerId, pickedBy);
  const card = new Map(all.map((c) => [c.id, c]));
  const bySlot = (slot: EditionSlot) => items.filter((i) => i.slot === slot).flatMap((i) => (card.has(i.storyId) ? [card.get(i.storyId)!] : []));
  const overlap = (c: TodayCard) => c.subjectIds.filter((id) => followed.has(id)).length;

  const picks = bySlot("pick")
    .map((c, i) => ({ c, i, score: overlap(c) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ c, i, score }, shown) => ({ ...c, followed: score > 0, movedUp: score > 0 && shown < i }));

  const fromFollows = extraIds
    .flatMap((id) => (card.has(id) ? [card.get(id)!] : []))
    .sort((a, b) => overlap(b) - overlap(a) || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, FROM_FOLLOWS_LIMIT);

  const day = bySlot("this_day")[0] ?? null;
  let thisDay: ThisDay | null = null;
  if (day) {
    const [src] = await db.select({ label: storySource.label, url: storySource.url }).from(storySource).where(eq(storySource.storyId, day.id)).orderBy(asc(storySource.position)).limit(1);
    const body = basics.get(day.id)?.body ?? "";
    thisDay = {
      ...day,
      paragraphs: body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p && !p.startsWith("## ")),
      source: src ?? null,
    };
  }

  return {
    date: ed.date,
    isToday: ed.date === today,
    title: ed.title,
    intro: ed.intro,
    lead: bySlot("lead")[0] ?? null,
    picks,
    fromFollows,
    thisDay,
    followCount: followed.size,
    autoPicked: ed.autoPicked,
  };
}

// ---------------------------------------------------------------------------
// The top slot ("From Drush Hour"): the monthly recap, or Community Honours. One card at a time; closing one
// writes a dismissal, and the next card (if any) shows on the next visit.
// ---------------------------------------------------------------------------

// The recap of last month shows for the first week of the month; honours for a week after they are announced.
export const RECAP_DAYS = 7;
export const HONOURS_DAYS = 7;

export type RecapCard = {
  kind: "recap";
  key: string;
  month: string;
  firstName: string;
  points: number;
  receipts: number;
  topTopic: string | null;
  profileSlug: string | null;
  dismissed: boolean;
  sample: boolean;
};
export type HonoursCard = {
  kind: "honours";
  key: string;
  year: number;
  announcedToday: boolean;
  announcedOn: string;
  // An event on today, for "Announced today at {event}".
  eventName: string | null;
  honourees: { name: string; slug: string; reason: string }[];
  dismissed: boolean;
  sample: boolean;
};
export type TopCard = RecapCard | HonoursCard;

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

export async function getTopCards(viewer: { id: string; name: string }, opts: { sample: boolean; eventName: string | null }): Promise<TopCard[]> {
  await io();
  const now = new Date();
  const cards: TopCard[] = [];
  const dismissed = new Set(
    (await db.select({ key: dismissal.key }).from(dismissal).where(eq(dismissal.userId, viewer.id))).map((d) => d.key),
  );

  // Monthly recap: last month's receipts.
  if (now.getUTCDate() <= RECAP_DAYS) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rows = await db
      .select({ topic: subject.name, points: sql<number>`sum(${standingReceipt.points})::int`, n: sql<number>`count(*)::int` })
      .from(standingReceipt)
      .innerJoin(subject, eq(subject.id, standingReceipt.topicId))
      .where(and(eq(standingReceipt.userId, viewer.id), gte(standingReceipt.createdAt, start), lt(standingReceipt.createdAt, end)))
      .groupBy(subject.name)
      .orderBy(desc(sql`sum(${standingReceipt.points})`));
    const points = rows.reduce((s, r) => s + r.points, 0);
    const receipts = rows.reduce((s, r) => s + r.n, 0);
    if (receipts > 0 && points > 0) {
      const [me] = await db.select({ slug: subject.slug }).from(subject).where(and(eq(subject.userId, viewer.id), eq(subject.kind, "person"))).limit(1);
      const key = `recap:${start.toISOString().slice(0, 7)}`;
      cards.push({
        kind: "recap",
        key,
        month: monthName.format(start),
        firstName: viewer.name.trim().split(/\s+/)[0] || viewer.name,
        points,
        receipts,
        topTopic: rows[0]?.topic ?? null,
        profileSlug: me?.slug ?? null,
        dismissed: dismissed.has(key),
        sample: opts.sample,
      });
    }
  }

  // Community Honours, for a week after they are announced.
  const since = new Date(now.getTime() - HONOURS_DAYS * 24 * 3600 * 1000);
  const honours = await db
    .select({ year: honour.year, reason: honour.reason, announcedAt: honour.announcedAt, name: subject.name, slug: subject.slug })
    .from(honour)
    .innerJoin(subject, eq(subject.id, honour.subjectId))
    .where(and(gte(honour.announcedAt, since), lte(honour.announcedAt, now)))
    .orderBy(desc(honour.year), asc(honour.id));
  if (honours.length) {
    const year = honours[0].year;
    const mine = honours.filter((h) => h.year === year);
    const announced = mine[0].announcedAt;
    const key = `honours:${year}`;
    cards.push({
      kind: "honours",
      key,
      year,
      announcedToday: utcDate(announced) === utcDate(now),
      announcedOn: shortDate.format(announced),
      eventName: opts.eventName,
      honourees: mine.map((h) => ({ name: h.name, slug: h.slug, reason: h.reason })),
      dismissed: dismissed.has(key),
      sample: opts.sample,
    });
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Right column: your follows, Rising in {topic}, Open Asks
// ---------------------------------------------------------------------------

export async function getFollowChips(userId: string): Promise<{ names: string[]; projects: string[] }> {
  const rows = await db
    .select({ name: subject.name, kind: subject.kind })
    .from(follow)
    .innerJoin(subject, eq(subject.id, follow.subjectId))
    .where(eq(follow.userId, userId))
    .orderBy(asc(follow.createdAt), asc(subject.name));
  return { names: rows.map((r) => r.name), projects: rows.filter((r) => r.kind === "module").map((r) => r.name) };
}

export type RisingRow = { userId: string; name: string; slug: string | null; subjectId: number | null; points: number; isNew: boolean; followed: boolean };
export type Rising = { topic: string; topicSlug: string; rows: RisingRow[] };

const RISING_LIMIT = 5;

// Rising in {topic}: the five members who earned the most Standing in one topic this week (decision 10).
// Which topic, and who counts as new, come from Standing (src/lib/standing.ts) so the profile and Today agree.
export async function getRising(viewerId: string | null): Promise<Rising | null> {
  await io();
  let topic = await risingTopicFor(viewerId);
  let rows = topic ? await risingInTopic(topic.id, RISING_LIMIT) : [];
  // The member's own topic may be quiet this week: then show the busiest one.
  if (rows.length === 0 && viewerId) {
    topic = await risingTopicFor(null);
    rows = topic ? await risingInTopic(topic.id, RISING_LIMIT) : [];
  }
  if (!topic || rows.length === 0) return null;
  const ids = rows.map((r) => r.subjectId).filter((id): id is number => id !== null);
  const followed = new Set(
    viewerId && ids.length
      ? (await db.select({ id: follow.subjectId }).from(follow).where(and(eq(follow.userId, viewerId), inArray(follow.subjectId, ids)))).map((r) => r.id)
      : [],
  );
  return {
    topic: topic.name,
    topicSlug: topic.slug,
    rows: rows.map((r) => ({
      userId: r.userId,
      name: r.name,
      slug: r.slug,
      subjectId: r.subjectId,
      points: r.points,
      isNew: r.isNew,
      followed: r.subjectId !== null && followed.has(r.subjectId),
    })),
  };
}

export type OpenAsk = { id: number; title: string; topic: string; answers: number; createdAt: Date };

export async function getOpenAsks(limit = 3): Promise<OpenAsk[]> {
  return db
    .select({
      id: ask.id,
      title: ask.title,
      topic: subject.name,
      createdAt: ask.createdAt,
      answers: sql<number>`(select count(*) from ${askAnswer} a where a.ask_id = ${ask.id})::int`,
    })
    .from(ask)
    .innerJoin(subject, eq(subject.id, ask.topicId))
    .where(isNull(ask.solutionAnswerId))
    .orderBy(desc(ask.createdAt))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Live events tab: rooms for events on now, the next event, and what is coming up
// ---------------------------------------------------------------------------

export type LiveSession = { title: string; start: string; end: string; place: string | null; speaker: string | null; replies: number };
export type LiveRoom = {
  slug: string;
  name: string;
  roomOpen: boolean;
  day: number;
  days: number;
  dateLabel: string;
  present: number;
  current: LiveSession | null;
  // When nothing is on this minute, the next session.
  next: LiveSession | null;
  later: { time: string; title: string }[];
};
export type LiveEvents = {
  onNow: LiveRoom[];
  next: { subjectId: number; name: string; startsOn: string; followed: boolean } | null;
  last: { slug: string; name: string; startsOn: string; endsOn: string } | null;
  comingUp: { slug: string; name: string; startsOn: string; endsOn: string; city: string | null; online: boolean }[];
};

function localDate(d: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return utcDate(d);
  }
}

function localTime(d: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export async function getLiveEvents(viewerId: string | null): Promise<LiveEvents> {
  await io();
  const now = new Date();
  // A day either side of UTC, then each event is checked in its own time zone.
  const events = await db
    .select({
      id: event.id,
      subjectId: event.subjectId,
      slug: subject.slug,
      name: subject.name,
      city: event.city,
      online: event.online,
      startsOn: event.startsOn,
      endsOn: event.endsOn,
      timeZone: event.timeZone,
      roomsOpenedAt: event.roomsOpenedAt,
    })
    .from(event)
    .innerJoin(subject, eq(subject.id, event.subjectId))
    .orderBy(asc(event.startsOn));

  const onNow = events.filter((e) => {
    const local = localDate(now, e.timeZone);
    return e.startsOn <= local && local <= e.endsOn;
  });
  const upcoming = events.filter((e) => e.startsOn > localDate(now, e.timeZone) && !onNow.includes(e));
  const past = events.filter((e) => e.endsOn < localDate(now, e.timeZone) && e.roomsOpenedAt);

  const rooms: LiveRoom[] = [];
  for (const e of onNow) {
    const local = localDate(now, e.timeZone);
    const from = new Date(Date.parse(`${addDays(local, -1)}T00:00:00Z`));
    const to = new Date(Date.parse(`${addDays(local, 2)}T00:00:00Z`));
    const [sessions, [present]] = await Promise.all([
      db
        .select({
          id: eventSession.id,
          title: eventSession.title,
          startsAt: eventSession.startsAt,
          endsAt: eventSession.endsAt,
          place: eventSession.place,
          speakerLabel: eventSession.speakerLabel,
          speaker: subject.name,
          replies: sql<number>`(select count(*) from ${reply} r where r.session_id = ${eventSession.id} and r.status = 'published')::int`,
        })
        .from(eventSession)
        .leftJoin(subject, eq(subject.id, eventSession.speakerSubjectId))
        .where(and(eq(eventSession.eventId, e.id), gte(eventSession.startsAt, from), lte(eventSession.startsAt, to)))
        .orderBy(asc(eventSession.startsAt)),
      db.select({ n: sql<number>`count(*)::int` }).from(eventPresence).where(eq(eventPresence.eventId, e.id)),
    ]);
    const todays = sessions.filter((s) => localDate(s.startsAt, e.timeZone) === local);
    const asSession = (s: (typeof todays)[number]): LiveSession => ({
      title: s.title,
      start: localTime(s.startsAt, e.timeZone),
      end: localTime(s.endsAt, e.timeZone),
      place: s.place,
      speaker: s.speaker ?? s.speakerLabel,
      replies: s.replies,
    });
    const current = todays.find((s) => s.startsAt <= now && now < s.endsAt) ?? null;
    const coming = todays.filter((s) => s.startsAt > now);
    const nextOne = current ? null : (coming[0] ?? null);
    rooms.push({
      slug: e.slug,
      name: e.name,
      roomOpen: Boolean(e.roomsOpenedAt),
      day: daysBetween(e.startsOn, local) + 1,
      days: daysBetween(e.startsOn, e.endsOn) + 1,
      dateLabel: local,
      present: present?.n ?? 0,
      current: current ? asSession(current) : null,
      next: nextOne ? asSession(nextOne) : null,
      later: coming
        .filter((s) => s !== nextOne)
        .slice(0, 3)
        .map((s) => ({ time: localTime(s.startsAt, e.timeZone), title: s.title })),
    });
  }

  const nextEvent = upcoming[0] ?? null;
  const followedNext =
    nextEvent && viewerId
      ? (await db.select({ id: follow.subjectId }).from(follow).where(and(eq(follow.userId, viewerId), eq(follow.subjectId, nextEvent.subjectId))).limit(1)).length > 0
      : false;
  const last = past.at(-1) ?? null;
  return {
    onNow: rooms,
    next: nextEvent ? { subjectId: nextEvent.subjectId, name: nextEvent.name, startsOn: nextEvent.startsOn, followed: followedNext } : null,
    last: last ? { slug: last.slug, name: last.name, startsOn: last.startsOn, endsOn: last.endsOn } : null,
    comingUp: upcoming.slice(0, 3).map((e) => ({ slug: e.slug, name: e.name, startsOn: e.startsOn, endsOn: e.endsOn, city: e.city, online: e.online })),
  };
}

// The name of an event on today, for the honours card ("Announced today at {event}").
export function eventOnToday(live: LiveEvents): string | null {
  return live.onNow[0]?.name ?? null;
}

// ---------------------------------------------------------------------------
// /rising: this week's full list for one topic, with the receipts behind every point. This week only: there is
// no all-time leaderboard.
// ---------------------------------------------------------------------------

export const RISING_PAGE_LIMIT = 25;

export type RisingPageRow = RisingRow & { byline: string; initials: string; receipts: Receipt[] };
export type RisingPage = {
  topics: { name: string; slug: string; points: number; members: number }[];
  topic: { name: string; slug: string } | null;
  rows: RisingPageRow[];
  since: Date;
};

export async function getRisingPage(topicSlug: string | null, viewerId: string | null): Promise<RisingPage> {
  await io();
  const since = weekStart();
  const topics = await risingTopicsThisWeek();
  let topic: { id: number; name: string; slug: string } | null = null;
  if (topicSlug) {
    topic = topics.find((t) => t.slug === topicSlug) ?? null;
    if (!topic) {
      // A real topic with nothing earned this week still gets its own (empty) page.
      const [row] = await db
        .select({ id: subject.id, name: subject.name, slug: subject.slug })
        .from(subject)
        .where(and(eq(subject.slug, topicSlug), eq(subject.kind, "topic")))
        .limit(1);
      topic = row ?? null;
    }
  }
  if (!topic && !topicSlug) {
    // The same topic Today's Rising shows this member, when it had any Standing this week.
    const mine = await risingTopicFor(viewerId);
    topic = (mine && topics.find((t) => t.id === mine.id)) ?? topics[0] ?? null;
  }
  const shownTopics = topics.map((t) => ({ name: t.name, slug: t.slug, points: t.points, members: t.members }));
  if (!topic) return { topics: shownTopics, topic: null, rows: [], since };

  const rows = await risingInTopic(topic.id, RISING_PAGE_LIMIT);
  const ids = rows.map((r) => r.subjectId).filter((id): id is number => id !== null);
  const [receipts, followedRows] = await Promise.all([
    weekReceiptsInTopic(topic.id, rows.map((r) => r.userId)),
    viewerId && ids.length ? db.select({ id: follow.subjectId }).from(follow).where(and(eq(follow.userId, viewerId), inArray(follow.subjectId, ids))) : [],
  ]);
  const followed = new Set(followedRows.map((r) => r.id));
  return {
    topics: shownTopics,
    topic: { name: topic.name, slug: topic.slug },
    rows: rows.map((r) => ({
      userId: r.userId,
      name: r.name,
      slug: r.slug,
      subjectId: r.subjectId,
      points: r.points,
      isNew: r.isNew,
      followed: r.subjectId !== null && followed.has(r.subjectId),
      byline: r.byline,
      initials: r.initials,
      receipts: receipts.get(r.userId) ?? [],
    })),
    since,
  };
}
