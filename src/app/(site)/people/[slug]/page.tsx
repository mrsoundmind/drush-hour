// A person's profile (App-Profile): Standing per topic with a receipt for every point, marks, replies, questions,
// thank-you notes and the articles that name them. Three views: the owner, a visitor, and an unclaimed profile
// built only from mentions in articles (hidden from search engines, no Standing).
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { Award, ExternalLink, Link2, PenLine, Share2 } from "lucide-react";
import { claimProfile, requestRemoval, sayThankYou } from "@/app/(site)/people/[slug]/actions";
import { answersLabel } from "@/components/asks/ask-card";
import { HeaderSearch } from "@/components/asks/header-search";
import { FollowButton } from "@/components/follow-button";
import { Avatar, Pill, PersonName, Tick } from "@/components/profile/person";
import { ClaimButtons, CopyButton, MoreMenu, SayThankYou } from "@/components/profile/profile-actions";
import {
  HowStandingIsEarned,
  LevelsNote,
  MarksList,
  RailCard,
  ReceiptRow,
  TopicRows,
  plural,
} from "@/components/profile/profile-parts";
import { ProfileTabs, ShowMore } from "@/components/profile/profile-tabs";
import { Columns } from "@/components/shell";
import { Card, SampleTag, buttonOutline, buttonSolid } from "@/components/ui";
import { db, schema } from "@/db";
import { asksBy } from "@/lib/asks";
import { formatShortDate } from "@/lib/dates";
import { firstName, initialsOf, isSampleUser, personCard, personCards } from "@/lib/profiles";
import {
  TAG_LABELS,
  dailyPoints,
  ensureLastMonthRecap,
  marksFor,
  monthlyRecaps,
  receiptCount,
  receiptsFor,
  recordTagReceipts,
  standingByTopic,
  standingCard,
  type Receipt,
} from "@/lib/standing";
import { getViewer } from "@/lib/viewer";

const { subject, user, follow, story, storySubject, honour, reply, replyTag, eventSession, event, thankYouNote, ask, askAnswer } = schema;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function findPerson(raw: string) {
  const slug = decodeURIComponent(raw).toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db.select().from(subject).where(and(eq(subject.slug, slug), eq(subject.kind, "person"))).limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: Props) {
  const s = await findPerson((await params).slug);
  if (!s) return { title: "Profile" };
  // An unclaimed profile is built from mentions only: keep it out of search engines.
  if (!s.userId) return { title: s.name, robots: { index: false, follow: false } };
  return { title: s.name, description: `${s.name}'s Standing on Drush Hour, with a receipt for every point.` };
}

// Articles that name this person, newest first ("In the news", "Named in these articles").
async function namedIn(subjectId: number) {
  return db
    .select({ slug: story.slug, title: story.title, publishedAt: story.publishedAt, note: storySubject.note, role: storySubject.role, isSample: story.isSample })
    .from(storySubject)
    .innerJoin(story, eq(story.id, storySubject.storyId))
    .where(and(eq(storySubject.subjectId, subjectId), eq(story.status, "published"), isNull(story.deletedAt), lte(story.publishedAt, new Date())))
    .orderBy(desc(story.publishedAt));
}

async function honoursFor(subjectId: number) {
  return db.select().from(honour).where(eq(honour.subjectId, subjectId)).orderBy(desc(honour.year));
}

