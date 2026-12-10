// The thread under every article (App-Thread, App-Welcome): replies, tags, the Top insight, the people named in
// the article with their checked roles, and the corrections log. Reads only, plus the reply notifications.
import "server-only";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ReplyStatus, ReplyTag } from "@/db/schema";
import { formatShortDate } from "@/lib/dates";
import { notify } from "@/lib/notify";

const { reply, replyTag, user, subject, company, roleCheck, storySubject, story, correction, standingReceipt, edition, editionItem } = schema;

export const TAGS: { key: ReplyTag; label: string }[] = [
  { key: "helped", label: "Helped me" },
  { key: "backed", label: "Backed up" },
  { key: "new", label: "New to me" },
  { key: "changed", label: "Changed my view" },
];

// Decision 9: a new member's first three replies wait for an editor on the Desk.
export const HELD_FIRST = 3;
export const REPLY_MAX = 4000;

// ---------------------------------------------------------------------------
// People: name, checked role (the green tick), headline and employer
// ---------------------------------------------------------------------------

export type Tick = { label: string; title: string };

export type PersonView = {
  userId: string;
  name: string;
  // The member's own profile (/people/[slug]), when they have one.
  profileSlug: string | null;
  // A confirmed role check wins; otherwise the role an editor gave them in this article.
  tick: Tick | null;
  // Shown only when no confirmed role replaces it.
  headline: string | null;
  // Null shows "Independent": an employer shows only once a work email is confirmed.
  company: { name: string; slug: string } | null;
  // Named in this article, so their replies come first.
  inArticle: boolean;
  joinedAt: Date;
};

export function roleTickTitle(role: string, checkedAgainst: string, decidedAt: Date | null) {
  return `Role checked by an editor: ${role}, against ${checkedAgainst}${decidedAt ? ` on ${formatShortDate(decidedAt)}` : ""}`;
}

export function articleTickTitle(role: string, articleDate: Date | null) {
  return `Role checked by an editor: ${role}, against the article${articleDate ? ` on ${formatShortDate(articleDate)}` : ""}`;
}

export async function getPeople(userIds: string[], ctx?: { storyId: number; articleDate: Date | null }): Promise<Map<string, PersonView>> {
  const ids = [...new Set(userIds)];
  const out = new Map<string, PersonView>();
  if (ids.length === 0) return out;
  const users = await db
    .select({ id: user.id, name: user.name, headline: user.headline, companyId: user.companyId, verified: user.workEmailVerifiedAt, createdAt: user.createdAt })
    .from(user)
    .where(inArray(user.id, ids));
  const persons = await db
    .select({ id: subject.id, slug: subject.slug, userId: subject.userId })
    .from(subject)
    .where(and(inArray(subject.userId, ids), eq(subject.kind, "person")));
  const companyIds = [...new Set(users.flatMap((u) => (u.companyId && u.verified ? [u.companyId] : [])))];
  const companies = companyIds.length
    ? await db
        .select({ id: company.id, name: subject.name, slug: subject.slug })
        .from(company)
        .innerJoin(subject, eq(subject.id, company.subjectId))
        .where(inArray(company.id, companyIds))
    : [];
  const checks = await db
    .select({ userId: roleCheck.userId, role: roleCheck.role, against: roleCheck.checkedAgainst, decidedAt: roleCheck.decidedAt })
    .from(roleCheck)
    .where(and(inArray(roleCheck.userId, ids), eq(roleCheck.status, "confirmed")))
    .orderBy(desc(roleCheck.decidedAt));
  const articleRoles =
    ctx && persons.length
      ? await db
          .select({ subjectId: storySubject.subjectId, role: storySubject.role })
          .from(storySubject)
          .where(and(eq(storySubject.storyId, ctx.storyId), inArray(storySubject.subjectId, persons.map((p) => p.id))))
      : [];

  for (const u of users) {
    const person = persons.find((p) => p.userId === u.id) ?? null;
    const check = checks.find((c) => c.userId === u.id) ?? null;
    const inArticle = person ? articleRoles.find((r) => r.subjectId === person.id) : undefined;
    const co = u.companyId && u.verified ? companies.find((c) => c.id === u.companyId) : undefined;
    let tick: Tick | null = null;
    if (check) tick = { label: check.role, title: roleTickTitle(check.role, check.against, check.decidedAt) };
    else if (inArticle?.role) tick = { label: inArticle.role, title: articleTickTitle(inArticle.role, ctx?.articleDate ?? null) };
    out.set(u.id, {
      userId: u.id,
      name: u.name,
      profileSlug: person?.slug ?? null,
      tick,
      headline: check ? null : (u.headline ?? null),
      company: co ? { name: co.name, slug: co.slug } : null,
      inArticle: Boolean(inArticle),
      joinedAt: u.createdAt,
    });
  }
  return out;
}

