// An article and the conversation under it (App-Thread). Signed out, the article stays readable and the thread
// shows its first replies; replying, tagging and following open the join prompt (App-Welcome).
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronDown, CircleCheck, Info, Lightbulb } from "lucide-react";
import { FollowButton } from "@/components/follow-button";
import { Columns } from "@/components/shell";
import { StoryBody } from "@/components/story-body";
import { StorySources } from "@/components/story-sources";
import { getStorySources } from "@/lib/story-sources";
import { Avatar, PersonLine, PersonName, TickMark } from "@/components/thread/bits";
import { Composer } from "@/components/thread/composer";
import { RecentPost, ShareButton, ShowMore, SortSelect } from "@/components/thread/controls";
import { ArticleJsonLd, ForecastBox, TributeLine } from "@/components/thread/article-extras";
import { CorrectionForm } from "@/components/thread/correction-form";
import { JoinButton, JoinProvider } from "@/components/thread/join";
import { SignInLink } from "@/components/report/sign-in-link";
import { OnRecordBadge, ReplyCard, countShown, type ThreadViewer } from "@/components/thread/reply-card";
import { ReplyMenu } from "@/components/thread/reply-menu";
import { TagGroup } from "@/components/thread/tag-group";
import { Card, Kicker, SampleTag, buttonOutline, buttonSolid } from "@/components/ui";
import { githubEnabled } from "@/lib/auth";
import { formatShortDate, formatTime } from "@/lib/dates";
import { followedSubjectIds, getStory } from "@/lib/queries";
import { affiliation, getArticlePeople, getCorrections, getPeople, getThread, isEditionLead, repliesStartHeld, type ThreadReply } from "@/lib/thread";
import { getViewer } from "@/lib/viewer";

// Shown in the "More replies" list before "Show N more replies".
const MORE_SHOWN = 5;
// Signed out: the Top insight and the first replies from people in the article, then the gate.
const SIGNED_OUT_SHOWN = 3;