async function repliesBy(userId: string) {
  const rows = await db
    .select({
      id: reply.id,
      body: reply.body,
      createdAt: reply.createdAt,
      onRecordAt: reply.onRecordAt,
      storyTitle: story.title,
      storySlug: story.slug,
      sessionId: reply.sessionId,
      sessionTitle: eventSession.title,
      eventSlug: subject.slug,
    })
    .from(reply)
    .leftJoin(story, and(eq(story.id, reply.storyId), isNull(story.deletedAt), eq(story.status, "published")))
    .leftJoin(eventSession, eq(eventSession.id, reply.sessionId))
    .leftJoin(event, eq(event.id, eventSession.eventId))
    .leftJoin(subject, eq(subject.id, event.subjectId))
    .where(and(eq(reply.userId, userId), eq(reply.status, "published")))
    .orderBy(desc(reply.createdAt))
    .limit(100);
  const visible = rows.filter((r) => r.storySlug || (r.sessionTitle && r.eventSlug));
  const ids = visible.map((r) => r.id);
  const tags = ids.length
    ? await db
        .select({ replyId: replyTag.replyId, tag: replyTag.tag, n: sql<number>`count(*)::int` })
        .from(replyTag)
        .where(inArray(replyTag.replyId, ids))
        .groupBy(replyTag.replyId, replyTag.tag)
    : [];
  return visible.map((r) => ({
    ...r,
    href: r.storySlug ? `/articles/${r.storySlug}#reply-${r.id}` : `/live/${r.eventSlug}#session-${r.sessionId}`,
    on: r.storySlug ? r.storyTitle! : r.sessionTitle!,
    tags: tags.filter((t) => t.replyId === r.id && t.n > 0),
  }));
}

async function notesTo(userId: string) {
  const rows = await db
    .select({ id: thankYouNote.id, fromUserId: thankYouNote.fromUserId, body: thankYouNote.body, createdAt: thankYouNote.createdAt, askId: thankYouNote.askId, storyTitle: story.title })
    .from(thankYouNote)
    .leftJoin(story, eq(story.id, thankYouNote.storyId))
    .where(eq(thankYouNote.toUserId, userId))
    .orderBy(desc(thankYouNote.createdAt))
    .limit(100);
  const asks = rows.some((r) => r.askId)
    ? await db
        .select({ id: ask.id, userId: ask.userId, solvedBy: askAnswer.userId })
        .from(ask)
        .leftJoin(askAnswer, eq(askAnswer.id, ask.solutionAnswerId))
        .where(inArray(ask.id, rows.map((r) => r.askId).filter((x): x is number => x !== null)))
    : [];
  const people = await personCards(rows.map((r) => r.fromUserId));
  return rows.map((r) => {
    const from = people.get(r.fromUserId) ?? null;
    const asker = asks.find((a) => a.id === r.askId);
    const context =
      r.askId && asker
        ? `For ${asker.solvedBy === userId ? "the solution" : "an answer"} to ${asker.userId === r.fromUserId ? (from ? `${firstName(from.name)}'s` : "their") : "a"} question in Asks`
        : r.storyTitle
          ? `On ${r.storyTitle}`
          : (from?.byline ?? "");
    return { ...r, from, context };
  });
}

