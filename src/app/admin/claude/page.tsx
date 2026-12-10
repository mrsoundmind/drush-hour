// Admin, Claude (Proposal-Admin-Claude board): the Claude connection on this computer, and the
// pipeline that reads sources and writes drafts.
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { AtAGlance } from "@/components/admin/at-a-glance";
import {
  ArticlePreview,
  DecisionBar,
  Findings,
  HowClaudeWorks,
  ReviewProvider,
} from "@/components/admin/held-review";
import { AdminFrame } from "@/components/admin/frame";
import {
  AddSourceForm,
  ConnectionButtons,
  RefreshWhile,
  RuleSwitch,
  RunControls,
  SourceSwitch,
} from "@/components/admin/claude-controls";
import { Card } from "@/components/ui";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/admin/session";
import { claudeVia } from "@/lib/claude";
import {
  EVERY_MINUTES,
  ensureDefaultSources,
  getPipelineSettings,
  lastRun,
  runningRun,
} from "@/lib/claude/pipeline";
import { claudeStatus } from "@/lib/claude/status";
import { formatShortDate, formatTime, utcDate } from "@/lib/dates";
import { ToastProvider, ToastRegion } from "@/components/admin/toast";
import {
  passedOver,
  reviewDraft,
  reviewQueue,
  type QueueRow,
} from "@/lib/admin/held-review";
import { inPipeline } from "@/lib/admin/pipeline-queue";
import { siteName } from "@/lib/claude/source-page";
import { toastText } from "@/lib/admin/toasts";
import { topicCardSvg } from "@/lib/claude/card-svg";

const KIND_TOPIC: Record<string, string> = {
  Security: "Security",
  Release: "Drupal core",
  Event: "Events",
  Forecast: "Drupal core",
  Report: "Community",
};
const ROW_PILL: Record<QueueRow["status"], string> = {
  held: "bg-red-100 text-red-800",
  changed: "bg-amber-100 text-amber-900",
  ready: "bg-green-100 text-green-800",
  unchecked: "bg-wash text-body",
  posted: "bg-green-100 text-green-800",
};
const ROW_LABEL: Record<Exclude<QueueRow["status"], "posted">, string> = {
  held: "Held",
  changed: "Changed",
  ready: "Ready",
  unchecked: "Not checked",
};

export const metadata = { title: "Claude" };

const RESULT = {
  running: ["Running", "bg-accent-soft text-accent-deep"],
  none: ["Nothing new", "bg-gap text-body"],
  posted: ["Posted", "bg-green-100 text-green-800"],
  editor: ["To an editor", "bg-amber-100 text-amber-900"],
  failed: ["Failed", "bg-red-100 text-red-800"],
} as const;

function when(d: Date | null) {
  if (!d) return "Not read yet";
  return utcDate(d) === utcDate()
    ? formatTime(d)
    : `${formatShortDate(d)}, ${formatTime(d)}`;
}