// "Independent", or the employer once a work email is confirmed.
export function affiliation(p: PersonView | undefined) {
  return p?.company?.name ?? "Independent";
}

// ---------------------------------------------------------------------------
// New members
// ---------------------------------------------------------------------------

export async function publishedReplyCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reply)
    .where(and(eq(reply.userId, userId), eq(reply.status, "published")));
  return row?.n ?? 0;
}

// Until a member has three published replies, each new one waits for an editor. Editors are never held.
export async function repliesStartHeld(userId: string, role: "member" | "editor"): Promise<boolean> {
  if (role === "editor") return false;
  return (await publishedReplyCount(userId)) < HELD_FIRST;
}

// ---------------------------------------------------------------------------
// The thread
// ---------------------------------------------------------------------------

export type ThreadReply = {
  id: number;
  parentId: number | null;
  body: string;
  status: ReplyStatus;
  reviewNote: string | null;
  createdAt: Date;
  author: PersonView;
  mine: boolean;
  counts: Record<ReplyTag, number>;
  myTags: ReplyTag[];
  // Tags weighted: a tag from someone at another company counts twice.
  score: number;
  pinned: boolean;
  onRecord: boolean;
  children: ThreadReply[];
};

export type ThreadSort = "helpful" | "newest";

export type Thread = {
  // Published replies, nested ones included.
  total: number;
  // People named in the article who replied.
  fromPeopleCount: number;
  topInsight: ThreadReply | null;
  fromPeople: ThreadReply[];
  more: ThreadReply[];
};

const emptyCounts = (): Record<ReplyTag, number> => ({ helped: 0, backed: 0, new: 0, changed: 0 });

export async function getThread(opts: { storyId: number; articleDate: Date | null; viewerId: string | null; sort: ThreadSort }): Promise<Thread> {
  const { storyId, viewerId } = opts;
  // Everyone sees published replies; a member also sees their own held or sent-back ones.
  const visible = viewerId
    ? or(eq(reply.status, "published"), and(eq(reply.userId, viewerId), inArray(reply.status, ["held", "sent_back"])))
    : eq(reply.status, "published");
  const rows = await db.select().from(reply).where(and(eq(reply.storyId, storyId), visible)).orderBy(asc(reply.createdAt));

  // A published reply under a removed one keeps its place, under a short placeholder.
  const have = new Set(rows.map((r) => r.id));
  const missing = [...new Set(rows.flatMap((r) => (r.parentId && !have.has(r.parentId) ? [r.parentId] : [])))];
  const parents = missing.length ? await db.select().from(reply).where(inArray(reply.id, missing)) : [];
  const all = [...rows, ...parents.map((p) => ({ ...p, status: "removed" as const, body: "" }))];

  const ids = all.map((r) => r.id);
  const tags = ids.length
    ? await db
        .select({ replyId: replyTag.replyId, tag: replyTag.tag, userId: replyTag.userId, companyId: user.companyId, verified: user.workEmailVerifiedAt })
        .from(replyTag)
        .innerJoin(user, eq(user.id, replyTag.userId))
        .where(inArray(replyTag.replyId, ids))
    : [];
  const authorCompany = new Map<string, number | null>();
  const authors = await db
    .select({ id: user.id, companyId: user.companyId, verified: user.workEmailVerifiedAt })
    .from(user)
    .where(inArray(user.id, [...new Set(all.map((r) => r.userId))].concat(viewerId ? [viewerId] : [])));
  for (const a of authors) authorCompany.set(a.id, a.verified ? a.companyId : null);
  const people = await getPeople(
    all.map((r) => r.userId),
    { storyId, articleDate: opts.articleDate },
  );

  const byId = new Map<number, ThreadReply>();
  for (const r of all) {
    const mineTags = tags.filter((t) => t.replyId === r.id);
    const counts = emptyCounts();
    let score = 0;
    const ac = authorCompany.get(r.userId) ?? null;
    for (const t of mineTags) {
      counts[t.tag] += 1;
      const tc = t.verified ? t.companyId : null;
      // "Tags from people at other companies count most."
      score += ac !== null && tc === ac ? 1 : 2;
    }
    const author = people.get(r.userId);
    if (!author) continue;
    byId.set(r.id, {
      id: r.id,
      parentId: r.parentId,
      body: r.body,
      status: r.status,
      reviewNote: r.userId === viewerId ? r.reviewNote : null,
      createdAt: r.createdAt,
      author,
      mine: r.userId === viewerId,
      counts,
      myTags: viewerId ? mineTags.filter((t) => t.userId === viewerId).map((t) => t.tag) : [],
      score,
      pinned: r.pinnedAt !== null && r.status === "published",
      onRecord: r.onRecordAt !== null && r.status === "published",
      children: [],
    });
  }

  const top: ThreadReply[] = [];
  for (const r of byId.values()) {
    if (r.parentId && byId.has(r.parentId)) byId.get(r.parentId)!.children.push(r);
    else if (!r.parentId) top.push(r);
  }
  // A removed reply is shown only to hold the replies under it.
  const shown = top.filter((r) => r.status !== "removed" || r.children.length > 0);

  const order = (a: ThreadReply, b: ThreadReply) =>
    opts.sort === "newest" ? b.createdAt.getTime() - a.createdAt.getTime() : b.score - a.score || b.createdAt.getTime() - a.createdAt.getTime();
  // A member's own reply that waits for an editor sits at the top, so they can see it was saved.
  const waitingFirst = (a: ThreadReply, b: ThreadReply) => Number(b.status === "held") - Number(a.status === "held") || order(a, b);

  const topInsight = shown.find((r) => r.pinned) ?? null;
  const rest = shown.filter((r) => r !== topInsight);
  const fromPeople = rest.filter((r) => r.author.inArticle && r.status !== "removed").sort(waitingFirst);
  const more = rest.filter((r) => !fromPeople.includes(r)).sort(waitingFirst);

  const published = [...byId.values()].filter((r) => r.status === "published");
  return {
    total: published.length,
    fromPeopleCount: new Set(published.filter((r) => r.author.inArticle).map((r) => r.author.userId)).size,
    topInsight,
    fromPeople,
    more,
  };
}