function one(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ slug: raw }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const s = await findPerson(raw);
  if (!s) notFound();
  const here = `/people/${s.slug}`;
  const signedIn = Boolean(viewer);
  const first = firstName(s.name);

  // -------------------------------------------------------------------------
  // Unclaimed: built only from mentions in articles.
  // -------------------------------------------------------------------------
  if (!s.userId) {
    const [news, honours] = await Promise.all([namedIn(s.id), honoursFor(s.id)]);
    const n = news.length;
    const sample = news.some((x) => x.isSample) || n === 0;
    const main = (
      <>
        <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
          <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">{s.name}</h1>
          <p className="text-sm text-muted">Unclaimed profile · named in {plural(n, "article", "articles")}</p>
        </header>
        <div className="space-y-3 px-3 py-3">
          <Card className="px-5 py-5" label={`About ${s.name}`}>
            <div className="flex items-start justify-between gap-3">
              <Avatar initials={initialsOf(s.name)} size="xl" />
              <div className="flex flex-wrap items-center justify-end gap-2">
                {sample ? <SampleTag /> : null}
                <MoreMenu path={here} target={{ kind: "profile", id: s.id }} signedIn={signedIn} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-[22px] font-extrabold tracking-tight">{s.name}</span>
              <Pill tone="plain">Unclaimed</Pill>
            </div>
            <p className="mt-1 text-[15px] text-muted">
              Named in {plural(n, "Drush Hour article", "Drush Hour articles")}
              {s.description ? ` as ${s.description}` : ""}
            </p>
            {honours.map((h) => (
              <p key={h.id} className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm font-bold text-accent-deep">
                <Award aria-hidden className="h-4 w-4" />
                Community Honours {h.year} · {h.reason}
              </p>
            ))}
            <p className="mt-3 text-[15px] text-body">
              This page is built only from public mentions in Drush Hour articles. It is hidden from search engines and shows no Standing, because {first} has not
              joined. {first} can claim it, or ask for it to be removed.
            </p>
            <ClaimButtons claim={claimProfile.bind(null, s.id)} remove={requestRemoval.bind(null, s.id)} signedIn={signedIn} next={here} />
          </Card>

          <Card className="px-5 py-5" label="Named in these articles">
            <h2 className="text-lg font-extrabold">Named in these articles</h2>
            {news.length ? (
              <ul className="mt-2 divide-y divide-line">
                {news.map((x) => (
                  <li key={x.slug} className="py-3">
                    <Link href={`/articles/${x.slug}`} className="text-[16px] font-bold text-ink hover:underline">
                      {x.title}
                    </Link>
                    <p className="text-sm text-muted">
                      {x.publishedAt ? formatShortDate(x.publishedAt) : ""}
                      {x.note ? ` · ${x.note}` : x.role ? ` · ${x.role}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[15px] text-muted">No published article names {first} at the moment.</p>
            )}
          </Card>
        </div>
      </>
    );
    const rail = (
      <>
        <HeaderSearch signedIn={signedIn} />
        <RailCard title="How claiming works" id="h-claiming">
          <ol className="mt-3 space-y-3">
            {[
              ["Sign in", "With email or GitHub."],
              ["Prove it is you", "A check against your public accounts, done once."],
              ["Check the page", "Add a bio and links, and a work email if you want your employer shown."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-extrabold text-accent-deep">
                  {i + 1}
                </span>
                <span>
                  <span className="block text-[15px] font-bold">{t}</span>
                  <span className="block text-sm text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-body">Standing starts at zero. A green tick appears only after an editor checks a role against a public source.</p>
        </RailCard>
      </>
    );
    return <Columns main={main} rail={rail} railLabel="How claiming works" />;
  }

  // -------------------------------------------------------------------------
  // Claimed: the owner or a visitor.
  // -------------------------------------------------------------------------
  const userId = s.userId;
  const own = viewer?.id === userId;
  // Tags turn into receipts when someone looks, so the numbers here are never stale.
  await recordTagReceipts({ userId });
  if (own) await ensureLastMonthRecap(userId);

  const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const year = yearStart.getUTCFullYear();
  const month = one(sp.month);
  const monthStart = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? new Date(`${month}-01T00:00:00Z`) : null;

  const [[u], card, topics, allReceipts, yearCount, marks, replies, asks, notes, news, honours, followed] = await Promise.all([
    db
      .select({ createdAt: user.createdAt, bio: user.bio, githubLogin: user.githubLogin })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    personCard(userId),
    standingByTopic(userId),
    receiptsFor(userId, { limit: 500 }),
    receiptCount(userId, yearStart),
    marksFor(userId),
    repliesBy(userId),
    asksBy(userId),
    notesTo(userId),
    namedIn(s.id),
    honoursFor(s.id),
    viewer && !own
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(follow)
          .where(and(eq(follow.userId, viewer.id), eq(follow.subjectId, s.id)))
          .then(([r]) => (r?.n ?? 0) > 0)
      : Promise.resolve(false),
  ]);
  if (!u || !card) notFound();

  const sample = isSampleUser(userId);
  const monthEnd = monthStart ? new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1)) : null;
  const receipts: Receipt[] = monthStart && monthEnd ? allReceipts.filter((r) => r.createdAt >= monthStart && r.createdAt < monthEnd) : allReceipts;
  const monthLabel = monthStart ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(monthStart) : null;
  const totalReplies = replies.length;

  const sub = topics.length
    ? `Standing in ${plural(topics.length, "topic", "topics")} · ${plural(yearCount, "receipt", "receipts")} in ${year}`
    : "Standing starts at zero";

  const receiptsPanel = (
    <>
      <p className="text-[15px] text-body">
        {monthLabel ? (
          <>
            {plural(receipts.length, "receipt", "receipts")} in {monthLabel}, newest first.{" "}
            <Link href={`${here}#receipts`} className="font-bold text-accent-deep hover:underline">
              Show every receipt
            </Link>
          </>
        ) : (
          `Every point links to what earned it and why it counted. ${plural(yearCount, "receipt", "receipts")} in ${year}, newest first.`
        )}
      </p>
      {receipts.length ? (
        <ShowMore
          initial={6}
          moreLabel={`Show all ${plural(receipts.length, "receipt", "receipts")}`}
          ids={receipts.map((r) => `receipt-${r.id}`)}
          items={receipts.map((r) => (
            <ReceiptRow key={r.id} r={r} own={own} first={first} />
          ))}
          className="mt-1 divide-y divide-line"
        />
      ) : (
        <p className="mt-3 text-[15px] text-muted">
          {own
            ? "No receipts yet. Standing starts at zero and grows when members tag your replies, an editor picks one, a correction you propose is accepted, or your answer solves a question."
            : `No receipts yet. ${first}'s Standing starts at zero.`}
        </p>
      )}
    </>
  );

  const repliesPanel = replies.length ? (
    <ShowMore
      initial={5}
      moreLabel={`Show all ${plural(totalReplies, "reply", "replies")}`}
      items={replies.map((r) => (
        <article key={r.id} className="py-4" aria-label={`Reply on ${r.on}`}>
          <p className="text-[13.5px] text-muted">
            Replied {formatShortDate(r.createdAt)} on{" "}
            <Link href={r.href} className="font-semibold text-body hover:underline">
              {r.on}
            </Link>
          </p>
          {r.onRecordAt ? (
            <p className="mt-1.5">
              <Pill>On the record</Pill>
            </p>
          ) : null}
          <p className="mt-1.5 text-[15px] whitespace-pre-line text-ink">{r.body.length > 420 ? `${r.body.slice(0, 400).trimEnd()}…` : r.body}</p>
          {r.tags.length ? (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {r.tags.map((t) => (
                <span key={t.tag} className="inline-flex items-center gap-1.5 rounded-full bg-gap px-2.5 py-0.5 text-[12.5px] font-semibold text-body">
                  {TAG_LABELS[t.tag]}
                  <span className="font-extrabold text-ink">{t.n}</span>
                </span>
              ))}
            </p>
          ) : null}
        </article>
      ))}
    />
  ) : (
    <p className="text-[15px] text-muted">{own ? "You have not replied to an article yet." : `${first} has not replied to an article yet.`}</p>
  );

  const asksPanel = asks.length ? (
    <ShowMore
      initial={5}
      moreLabel={`Show all ${plural(asks.length, "question", "questions")}`}
      items={asks.map((a) => (
        <div key={a.id} className="py-3">
          <Link href={`/asks/${a.id}`} className="text-[16px] font-bold text-ink hover:underline">
            {a.title}
          </Link>
          <p className="text-[13.5px] text-muted">
            Asked {formatShortDate(a.createdAt)} · {a.topic.name} · {answersLabel(a.answers)} · {a.solved ? "Solved" : "Open"}
          </p>
        </div>
      ))}
    />
  ) : (
    <p className="text-[15px] text-muted">{own ? "You have not asked a question yet." : `${first} has not asked a question yet.`}</p>
  );

  const notesPanel = (
    <>
      {viewer && !own ? (
        <div className="mb-3">
          <SayThankYou action={sayThankYou.bind(null, s.id)} firstName={first} />
        </div>
      ) : !viewer ? (
        <p className="mb-3 text-[15px]">
          <Link href={`/sign-in?next=${encodeURIComponent(`${here}#notes`)}`} className="font-bold text-accent hover:underline">
            Sign in to say thank you
          </Link>
        </p>
      ) : null}
      {notes.length ? (
        <ShowMore
          initial={3}
          moreLabel={`Show all ${plural(notes.length, "thank-you note", "thank-you notes")}`}
          ids={notes.map((nt) => `note-${nt.id}`)}
          items={notes.map((nt) => (
            <figure key={nt.id} id={`note-${nt.id}`} className="scroll-mt-28 py-4 target:bg-accent-soft">
              <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-muted">
                <Avatar initials={nt.from?.initials ?? "?"} size="sm" />
                <PersonName name={nt.from?.name ?? "A member"} slug={nt.from?.slug ?? null} />
                {nt.from?.tick ? <Tick title={nt.from.tick.title} className="h-4 w-4" /> : null}
                <span>
                  {nt.context ? `${nt.context} · ` : ""}
                  {formatShortDate(nt.createdAt)}
                </span>
              </figcaption>
              <blockquote className="mt-2 text-[15px] text-ink">{nt.body}</blockquote>
            </figure>
          ))}
        />
      ) : (
        <p className="text-[15px] text-muted">{own ? "No thank-you notes yet. Members can thank you from this page." : `No thank-you notes for ${first} yet.`}</p>
      )}
    </>
  );

  const newsPanel = (
    <>
      <p className="text-[15px] text-body">Drush Hour articles that name {first}. Profiles are built from these.</p>
      {news.length ? (
        <ul className="mt-1 divide-y divide-line">
          {news.map((x) => (
            <li key={x.slug} className="py-3">
              <Link href={`/articles/${x.slug}`} className="text-[16px] font-bold text-ink hover:underline">
                {x.title}
              </Link>
              <p className="text-[13.5px] text-muted">
                {x.publishedAt ? formatShortDate(x.publishedAt) : ""}
                {x.note ? ` · ${x.note}` : x.role ? ` · ${x.role}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[15px] text-muted">No article names {first} yet.</p>
      )}
    </>
  );

  const main = (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
        <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">{s.name}</h1>
        <p className="text-sm text-muted">{sub}</p>
      </header>
      <div className="space-y-3 px-3 py-3">
        <Card className="px-5 py-5" label={`About ${s.name}`}>
          <div className="flex items-start justify-between gap-3">
            <Avatar initials={card.initials} size="xl" />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {sample ? <SampleTag /> : null}
              {own ? (
                <>
                  <Link href="/settings#profile" className={buttonOutline}>
                    <PenLine aria-hidden className="h-4 w-4" />
                    Edit profile
                  </Link>
                  <Link href={`${here}/card`} className={buttonOutline}>
                    <Share2 aria-hidden className="h-4 w-4" />
                    Share my card
                  </Link>
                </>
              ) : (
                <>
                  <MoreMenu path={here} target={{ kind: "profile", id: s.id }} signedIn={signedIn} />
                  {viewer ? (
                    <FollowButton subjectId={s.id} name={s.name} followed={followed} />
                  ) : (
                    <Link href={`/sign-in?next=${encodeURIComponent(here)}`} className="text-sm font-bold text-accent hover:underline">
                      Sign in to follow
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[22px] font-extrabold tracking-tight">{s.name}</span>
            {card.tick ? <Tick title={card.tick.title} className="h-5 w-5" /> : null}
          </div>
          <p className="text-[15px] text-muted">{card.byline}</p>
          {u.bio ? (
            <p className="mt-3 text-[15px] whitespace-pre-line text-body">{u.bio}</p>
          ) : own ? (
            <p className="mt-3 text-[15px] text-muted">
              No bio yet.{" "}
              <Link href="/settings#profile" className="font-bold text-accent-deep hover:underline">
                Add a short bio
              </Link>{" "}
              so people know what you work on.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            {s.claimedAt ? <span>Claimed {formatShortDate(s.claimedAt)}{u.githubLogin ? ", identity checked through GitHub" : ""}</span> : null}
            {u.githubLogin ? (
              <a href={`https://github.com/${encodeURIComponent(u.githubLogin)}`} rel="noopener noreferrer" target="_blank" className="inline-flex items-center gap-1.5 font-semibold text-body hover:underline">
                <Link2 aria-hidden className="h-4 w-4" />
                github.com/{u.githubLogin}
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
          </div>
          {honours.map((h) => (
            <p key={h.id} className="mt-3 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm font-bold text-accent-deep">
              <Award aria-hidden className="h-4 w-4" />
              Community Honours {h.year} · {h.reason}
            </p>
          ))}
          <MarksList marks={marks} />
        </Card>

        <Card className="px-5 py-5" label="Standing by topic">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">Standing by topic</h2>
            <span className="text-sm font-semibold text-muted">No overall score, no ranking</span>
          </div>
          <p className="mt-1 text-[15px] text-body">
            Earned in each topic from other members&apos; tags, editors&apos; picks, accepted corrections and answers marked as the solution. Every point has a receipt below.
          </p>
          {topics.length ? <TopicRows topics={topics} /> : <p className="mt-3 text-[15px] text-muted">Standing starts at zero. Nothing earned in any topic yet.</p>}
          <LevelsNote />
        </Card>

        <Card as="div" className="overflow-hidden">
          <ProfileTabs
            tabs={[
              { id: "receipts", label: "Receipts", panel: receiptsPanel, prefixes: ["receipt-"] },
              { id: "replies", label: "Replies", panel: repliesPanel },
              { id: "asks", label: "Asks", panel: asksPanel },
              { id: "notes", label: "Thank-you notes", panel: notesPanel, prefixes: ["note-"] },
              { id: "news", label: "In the news", panel: newsPanel },
            ]}
          />
        </Card>
      </div>
    </>
  );

  // -------------------------------------------------------------------------
  // Rails
  // -------------------------------------------------------------------------
  let rail;
  if (own) {
    const [days, recaps, credential] = await Promise.all([dailyPoints(userId), monthlyRecaps(userId, 2), standingCard(userId, s.slug, s.name)]);
    const weekTotal = days.reduce((n, d) => n + d.points, 0);
    const topWeek = [...topics].sort((a, b) => b.weekPoints - a.weekPoints)[0];
    const weekReceipts = topics.reduce((n, t) => n + t.weekReceipts, 0);
    const max = Math.max(1, ...days.map((d) => d.points));
    const cardPath = `${here}/card?c=${credential.token}`;
    const site = (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
    const linkedIn = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`${site}${cardPath}`)}`;
    rail = (
      <>
        <HeaderSearch signedIn />
        <RailCard title="Your Standing" id="h-your-standing">
          <p className="mt-2">
            <span className="text-[28px] leading-8 font-extrabold text-accent-deep">+{topWeek?.weekPoints ? topWeek.weekPoints : weekTotal}</span>{" "}
            <span className="text-[15px] text-muted">{topWeek?.weekPoints ? `in ${topWeek.name} this week` : "this week"}</span>
          </p>
          {topWeek?.weekPoints && weekTotal > topWeek.weekPoints ? <p className="text-sm text-muted">+{weekTotal} across all your topics in the last 7 days</p> : null}
          <div role="img" aria-label={`Standing earned per day: ${days.map((d) => `${d.long} ${d.points}`).join(", ")}`} className="mt-3 flex h-24 items-end gap-2">
            {days.map((d) => (
              <span key={d.date} aria-hidden className="flex flex-1 flex-col items-center gap-1">
                <span className="flex h-16 w-full items-end">
                  <span className={`w-full rounded-t-md ${d.points ? "bg-accent" : "bg-line"}`} style={{ height: `${d.points ? Math.max(8, (d.points / max) * 100) : 4}%` }} />
                </span>
                <span className="text-xs text-muted">{d.label}</span>
              </span>
            ))}
          </div>
          <Link href={`${here}#receipts`} className="mt-3 inline-block text-[15px] font-bold text-accent-deep hover:underline">
            {weekReceipts ? `See this week's ${plural(weekReceipts, "receipt", "receipts")}` : "See your receipts"}
          </Link>
        </RailCard>

        <RailCard title="Your Standing card" id="h-your-card">
          <div aria-label="Preview of your Standing card" role="group" className="mt-3 rounded-xl border border-line px-4 py-3">
            <span aria-hidden className="block h-1 w-10 rounded-full bg-accent" />
            <span className="mt-2 block text-[16px] font-extrabold">{s.name}</span>
            {credential.payload.t.length ? (
              credential.payload.t.slice(0, 2).map(([t, , l]) => (
                <span key={t} className="block text-sm text-body">
                  {t} · {l}
                </span>
              ))
            ) : (
              <span className="block text-sm text-muted">Standing starts at zero</span>
            )}
            <span className="mt-2 block text-xs text-muted">drushhour.com · every point has a receipt</span>
          </div>
          <p className="mt-3 text-sm text-body">The card carries a signed credential that links back to your receipts, so anyone can check it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={linkedIn} target="_blank" rel="noopener noreferrer" className={buttonSolid}>
              Share on LinkedIn
              <ExternalLink aria-hidden className="h-4 w-4" />
              <span className="sr-only">(opens LinkedIn in a new tab)</span>
            </a>
            <CopyButton path={cardPath} label="Copy credential link" done="Credential link copied" />
          </div>
        </RailCard>

        <RailCard title="Your recaps" id="h-recaps">
          {recaps.length ? (
            <ul className="mt-2 divide-y divide-line">
              {recaps.map((rc) => {
                const top = rc.topics[0];
                const word = rc.label.split(" ")[0];
                return (
                  <li key={rc.month} id={`month-${rc.month}`} className="scroll-mt-6 py-3 target:bg-accent-soft">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[16px] font-bold">{rc.label}</span>
                      <span className="text-[16px] font-extrabold text-accent-deep">+{rc.points}</span>
                    </div>
                    <p className="text-sm text-muted">
                      {plural(rc.receipts, "receipt", "receipts")}
                      {top ? ` · top topic ${top.name}` : ""}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {rc.topics.map((t) => (
                        <li key={t.name} className="flex justify-between gap-3 text-sm">
                          <span className="text-body">
                            {t.name} · {plural(t.receipts, "receipt", "receipts")}
                          </span>
                          <span className="font-bold">+{t.points}</span>
                        </li>
                      ))}
                    </ul>
                    {rc.biggest ? (
                      <p className="mt-2 text-sm text-body">
                        Biggest single receipt: +{rc.biggest.points} in {rc.biggest.topic} on {formatShortDate(rc.biggest.createdAt).replace(/ \d{4}$/, "")}.
                      </p>
                    ) : null}
                    <Link href={`${here}?month=${rc.month}#receipts`} className="mt-2 inline-block text-sm font-bold text-accent-deep hover:underline">
                      See {word}&apos;s receipts
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-[15px] text-muted">Your first recap arrives on the first of next month.</p>
          )}
          <p className="mt-2 text-sm text-body">
            A recap arrives on the first of each month and stays here. Your year in Standing arrives in the last week of December, and Community Honours appear here too
            if you receive one.
          </p>
        </RailCard>

        <RailCard title="Account and data" id="h-account">
          <p className="mt-2 text-[15px] text-body">Your account, email choices and sign out are in Settings.</p>
          <div className="mt-3">
            <Link href="/settings" className={buttonOutline}>
              Open Settings
            </Link>
          </div>
        </RailCard>
      </>
    );
  } else {
    rail = (
      <>
        <HeaderSearch signedIn={signedIn} />
        <RailCard title={`Check ${first}'s Standing`} id="h-check">
          <p className="mt-2 text-[15px] text-body">
            {first}&apos;s Standing comes with a credential signed by Drush Hour. Verify it, or open any receipt to see what earned the points.
          </p>
          <div className="mt-3">
            <Link href={`${here}/card`} className={buttonOutline}>
              Verify the credential
            </Link>
          </div>
        </RailCard>
        <HowStandingIsEarned />
      </>
    );
  }

  return <Columns main={main} rail={rail} railLabel={own ? "Profile tools" : `About ${first}'s Standing`} />;
}
