// Desk (App-Desk): behind the Admin sign-in, in the Admin frame. One queue of everything that needs an editor, most
// urgent first, plus tomorrow's edition (MD-02), the sponsored-slot review (SP-03), writing an article, and searches
// with no answer (AA-05).
import Link from "next/link";
import { AdminFrame } from "@/components/admin/frame";
import { ClockIcon } from "@/components/icons";
import { DeskEditionForm } from "@/components/desk-edition-form";
import { DeskStoryForm } from "@/components/desk-story-form";
import { HeldAnswers } from "@/components/desk/held-answers";
import { EmptyQueue, QueueCard } from "@/components/desk/queue-cards";
import { SponsorReview } from "@/components/desk/sponsor-review";
import { StoryStatusButton } from "@/components/story-status-button";
import { Card } from "@/components/ui";
import { recentActivity } from "@/lib/admin/activity";
import { tabCounts } from "@/lib/admin/articles";
import { requireAdmin } from "@/lib/admin/session";
import { formatLongDate, formatShortDate, formatTime, isLocked } from "@/lib/dates";
import { deskToday, getQueue, pipelineSources } from "@/lib/moderation";
import { listHeldAnswers } from "@/lib/asks";
import { getDesk, getUnansweredQuestions } from "@/lib/queries";
import { getSponsorReview } from "@/lib/sponsor";

export const metadata = { title: "Desk" };