// ---------------------------------------------------------------------------
// People named in the article (rail), with the tick for checked roles
// ---------------------------------------------------------------------------

export type ArticlePerson = { subjectId: number; slug: string; name: string; sub: string | null; tick: Tick | null; hasProfile: boolean };

export async function getArticlePeople(storyId: number, articleDate: Date | null): Promise<ArticlePerson[]> {
  const rows = await db
    .select({ subjectId: subject.id, slug: subject.slug, name: subject.name, description: subject.description, userId: subject.userId, role: storySubject.role })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(and(eq(storySubject.storyId, storyId), eq(subject.kind, "person")))
    .orderBy(asc(subject.name));
  const userIds = rows.flatMap((r) => (r.userId ? [r.userId] : []));
  const checks = userIds.length
    ? await db
        .select({ userId: roleCheck.userId, role: roleCheck.role, against: roleCheck.checkedAgainst, decidedAt: roleCheck.decidedAt })
        .from(roleCheck)
        .where(and(inArray(roleCheck.userId, userIds), eq(roleCheck.status, "confirmed")))
        .orderBy(desc(roleCheck.decidedAt))
    : [];
  return rows.map((r) => {
    const check = r.userId ? checks.find((c) => c.userId === r.userId) : undefined;
    const tick: Tick | null = check
      ? { label: check.role, title: roleTickTitle(check.role, check.against, check.decidedAt) }
      : r.role
        ? { label: r.role, title: articleTickTitle(r.role, articleDate) }
        : null;
    return { subjectId: r.subjectId, slug: r.slug, name: r.name, sub: tick?.label ?? r.description ?? null, tick, hasProfile: true };
  });
}

// ---------------------------------------------------------------------------
// Corrections: accepted ones for everyone, plus the viewer's own proposals
// ---------------------------------------------------------------------------

export type CorrectionView = {
  id: number;
  status: "proposed" | "accepted" | "declined";
  text: string;
  at: Date;
  proposer: { name: string; profileSlug: string | null } | null;
  // Proposed by a member: "Ravi earned Standing for it. See the receipt".
  receipt: boolean;
  decisionNote: string | null;
};