export async function generateMetadata({ params }: PageProps<"/articles/[slug]">) {
  const [{ slug }, viewer] = await Promise.all([params, getViewer()]);
  // The same rule as the page: an editor can preview an article before it is published, so its tab shows its title.
  const s = await getStory(slug, { includeUnpublished: viewer?.role === "editor" });
  // Absolute through the root layout's metadataBase.
  return s ? { title: s.title, description: s.summary, alternates: { canonical: `/articles/${s.slug}` } } : { title: "Article not found" };
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

// A name with something (a tick) kept on the same line as its last word.
function lastWordWith(name: string, after: ReactNode) {
  if (!after) return name;
  const cut = name.lastIndexOf(" ");
  return (
    <>
      {cut > 0 ? name.slice(0, cut + 1) : null}
      <span className="whitespace-nowrap">
        {cut > 0 ? name.slice(cut + 1) : name}
        {after}
      </span>
    </>
  );
}

// Take whole replies, with the ones under them, until about `limit` replies are shown.
function firstReplies(list: ThreadReply[], limit: number): ThreadReply[] {
  const out: ThreadReply[] = [];
  let n = 0;
  for (const r of list) {
    if (n >= limit) break;
    out.push(r);
    n += countShown([r]);
  }
  return out;
}

export default async function ArticlePage({ params, searchParams }: PageProps<"/articles/[slug]">) {
  const [{ slug }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const s = await getStory(slug, { includeUnpublished: viewer?.role === "editor" });
  if (!s) notFound();
  const now = new Date();
  const sort = sp.sort === "newest" ? "newest" : "helpful";
  const live = s.status === "published" && s.publishedAt !== null && s.publishedAt <= now;
  const kicker = s.subjects.find((x) => x.primary) ?? s.subjects[0];

  const [thread, people, corrections, lead, followed, me, isNew, sourcesView] = await Promise.all([
    getThread({ storyId: s.id, articleDate: s.publishedAt, viewerId: viewer?.id ?? null, sort }),
    getArticlePeople(s.id, s.publishedAt),
    getCorrections(s.id, viewer?.id ?? null),
    isEditionLead(s.id),
    viewer ? followedSubjectIds(viewer.id).then((ids) => new Set(ids)) : Promise.resolve(new Set<number>()),
    viewer ? getPeople([viewer.id]).then((m) => m.get(viewer.id)) : Promise.resolve(undefined),
    viewer ? repliesStartHeld(viewer.id, viewer.role) : Promise.resolve(false),
    getStorySources(s),
  ]);

  const tv: ThreadViewer = {
    signedIn: Boolean(viewer),
    editor: viewer?.role === "editor",
    isNew,
    postingAs: viewer ? `${viewer.name} · ${affiliation(me)}` : "",
  };
  const path = `/articles/${s.slug}`;
  const latestCorrection = corrections.filter((c) => c.status === "accepted").at(-1);
  const insight = thread.topInsight;
  const fromPeopleNote = insight?.author.inArticle
    ? ` The ${["first", "second", "third", "fourth", "fifth", "sixth"][new Set(thread.fromPeople.map((r) => r.author.userId)).size] ?? "next"}, from ${insight.author.name}, is the Top insight above.`
    : "";

  // Signed out: a few replies, then the gate.
  const outPeople = viewer ? thread.fromPeople : firstReplies(thread.fromPeople.length ? thread.fromPeople : thread.more, SIGNED_OUT_SHOWN);
  const shownOut = (insight ? countShown([insight]) : 0) + countShown(outPeople);
  const hiddenOut = Math.max(0, thread.total - shownOut);
  const moreShown = thread.more.slice(0, MORE_SHOWN);
  const moreHidden = thread.more.slice(MORE_SHOWN);

  const header = (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
      <Link href="/" aria-label="Back to Today's edition" className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-wash">
        <ArrowLeft aria-hidden className="h-5 w-5" />
      </Link>
      <div className="min-w-0">
        {/* The article's headline is the page's h1; this is the column's label, as on the boards. */}
        <p className="text-[22px] leading-7 font-extrabold tracking-tight">Article</p>
        <p className="truncate text-sm text-muted">
          {[kicker?.name, plural(thread.total, "reply", "replies"), thread.fromPeopleCount ? `${thread.fromPeopleCount} from people in this article` : null].filter(Boolean).join(" · ")}
        </p>
      </div>
    </header>
  );

  const article = (
    <article aria-label="Article" className="rounded-2xl border border-line bg-white px-6 py-6">
      {!live ? (
        <p className="mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
          Not public yet. Status: {s.status}
          {s.publishedAt ? `, runs ${formatShortDate(s.publishedAt)}` : ""}. Only editors can see this.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        {kicker ? <Kicker>{kicker.name}</Kicker> : null}
        <span className="font-semibold text-ink">{lead ? "Lead article" : s.kind}</span>
        <span aria-hidden>·</span>
        <span>{s.readMinutes} min read</span>
        {s.publishedAt ? (
          <>
            <span aria-hidden>·</span>
            <time dateTime={s.publishedAt.toISOString()}>{formatShortDate(s.publishedAt)}</time>
          </>
        ) : null}
        {s.byClaude ? (
          <span className="rounded-full border border-line-strong px-2 py-0.5 text-xs font-semibold text-body">
            {s.checkedAt ? "AI-drafted, checked by an editor" : "AI-drafted"}
          </span>
        ) : null}
        {s.isSample ? <SampleTag /> : null}
        {live ? (
          <a href="#discussion" className="ml-auto inline-flex items-center gap-1 font-bold text-accent hover:underline">
            Jump to the discussion ({thread.total})
            <ChevronDown aria-hidden className="h-4 w-4" />
          </a>
        ) : null}
      </div>
      <h1 className="mt-3 text-[32px] leading-[38px] font-extrabold tracking-tight">{s.title}</h1>
      <p className="mt-3 text-lg leading-7 text-body">{s.summary}</p>
      {s.kind === "Tribute" ? <TributeLine consentNote={s.consentNote} editor={tv.editor} /> : null}
      <div className="mt-4 flex items-center gap-3 border-b border-line pb-4">
        <Avatar name="Drush Hour" tone="accent" />
        <div className="min-w-0 flex-1 text-sm">
          <span className="block font-bold text-ink">By {s.author}</span>
          <span className="block text-muted">
            Drush Hour newsroom
            {s.publishedAt ? (
              <>
                {" · "}
                <time dateTime={s.publishedAt.toISOString()}>{formatShortDate(s.publishedAt)}</time>
              </>
            ) : null}
          </span>
        </div>
        {live ? <ShareButton title={s.title} path={path} /> : null}
      </div>
      {s.imageUrl ? (
        <figure className="mt-5">
          <Image src={s.imageUrl} alt={s.imageAlt ?? ""} width={1200} height={628} unoptimized className="h-auto w-full rounded-xl border border-line" />
        </figure>
      ) : null}
      {s.kind === "Forecast" ? (
        <ForecastBox confidence={s.forecastConfidence} due={s.forecastDue} outcome={s.forecastOutcome} note={s.forecastOutcomeNote} checkedAt={s.forecastCheckedAt} />
      ) : null}
      <div className="mt-5">
        <StoryBody body={s.body} />
      </div>
      <StorySources
        checkedOn={sourcesView.checkedAt ? formatShortDate(sourcesView.checkedAt) : null}
        sources={sourcesView.sources.map((x) => ({ ...x, date: x.date ? formatShortDate(x.date) : null }))}
      />
      {latestCorrection ? (
        <p role="note" className="mt-4 flex gap-2 rounded-lg border border-line bg-wash px-3 py-2.5 text-[15px] text-body">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          <span>
            <strong className="text-ink">
              Corrected {formatShortDate(latestCorrection.at)}, {formatTime(latestCorrection.at)}.
            </strong>{" "}
            {latestCorrection.text}{" "}
            <a href="#corrections" className="font-semibold text-accent hover:underline">
              See the corrections log
            </a>
          </span>
        </p>
      ) : null}

      {insight ? (
        <section id={`reply-${insight.id}`} aria-label="Top insight" className="mt-6 scroll-mt-24 rounded-xl border border-accent-line bg-accent-soft/40 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Lightbulb aria-hidden className="h-4 w-4 text-accent" />
            <span className="font-extrabold text-ink">Top insight</span>
            <span className="text-muted">Pinned by the editor</span>
            {insight.onRecord ? <OnRecordBadge /> : null}
            <span className="ml-auto">
              <ReplyMenu
                replyId={insight.id}
                slug={s.slug}
                what="insight"
                canReport={!insight.mine}
                signedIn={Boolean(viewer)}
                editor={tv.editor ? { pinned: true, onRecord: insight.onRecord, canPin: true } : null}
              />
            </span>
          </div>
          <div className="mt-3 flex gap-3">
            <Avatar name={insight.author.name} />
            <div className="min-w-0">
              <PersonName p={insight.author} />
              <PersonLine
                p={insight.author}
                extra={
                  <>
                    {" · "}
                    <time dateTime={insight.createdAt.toISOString()}>{formatShortDate(insight.createdAt)}</time>
                  </>
                }
              />
            </div>
          </div>
          <p className="mt-3 text-[15.5px] leading-6 whitespace-pre-line text-ink">{insight.body}</p>
          <div className="mt-3">
            <TagGroup
              replyId={insight.id}
              counts={insight.counts}
              mine={insight.myTags}
              label="Tag this insight"
              mode={!viewer ? "signedOut" : insight.mine ? "own" : "member"}
            />
            {!viewer && live ? (
              <p className="mt-2 text-sm">
                <SignInLink next={`${path}#reply-${insight.id}`}>Sign in to tag or reply</SignInLink>
              </p>
            ) : null}
          </div>
          {insight.children.length ? (
            <div className="mt-4 space-y-4 border-l-2 border-accent-line pl-4">
              {insight.children.map((c) => (
                <ReplyCard key={c.id} r={c} slug={s.slug} storyId={s.id} viewer={tv} now={now} live={live} nested />
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </article>
  );

  const replyList = (list: ThreadReply[]) => (
    <div className="divide-y divide-line">
      {list.map((r) => (
        <ReplyCard key={r.id} r={r} slug={s.slug} storyId={s.id} viewer={tv} now={now} live={live} />
      ))}
    </div>
  );

  const discussion = !live ? null : viewer ? (
    <>
      <section id="discussion" aria-label="Reply to this article" className="flex scroll-mt-24 gap-3 rounded-2xl border border-line bg-white px-5 py-4">
        <Avatar name={viewer.name} />
        <Composer storyId={s.id} isNew={isNew} postingAs={tv.postingAs} />
      </section>
      {thread.fromPeople.length ? (
        <section aria-labelledby="h-people" className="rounded-2xl border border-line bg-white px-5 py-4">
          <h2 id="h-people" className="text-lg font-extrabold">
            From people in this article
          </h2>
          <p className="text-sm text-muted">Shown first. A green tick means an editor checked the person&apos;s role.{fromPeopleNote}</p>
          {replyList(thread.fromPeople)}
        </section>
      ) : null}
      {thread.more.length ? (
        <section aria-labelledby="h-more" className="rounded-2xl border border-line bg-white px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="h-more" className="text-lg font-extrabold">
                {thread.fromPeople.length ? "More replies" : "Replies"}
              </h2>
              <p className="text-sm text-muted">Tags from people at other companies count most.</p>
            </div>
            <SortSelect value={sort} />
          </div>
          {replyList(moreShown)}
          {moreHidden.length ? <ShowMore count={countShown(moreHidden)}>{replyList(moreHidden)}</ShowMore> : null}
        </section>
      ) : null}
      {thread.total === 0 && !thread.fromPeople.length && !thread.more.length ? (
        <p className="px-2 text-[15px] text-muted">No replies yet. Add what you know: people in the article often answer here.</p>
      ) : null}
    </>
  ) : (
    <>
      <section id="discussion" aria-label="Join the discussion" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-4">
        <p className="text-[15px] text-body">
          <strong className="text-ink">People in this article are answering here.</strong>{" "}
          <SignInLink next={`${path}#discussion`}>Sign in to reply</SignInLink>, or to tag what helped you. Free, and no password.
        </p>
      </section>
      {outPeople.length ? (
        <section aria-labelledby="h-people" className="rounded-2xl border border-line bg-white px-5 py-4">
          <h2 id="h-people" className="text-lg font-extrabold">
            {thread.fromPeople.length ? "From people in this article" : "Replies"}
          </h2>
          {thread.fromPeople.length ? <p className="text-sm text-muted">Shown first. A green tick means an editor checked the person&apos;s role.{fromPeopleNote}</p> : null}
          {replyList(outPeople)}
        </section>
      ) : null}
      {hiddenOut > 0 ? (
        <section aria-labelledby="h-gate" className="rounded-2xl border border-line bg-white px-5 py-5 text-center">
          <h2 id="h-gate" className="text-lg font-extrabold">
            {plural(hiddenOut, "more reply", "more replies")}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[15px] text-body">Members see every reply, with the most useful first. Join free to read them all, tag what helped you and reply.</p>
          <div className="mt-3">
            <JoinButton reason="read" className={buttonSolid}>
              Join to read all {thread.total} replies
            </JoinButton>
          </div>
          <p className="mt-2 text-sm text-muted">
            Already a member?{" "}
            <JoinButton reason="signin" className="font-bold text-accent hover:underline">
              Sign in
            </JoinButton>
          </p>
        </section>
      ) : null}
    </>
  );

  const main = (
    <>
      {live ? (
        <ArticleJsonLd
          s={{ ...s, sources: s.sources, corrections: s.corrections, section: kicker?.name ?? null }}
        />
      ) : null}
      {header}
      <div className="space-y-3 px-3 py-3">
        {article}
        {discussion}
      </div>
      {live ? (
        <RecentPost
          item={{
            id: s.slug,
            title: s.title,
            meta: [kicker?.name, s.publishedAt ? formatShortDate(s.publishedAt) : null].filter(Boolean).join(" · "),
            stats: plural(thread.total, "reply", "replies"),
          }}
        />
      ) : null}
    </>
  );

  const signInHref = `/sign-in?next=${encodeURIComponent(path)}`;
  const rail = (
    <>
      {!viewer ? (
        <Card className="px-5 py-5" label="New to Drush Hour?">
          <h2 className="text-xl font-extrabold">New to Drush Hour?</h2>
          <p className="mt-1 text-[15px] text-body">The Drupal edition at 07:00, and a thread under every article where the people involved answer.</p>
          <ul className="mt-3 space-y-2 text-[15px] text-body">
            {["Earn Standing when your replies help people, with a receipt for every point", "Security alerts for the projects you use", "One edition a day, and it ends"].map((t) => (
              <li key={t} className="flex gap-2">
                <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                {t}
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-2">
            {githubEnabled ? (
              <Link href={signInHref} className={`${buttonOutline} w-full`}>
                Continue with GitHub
              </Link>
            ) : null}
            <Link href={signInHref} className={`${buttonSolid} w-full`}>
              Email me a sign-in link
            </Link>
          </div>
          <p className="mt-3 text-sm text-muted">Free, no password, and we never post anywhere for you.</p>
        </Card>
      ) : null}

      <section id="corrections" aria-labelledby="h-corr" className="scroll-mt-4 rounded-2xl border border-line bg-white px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="h-corr" className="text-xl font-extrabold">
            Corrections
          </h2>
          {s.isSample ? <SampleTag /> : null}
        </div>
        {corrections.length ? (
          <ul className="mt-3 space-y-3">
            {corrections.map((c) => (
              <li key={c.id} className="text-[15px]">
                <span className="block text-sm font-semibold text-muted">
                  {formatShortDate(c.at)}, {formatTime(c.at)} · {c.status === "accepted" ? "Accepted" : c.status === "declined" ? "Declined" : "Proposed, waiting for an editor"}
                </span>
                <span className="block text-ink">{c.text}</span>
                <span className="block text-sm text-muted">
                  {c.status === "accepted" ? (
                    c.proposer ? (
                      <>
                        Proposed by {c.proposer.name}, accepted by the editor.
                        {c.receipt ? (
                          <>
                            {" "}
                            {c.proposer.name.split(" ")[0]} earned Standing for it.
                            {c.proposer.profileSlug ? (
                              <>
                                {" "}
                                <Link href={`/people/${c.proposer.profileSlug}`} className="font-semibold text-accent hover:underline">
                                  See the receipt
                                </Link>
                              </>
                            ) : null}
                          </>
                        ) : null}
                      </>
                    ) : (
                      "Made by the editor."
                    )
                  ) : c.status === "declined" ? (
                    `Only you can see this. The editor's reason: ${c.decisionNote ?? "none given"}`
                  ) : (
                    "Only you can see this until an editor decides."
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-body">No corrections so far.</p>
        )}
        {live ? <CorrectionForm storyId={s.id} signedIn={Boolean(viewer)} /> : null}
      </section>

      {people.length ? (
        <section aria-labelledby="h-ppl" className="rounded-2xl border border-line bg-white px-5 py-5">
          <h2 id="h-ppl" className="text-xl font-extrabold">
            People in this article
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {people.map((p) => (
              <li key={p.subjectId} className="flex items-center gap-3 py-2.5">
                <Avatar name={p.name} />
                <span className="min-w-0 flex-1">
                  {/* The name may wrap between its words, but never between its last word and the tick: when a name
                      is too long for the line, "Herrera" and its tick move down together, so the tick never sits
                      alone on its own line (bug found 5 Dec 2026, fixed 8 Dec). Chrome breaks at the end of a link
                      whatever its parent says, so the last word and the tick share one no-wrap span inside it. */}
                  <span className="block font-bold">
                    <Link href={`/people/${p.slug}`} className="hover:underline">
                      {lastWordWith(p.name, p.tick ? <TickMark tick={p.tick} /> : null)}
                    </Link>
                  </span>
                  {p.sub ? <span className="block truncate text-sm text-muted">{p.sub}</span> : null}
                </span>
                {viewer ? (
                  <FollowButton subjectId={p.subjectId} name={p.name} followed={followed.has(p.subjectId)} />
                ) : (
                  <SignInLink next={path} className="shrink-0 text-sm font-semibold text-accent hover:underline">
                    Sign in to follow
                  </SignInLink>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="px-1 text-sm text-muted">
        Anyone can report illegal content or a problem on this page.{" "}
        {viewer ? (
          <Link href={`/report?url=${encodeURIComponent(path)}`} className="font-semibold text-accent hover:underline">
            Report a problem
          </Link>
        ) : (
          <>
            <SignInLink next={`/report?url=${encodeURIComponent(path)}`}>Sign in to report</SignInLink>: it is free and needs only your email.
          </>
        )}
      </p>
    </>
  );

  const railLabel = viewer ? "Corrections and people in this article" : "Join Drush Hour and people in this article";
  if (viewer) return <Columns main={main} rail={rail} railLabel={railLabel} />;
  return (
    <JoinProvider next={path} total={thread.total}>
      <Columns main={main} rail={rail} railLabel={railLabel} />
    </JoinProvider>
  );
}