const TABS = [
  { key: "all", label: "All" },
  { key: "edition", label: "Edition" },
  { key: "feed", label: "Feed" },
  { key: "checks", label: "Checks" },
  { key: "sponsor", label: "Sponsor" },
  { key: "reports", label: "Reports" },
  { key: "appeals", label: "Appeals" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];

export default async function DeskPage({ searchParams }: PageProps<"/admin/desk">) {
  const editor = await requireAdmin("/admin/desk");
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "all";
  const now = new Date();
  const [desk, unanswered, sponsorSlots, queue, today, activity, sources, heldAnswers, adminTabs] = await Promise.all([
    getDesk(),
    getUnansweredQuestions(),
    getSponsorReview(),
    getQueue(editor.id, now),
    deskToday(now),
    recentActivity(40),
    pipelineSources(),
    listHeldAnswers(),
    tabCounts(),
  ]);
  const ed = desk.edition;
  const leadId = desk.items.find((i) => i.slot === "lead")?.storyId ?? null;
  const open = (list: { done: unknown }[]) => list.filter((x) => !x.done).length;
  const counts: Record<Tab, number> = {
    all: 0,
    edition: ed.status === "published" || leadId ? 0 : 1,
    feed: open(queue.feed),
    checks: open(queue.checks) + heldAnswers.length,
    // No approval step any more (the highest bid at 00:00 UTC runs by itself), so nothing waits here: no badge.
    sponsor: 0,
    reports: open(queue.reports),
    appeals: open(queue.appeals),
  };
  counts.all = counts.edition + counts.feed + counts.checks + counts.sponsor + counts.reports + counts.appeals;

  const toLine = (c: (typeof desk.candidates)[number] & { sameDay?: boolean }) => ({
    id: c.id,
    title: c.title,
    kind: c.kind,
    author: c.author,
    status: c.status,
    kicker: c.kicker?.name ?? null,
    date: c.publishedAt ? formatShortDate(c.publishedAt) : null,
    sameDay: c.sameDay,
  });
  const inEdition = desk.items.length;
  const editionIntro =
    inEdition === 0
      ? "Pick a lead and up to six picks."
      : leadId
        ? `${WORDS[inEdition] ?? inEdition} ${inEdition === 1 ? "article is" : "articles are"} in and the lead is picked.`
        : `${WORDS[inEdition] ?? inEdition} ${inEdition === 1 ? "article is" : "articles are"} in. The lead is still open.`;

  const editionCard = (
    <Card className="px-5 py-5" label="Tomorrow's edition">
      <p className="flex items-center gap-2 text-xs font-bold tracking-wide text-muted uppercase">
        <ClockIcon className="h-4 w-4" />
        Tomorrow&apos;s edition · {formatLongDate(ed.date)}
        <span className="ml-auto tracking-normal text-ink normal-case">Locks at 06:30 UTC</span>
      </p>
      <h2 className="mt-2 text-xl font-extrabold">
        {ed.status === "published" ? "Tomorrow is published" : leadId ? "Lead picked. The edition is ready to lock" : "Pick tomorrow's lead"}
      </h2>
      <p className="mt-1 text-[15px] text-body">
        {editionIntro} It goes out at 07:00 UTC, ordered by editors and then by each member&apos;s follows, and ends with You&apos;re caught up.
      </p>
      <div className="mt-4">
        <DeskEditionForm
          editionId={ed.id}
          dateLabel={formatLongDate(ed.date)}
          locked={isLocked(ed.date)}
          status={ed.status}
          title={ed.title}
          intro={ed.intro}
          lead={leadId}
          picks={desk.items.filter((i) => i.slot === "pick").map((i) => i.storyId)}
          thisDay={desk.items.find((i) => i.slot === "this_day")?.storyId ?? null}
          candidates={desk.candidates.map(toLine)}
          thisDayOptions={desk.thisDay.map(toLine)}
        />
      </div>
    </Card>
  );

  const draftsCard = (
    <Card className="px-5 py-5" label="Not yet published">
      <h2 className="text-xl font-extrabold">Not yet published</h2>
      {desk.drafts.length ? (
        <ul className="mt-2 divide-y divide-line">
          {desk.drafts.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <Link href={`/admin/articles/${d.id}/edit`} className="block truncate font-bold hover:underline">
                  {d.title}
                </Link>
                <span className="block text-sm text-muted">
                  {d.status === "ready" ? "Ready" : d.status === "review" ? "Waiting for an editor" : "Draft"} · {d.author}
                </span>
              </span>
              {d.status === "draft" ? <StoryStatusButton id={d.id} to="ready" label="Mark ready" /> : null}
              <StoryStatusButton id={d.id} to="published" label="Publish now" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] text-body">Nothing waiting.</p>
      )}
      <p className="mt-2 text-sm text-muted">An article needs at least one source before it can be marked ready or published.</p>
    </Card>
  );

  const writeCard = (
    <Card className="px-5 py-5" label="Write an article">
      <details>
        <summary className="cursor-pointer text-xl font-extrabold">Write an article</summary>
        <div className="mt-4">
          <DeskStoryForm subjects={desk.subjects} />
        </div>
      </details>
    </Card>
  );

  const list = (items: typeof queue.feed, empty: string) =>
    items.length ? items.map((item) => <QueueCard key={`${item.kind}:${item.id}`} item={item} now={now} youId={editor.id} />) : <EmptyQueue>{empty}</EmptyQueue>;

  const panel =
    tab === "edition" ? (
      <>
        {editionCard}
        {draftsCard}
        {writeCard}
      </>
    ) : tab === "feed" ? (
      list(queue.feed, "Nothing that posted itself is waiting for a check.")
    ) : tab === "checks" ? (
      <>
        <HeldAnswers items={heldAnswers} />
        {list(queue.checks, heldAnswers.length ? "No corrections, first replies or role checks are waiting." : "No corrections, first replies, held answers or role checks are waiting.")}
      </>
    ) : tab === "reports" ? (
      list(queue.reports, "No open reports.")
    ) : tab === "appeals" ? (
      <>
        <p className="px-2 text-sm text-muted">
          A member can appeal a removal or a declined role check once. Take appeals against another editor&apos;s decision; they are listed first.
        </p>
        {list(queue.appeals, "No open appeals.")}
      </>
    ) : tab === "sponsor" ? (
      <SponsorReview slots={sponsorSlots} />
    ) : (
      <>
        {editionCard}
        <div className="flex items-center justify-between gap-2 px-2 pt-2">
          <h2 className="text-lg font-extrabold">Queue, most urgent first</h2>
        </div>
        <HeldAnswers items={heldAnswers} />
        {list([...queue.feed, ...queue.checks, ...queue.reports, ...queue.appeals], heldAnswers.length ? "Nothing else is waiting for an editor." : "Nothing is waiting for an editor.")}
        <SponsorReview slots={sponsorSlots} />
        {draftsCard}
        {writeCard}
      </>
    );

  const main = (
    <>
      <header className="sticky top-0 z-10 rounded-[20px] border border-line bg-white/95 backdrop-blur">
        <div className="px-5 pt-4 pb-2">
          <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">Desk</h1>
          <p className="text-sm text-muted">
            Staff only · {formatLongDate(now.toISOString().slice(0, 10))}, {formatTime(now)}
          </p>
        </div>
        <nav aria-label="Desk queues" className="flex gap-1 overflow-x-auto px-3">
          {TABS.map((t) => {
            const sel = t.key === tab;
            return (
              <Link
                key={t.key}
                href={t.key === "all" ? "/admin/desk" : `/admin/desk?tab=${t.key}`}
                aria-current={sel ? "page" : undefined}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[15px] ${sel ? "border-accent font-bold text-ink" : "border-transparent font-medium text-muted hover:text-ink"}`}
              >
                {t.label}
                {t.key === "sponsor" ? null : (
                  <span className={`rounded-full px-1.5 text-xs font-bold tabular-nums ${counts[t.key] ? "bg-accent-soft text-accent-deep" : "bg-wash text-muted"}`}>
                    {counts[t.key]}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>
      <div className="mt-4 space-y-4">{panel}</div>
    </>
  );

  const todayStart = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const todays = activity.filter((a) => a.at >= todayStart).slice(0, 8);
  const rail = (
    <>
      <Card className="px-5 py-5" label="The desk today">
        <h2 className="text-xl font-extrabold">The desk today</h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <span className="block text-2xl font-extrabold tabular-nums">{today.decided}</span>
            <span className="text-sm text-muted">Decided</span>
          </div>
          <div>
            <span className="block text-2xl font-extrabold tabular-nums">{today.medianWait ?? "None yet"}</span>
            <span className="text-sm text-muted">Median wait</span>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted">A sponsor review is budgeted at 5 to 10 minutes of editor time.</p>
      </Card>
      <Card className="px-5 py-5" label="Earlier today">
        <h2 className="text-xl font-extrabold">Earlier today</h2>
        {todays.length ? (
          <ul className="mt-2 space-y-2">
            {todays.map((a) => (
              <li key={a.id} className="flex gap-3 text-[15px]">
                <span className="w-12 shrink-0 text-sm font-semibold text-muted tabular-nums">{formatTime(a.at).replace(" UTC", "")}</span>
                <span className="min-w-0 text-body">
                  {a.byClaude ? "Claude" : a.userId === editor.id ? "You" : (a.who ?? "An editor")} {a.what}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-body">No decisions yet today.</p>
        )}
        <p className="mt-3 text-sm text-muted">Every decision is kept with its reason and the editor&apos;s name.</p>
      </Card>
      <Card className="px-5 py-5" label="How the desk works">
        <h2 className="text-xl font-extrabold">How the desk works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] text-body">
          <li>
            AI drafts and sorts. A person makes every call, apart from releases, security advisories and event reminders, which post from the official source and
            are checked here within the hour.
          </li>
          <li>Every decision is logged with its reason, and the member it affects is told. Removals and declined role checks can be appealed once, to another editor.</li>
          <li>AI suggestions on a card are only suggestions. Nothing is removed or kept until an editor decides.</li>
          <li>Sponsors never see editorial plans before publication.</li>
          <li>If an item involves a company you work for, leave it for another editor.</li>
        </ol>
      </Card>
      <Card className="px-5 py-5" label="Searches with no answer yet">
        <h2 className="text-xl font-extrabold">Searches with no answer yet</h2>
        <p className="mt-1 text-sm text-muted">Without the name of the person who searched. Common ones are worth an article.</p>
        {unanswered.length ? (
          <ul className="mt-2 divide-y divide-line">
            {unanswered.map((q) => (
              <li key={q.id} className="py-2.5">
                <span className="block text-[15px] font-semibold">{q.question}</span>
                <span className="block text-sm text-muted">{formatShortDate(q.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-body">None yet.</p>
        )}
      </Card>
      {sources.length ? (
        <Card className="px-5 py-5" label="Sources the pipeline watches">
          <h2 className="text-xl font-extrabold">Sources the pipeline watches</h2>
          <ul className="mt-2 divide-y divide-line">
            {sources.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                <span className="min-w-0 truncate">{s.name}</span>
                <span className={`shrink-0 text-sm ${s.lastError ? "font-semibold text-warn" : "text-muted"}`}>
                  {s.lastError ? "last read failed" : s.lastReadAt ? `checked ${formatTime(s.lastReadAt).replace(" UTC", "")}` : "not read yet"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );

  return (
    <AdminFrame name={editor.name} active="desk" counts={adminTabs} aside={rail}>
      {main}
    </AdminFrame>
  );
}