export async function getCorrections(storyId: number, viewerId: string | null): Promise<CorrectionView[]> {
  const rows = await db
    .select()
    .from(correction)
    .where(
      and(
        eq(correction.storyId, storyId),
        viewerId ? or(eq(correction.status, "accepted"), eq(correction.proposedByUserId, viewerId)) : eq(correction.status, "accepted"),
      ),
    )
    .orderBy(asc(correction.createdAt));
  if (rows.length === 0) return [];
  const proposerIds = rows.flatMap((r) => (r.proposedByUserId ? [r.proposedByUserId] : []));
  const people = await getPeople(proposerIds);
  const receipts = await db
    .select({ correctionId: standingReceipt.correctionId })
    .from(standingReceipt)
    .where(inArray(standingReceipt.correctionId, rows.map((r) => r.id)));
  return rows.map((r) => {
    const p = r.proposedByUserId ? people.get(r.proposedByUserId) : undefined;
    return {
      id: r.id,
      status: r.status,
      text: r.text,
      at: r.decidedAt && r.status === "accepted" ? r.decidedAt : r.createdAt,
      proposer: p ? { name: p.name, profileSlug: p.profileSlug } : r.proposedBy ? { name: r.proposedBy, profileSlug: null } : null,
      receipt: receipts.some((x) => x.correctionId === r.id),
      decisionNote: r.status === "declined" ? r.decisionNote : null,
    };
  });
}

// "Lead article": the lead of a published edition.
export async function isEditionLead(storyId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: editionItem.storyId })
    .from(editionItem)
    .innerJoin(edition, eq(edition.id, editionItem.editionId))
    .where(and(eq(editionItem.storyId, storyId), eq(editionItem.slot, "lead"), eq(edition.status, "published")))
    .limit(1);
  return Boolean(row);
}

// The topic a Standing receipt for this article counts in: its first topic, else its kicker.
export async function articleTopic(storyId: number): Promise<{ id: number; name: string } | null> {
  const rows = await db
    .select({ id: subject.id, name: subject.name, kind: subject.kind, primary: storySubject.primary })
    .from(storySubject)
    .innerJoin(subject, eq(subject.id, storySubject.subjectId))
    .where(eq(storySubject.storyId, storyId))
    .orderBy(desc(storySubject.primary), asc(subject.id));
  const t = rows.find((r) => r.kind === "topic") ?? rows[0];
  return t ? { id: t.id, name: t.name } : null;
}

// ---------------------------------------------------------------------------
// Notifications when a reply goes live: the parent reply's author, and the article's other repliers.
// One row per member per reply; the key makes a second call harmless.
// ---------------------------------------------------------------------------

export function excerpt(text: string, max = 160) {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

// answeredUserId: the author of a nested reply that was answered; replies nest one level, so the stored parent is
// the top of the branch. parentOnly: tell only the person answered, not everyone else in the thread (the Full demo
// test account's fill uses it, so remaking that account does not notify the thread every time).
export async function notifyReplyPublished(replyId: number, answeredUserId?: string, opts: { parentOnly?: boolean } = {}) {
  const [r] = await db.select().from(reply).where(eq(reply.id, replyId)).limit(1);
  if (!r || r.status !== "published" || !r.storyId) return;
  const [s] = await db.select({ id: story.id, slug: story.slug, title: story.title, publishedAt: story.publishedAt }).from(story).where(eq(story.id, r.storyId)).limit(1);
  if (!s) return;

  const parent = answeredUserId
    ? { userId: answeredUserId }
    : r.parentId
      ? (await db.select({ userId: reply.userId }).from(reply).where(eq(reply.id, r.parentId)).limit(1))[0]
      : undefined;
  const others = await db
    .selectDistinct({ userId: reply.userId })
    .from(reply)
    .where(and(eq(reply.storyId, s.id), eq(reply.status, "published")));
  const me = (await getPeople([r.userId], { storyId: s.id, articleDate: s.publishedAt })).get(r.userId);
  if (!me) return;
  const href = `/articles/${s.slug}#reply-${r.id}`;
  const quote = excerpt(r.body);
  const data = { replyId: r.id, storyId: s.id, slug: s.slug, articleTitle: s.title, authorId: r.userId, authorName: me.name, role: me.tick?.label ?? null, affiliation: affiliation(me), quote };
  const key = `reply:${r.id}`;

  const rows = [];
  if (parent && parent.userId !== r.userId) {
    rows.push({ userId: parent.userId, kind: "reply" as const, key, title: `${me.name} replied to you`, body: `"${quote}" · on ${s.title}`, href, data });
  }
  for (const o of opts.parentOnly ? [] : others) {
    if (o.userId === r.userId || o.userId === parent?.userId) continue;
    rows.push({ userId: o.userId, kind: "reply" as const, key, title: `${me.name} replied on ${s.title}`, body: `"${quote}"`, href, data });
  }
  await notify(rows);
}