export default async function ClaudePage({
  searchParams,
}: PageProps<"/admin/claude">) {
  const admin = await requireAdmin("/admin/claude");
  const sp = await searchParams;
  await ensureDefaultSources();
  const now = new Date();
  const today = new Date(`${utcDate()}T00:00:00Z`);
  const [
    status,
    settings,
    running,
    last,
    runs,
    sources,
    todayRuns,
    todayDrafts,
  ] = await Promise.all([
    claudeStatus(),
    getPipelineSettings(),
    runningRun(),
    lastRun(),
    db
      .select()
      .from(schema.claudeRun)
      .orderBy(desc(schema.claudeRun.startedAt))
      .limit(5),
    db.select().from(schema.claudeSource).orderBy(schema.claudeSource.id),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.claudeRun)
      .where(gte(schema.claudeRun.startedAt, today)),
    db
      .select({
        posted: sql<number>`count(*) filter (where ${schema.story.status} = 'published')::int`,
        all: sql<number>`count(*)::int`,
      })
      .from(schema.story)
      .where(
        and(
          eq(schema.story.byClaude, true),
          gte(schema.story.createdAt, today),
        ),
      ),
  ]);
  const pipe = await inPipeline(now);
  const openId = Number(typeof sp.open === "string" ? sp.open : "");
  const current = pipe.find((p) => p.id === openId) ?? pipe[0] ?? null;
  const [queue, draft, passed] = await Promise.all([
    reviewQueue(
      pipe.map((p) => ({
        id: p.id,
        state: p.state,
        at: p.at,
        checkBy: p.checkBy,
      })),
      now,
    ),
    current ? reviewDraft(current.id, now) : null,
    passedOver(now),
  ]);
  const topic = current
    ? (current.topic ?? KIND_TOPIC[current.kind] ?? "Drupal core")
    : null;
  const card = topic
    ? {
        topic,
        src: `data:image/svg+xml;utf8,${encodeURIComponent(topicCardSvg(topic))}`,
      }
    : null;
  const held = queue.filter((q) => q.status === "held").length;
  const others = queue.filter((q) => q.id !== current?.id);
  const via = claudeVia();
  const connected = via !== "off" && (via === "api" || status.loggedIn);
  const nextRun = last
    ? new Date(
        Math.max(
          now.getTime(),
          last.startedAt.getTime() + EVERY_MINUTES * 60_000,
        ),
      )
    : null;
  const pipeLine = settings.paused
    ? "Paused. Nothing runs until you resume it."
    : running
      ? `Running now: reading ${sources.filter((s) => s.active).length} sources…`
      : `On · every ${EVERY_MINUTES} minutes while Drush Hour is running${nextRun ? ` · next run about ${formatTime(nextRun)}` : ""}`;
  const dot = settings.paused ? "bg-faint" : running ? "bg-accent" : "bg-tick";

  const banner = status.signInGoneSince ? (
    <div role="alert" className="border-b border-amber-200 bg-warn-soft">
      <p className="mx-auto max-w-[1240px] px-6 py-3 text-[15px] font-semibold text-warn">
        The Claude sign-in on this computer has expired, so Claude cannot write
        anything. Press Sign in again below.
      </p>
    </div>
  ) : null;

  return (
    <ToastProvider initial={toastText(sp)}>
      <ReviewProvider draft={draft} card={card}>
        <AdminFrame
          name={admin.name}
          active="claude"
          banner={banner}
          aside={
            draft ? (
              <div className="sticky top-4 max-h-[calc(100vh-2rem)] space-y-4 overflow-y-auto">
                <Findings />
                <HowClaudeWorks />
              </div>
            ) : (
              <>
                <AtAGlance />
                <HowClaudeWorks />
              </>
            )
          }
        >
          <RefreshWhile active={Boolean(running)} />
          <header className="mb-4 flex flex-col gap-1 px-1">
            <h1 className="text-[26px] font-extrabold tracking-tight">
              Claude
            </h1>
            <p className="text-[15px] text-body">
              What Claude has drafted, what it held back, and what it passed
              over.
            </p>
          </header>
          <div className="mb-4">
            <ToastRegion />
          </div>
          <div className="space-y-4">
            <section
              aria-labelledby="h-queue"
              className="rounded-[20px] border border-line bg-white"
            >
              <div className="flex items-center gap-2.5 px-5 pt-4 pb-1">
                <h2
                  id="h-queue"
                  className="scroll-mt-4 text-[19px] leading-tight font-extrabold tracking-tight"
                >
                  In the pipeline
                </h2>
                {queue.length ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${held ? "bg-amber-100 text-amber-900" : "bg-wash text-body"}`}
                  >
                    {held ? `${held} held` : `${queue.length} to check`}
                  </span>
                ) : null}
              </div>
              <p className="px-5 pb-3.5 text-sm text-body">
                What Claude has drafted that a person hasn&apos;t checked yet.
                Each one opens as it will look when published, one at a time.
              </p>
              {draft ? (
                <>
                  <DecisionBar />
                  <Findings inline />
                  <ArticlePreview />
                </>
              ) : (
                <p className="border-t border-line px-5 py-4 text-[15px] text-body">
                  {settings.paused
                    ? "Nothing to check. Claude is paused."
                    : nextRun
                      ? `Nothing to check. Claude's next run is at ${formatTime(nextRun)}.`
                      : `Nothing to check. Claude runs every ${EVERY_MINUTES} minutes while Drush Hour is running.`}
                </p>
              )}
              {others.length ? (
                <ul aria-label="More drafts">
                  {others.map((q) => (
                    <li
                      key={q.id}
                      className="flex items-center gap-3 border-t border-line px-5 py-3.5"
                    >
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${q.overdue ? "bg-red-100 text-red-800" : ROW_PILL[q.status]}`}
                      >
                        {q.status === "posted"
                          ? q.statusText
                          : ROW_LABEL[q.status]}
                      </span>
                      <span className="min-w-0 flex-1 text-[15px] leading-snug font-bold">
                        {q.title}
                      </span>
                      <span className="shrink-0 text-[13.5px] text-body">
                        {q.when}
                      </span>
                      <Link
                        href={`/admin/claude?open=${q.id}#h-queue`}
                        aria-label={`Open ${q.title}`}
                        className="inline-flex min-h-[38px] shrink-0 items-center rounded-full border border-line-strong bg-white px-3.5 text-sm font-bold text-ink hover:bg-wash"
                      >
                        Open
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section
              aria-labelledby="h-passed"
              className="overflow-hidden rounded-[20px] border border-line bg-white"
            >
              <div className="flex items-center gap-2.5 px-5 pt-4 pb-1">
                <h2
                  id="h-passed"
                  className="text-[19px] leading-tight font-extrabold tracking-tight"
                >
                  Passed over
                </h2>
                <span className="rounded-full border border-line-strong px-2.5 py-0.5 text-[12.5px] font-semibold text-body">
                  Today
                </span>
              </div>
              <p className="px-5 pb-3.5 text-sm text-body">
                Items Claude read and did not draft, with the reason.
              </p>
              {passed.length ? (
                <ul>
                  {passed.map((x, i) => (
                    <li
                      key={`${x.link}-${i}`}
                      className="flex items-start gap-3.5 border-t border-line px-5 py-3"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-[15px] leading-snug font-bold">
                          {x.title}
                        </span>
                        <span className="text-[13.5px] text-body">
                          {x.link
                            ? `${siteName(x.link)}, through ${x.source}`
                            : x.source}
                        </span>
                        <span className="text-sm text-slate-700">
                          <strong className="text-ink">Why:</strong> {x.reason}
                        </span>
                      </div>
                      {x.link ? (
                        <a
                          href={x.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 text-[13.5px] font-semibold text-slate-800 hover:bg-wash"
                        >
                          <ExternalLink
                            aria-hidden
                            className="h-[15px] w-[15px]"
                          />
                          Open
                          <span className="sr-only">
                            {x.title} (opens in a new tab)
                          </span>
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="border-t border-line px-5 py-4 text-[15px] text-body">
                  Nothing passed over yet today.
                </p>
              )}
            </section>

            <Card className="px-6 py-5" label="Claude connection">
              <h2 className="text-xl font-extrabold">Claude connection</h2>
              {!status.installed ? (
                <>
                  <p className="mt-2 text-[15px] text-body">
                    Claude Code is not installed on this computer. Install it in
                    Terminal, then sign in:
                  </p>
                  <code className="mt-2 block rounded-xl bg-wash px-3 py-2 font-mono text-sm select-all">
                    curl -fsSL https://claude.ai/install.sh | bash
                  </code>
                </>
              ) : (
                <>
                  <p className="mt-2 flex items-center gap-2 text-[15px]">
                    <span
                      aria-hidden
                      className={`h-2.5 w-2.5 rounded-full ${status.loggedIn && !status.signInGoneSince ? "bg-tick" : "bg-warn"}`}
                    />
                    {status.loggedIn ? (
                      <span>
                        <strong>Signed in</strong> with a{" "}
                        {status.method ?? "Claude account"}
                        {status.plan ? ` · ${status.plan} plan` : ""} · Claude
                        Code {status.version}
                      </span>
                    ) : (
                      <span>
                        <strong>Not signed in.</strong> Sign in with your Claude
                        account. The sign-in page opens in your browser.
                      </span>
                    )}
                  </p>
                  <ConnectionButtons
                    installed={status.installed}
                    loggedIn={status.loggedIn}
                  />
                </>
              )}
              <dl className="mt-3 grid gap-x-6 gap-y-1 border-t border-line pt-3 text-[15px] sm:grid-cols-[auto_1fr]">
                <dt className="font-bold">Drush Hour uses</dt>
                <dd className="text-body">
                  {via === "cli"
                    ? "Claude Code on this computer, with your Claude sign-in. No API key."
                    : via === "api"
                      ? "An Anthropic API key (ANTHROPIC_API_KEY)."
                      : "Nothing yet: Claude is not connected."}
                </dd>
                <dt className="font-bold">What Claude can do</dt>
                <dd className="text-body">
                  Read only the text Drush Hour gives it and write text back.
                  Every tool is turned off.
                </dd>
              </dl>
              <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
                This uses the Claude plan of whoever is signed in to Claude Code
                on this computer, so it is for running Drush Hour here. A public
                site needs an Anthropic API key instead (ANTHROPIC_API_KEY, with
                CLAUDE_VIA=api).
              </p>
            </Card>

            <Card className="px-6 py-5" label="Claude pipeline">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold">Claude pipeline</h2>
                  <p className="mt-1 flex items-center gap-2 text-[15px] text-body">
                    <span
                      aria-hidden
                      className={`h-2.5 w-2.5 rounded-full ${dot}`}
                    />
                    {pipeLine}
                  </p>
                </div>
                <RunControls
                  paused={settings.paused}
                  running={Boolean(running)}
                  connected={connected}
                />
              </div>

              <h3 className="mt-5 text-xs font-bold tracking-wide text-muted uppercase">
                Today
              </h3>
              <ol className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  [
                    String(sources.filter((s) => s.active).length),
                    "sources",
                    "Claude reads them",
                  ],
                  [String(todayRuns[0]?.n ?? 0), "runs", "Each writes drafts"],
                  [
                    String(todayDrafts[0]?.all ?? 0),
                    "checked",
                    "Links, repeats, headline",
                  ],
                  [
                    String(todayDrafts[0]?.posted ?? 0),
                    "posted",
                    "Marked AI-drafted",
                  ],
                  [
                    String(
                      (todayDrafts[0]?.all ?? 0) -
                        (todayDrafts[0]?.posted ?? 0),
                    ),
                    "sent to an editor",
                    "Waiting in Articles",
                  ],
                ].map(([n, what, sub]) => (
                  <li
                    key={what}
                    className="rounded-xl border border-line px-3 py-2"
                  >
                    <p className="text-2xl font-extrabold">{n}</p>
                    <p className="text-sm font-bold">{what}</p>
                    <p className="text-xs text-muted">{sub}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-sm text-body">
                Claude can only read sources and write drafts. It can&apos;t
                publish, delete or send email: the switches below decide what
                goes live.
              </p>

              <h3 className="mt-5 text-xs font-bold tracking-wide text-muted uppercase">
                Posts by itself
              </h3>
              <div className="mt-1 divide-y divide-line">
                <RuleSwitch
                  kind="release"
                  label="Releases"
                  on={settings.posts.release}
                />
                <RuleSwitch
                  kind="security"
                  label="Security advisories"
                  on={settings.posts.security}
                />
                <RuleSwitch
                  kind="event"
                  label="Event reminders"
                  on={settings.posts.event}
                />
              </div>
              <p className="mt-2 text-sm text-body">
                News, analysis and forecasts always go to an editor. So does any
                draft that fails a check.
              </p>
            </Card>

            <Card className="px-6 py-5" label="Recent runs">
              <h2 className="text-lg font-extrabold">Recent runs</h2>
              {runs.length === 0 ? (
                <p className="mt-2 text-[15px] text-body">
                  No runs yet. Press Run now, or Resume to run every{" "}
                  {EVERY_MINUTES} minutes.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {runs.map((r) => {
                    const [label, cls] = RESULT[r.result];
                    return (
                      <li key={r.id} className="flex items-start gap-3 py-2.5">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}
                        >
                          {label}
                        </span>
                        <span className="shrink-0 font-mono text-sm text-muted">
                          #{r.id}
                        </span>
                        <span className="min-w-0 flex-1 text-[15px]">
                          {r.summary ||
                            (r.result === "running" ? "Reading sources…" : "")}
                        </span>
                        <span className="shrink-0 text-sm text-muted">
                          {when(r.startedAt)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card className="px-6 py-5" label="Sources">
              <h2 className="text-lg font-extrabold">Sources</h2>
              <ul className="mt-2 divide-y divide-line">
                {sources.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold">{s.name}</p>
                      <p className="truncate text-sm text-muted">{s.url}</p>
                      {s.lastError ? (
                        <p className="text-sm font-semibold text-red-700">
                          Last read failed: {s.lastError}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-sm text-muted">
                      {when(s.lastReadAt)}
                    </span>
                    <SourceSwitch id={s.id} name={s.name} active={s.active} />
                  </li>
                ))}
              </ul>
              <AddSourceForm />
            </Card>
          </div>
        </AdminFrame>
      </ReviewProvider>
    </ToastProvider>
  );
}
