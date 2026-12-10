// One question (App-Asks detail): the question, the solution line, "Your answer", and the answers,
// the solution first, then your own new answer, then by votes.
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, CircleCheck, Clock, MessageSquare } from "lucide-react";
import { AnswerForm, HeldControls, MarkSolutionButton, ReplyButton } from "@/components/asks/answer-form";
import { answersLabel, recentSummary } from "@/components/asks/ask-card";
import { AskComposer } from "@/components/asks/ask-composer";
import { AsksRail } from "@/components/asks/asks-rail";
import { SaveButton, ShareButton, chip } from "@/components/asks/chips";
import { HeaderSearch } from "@/components/asks/header-search";
import { RememberAsk } from "@/components/asks/recent-asks";
import { VoteControl } from "@/components/asks/vote-control";
import { Byline, Pill } from "@/components/profile/person";
import { ReportButton } from "@/components/report/report-button";
import { SignInLink } from "@/components/report/sign-in-link";
import { Columns } from "@/components/shell";
import { SampleTag } from "@/components/ui";
import { db, schema } from "@/db";
import { ASK_TOPICS, getAsk, listAsks } from "@/lib/asks";
import { formatShortDate } from "@/lib/dates";
import { getViewer } from "@/lib/viewer";

// Signed out, votes show as a number: no buttons that save.
function Score({ n }: { n: number }) {
  return (
    <span className="inline-flex h-9 items-center rounded-full bg-gap px-3 text-[13.5px] font-semibold text-body">
      {n} {Math.abs(n) === 1 ? "vote" : "votes"}
    </span>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

function parseId(raw: string) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null;
}

export async function generateMetadata({ params }: Props) {
  const id = parseId((await params).id);
  if (!id) return { title: "Asks" };
  const [row] = await db.select({ title: schema.ask.title }).from(schema.ask).where(eq(schema.ask.id, id)).limit(1);
  return { title: row ? row.title : "Asks" };
}

export default async function AskPage({ params, searchParams }: Props) {
  const [{ id: raw }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const id = parseId(raw);
  if (!id) notFound();
  const data = await getAsk(id, viewer);
  if (!data) notFound();
  const { ask: a, answers, answerCount } = data;
  const signedIn = Boolean(viewer);
  const here = `/asks/${a.id}`;
  const solution = answers.find((x) => x.isSolution);
  const { all } = await listAsks(viewer?.id ?? null, "open", "hot");

  const main = (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">Asks</h1>
            <p className="text-sm text-muted">Ask anything about Drupal. The community answers.</p>
          </div>
          {signedIn ? (
            <AskComposer topics={ASK_TOPICS} signedIn startOpen={false} />
          ) : (
            <SignInLink next="/asks?ask=1" className="shrink-0 text-sm font-semibold text-accent hover:underline">
              Sign in to ask a question
            </SignInLink>
          )}
        </div>
        <div className="mt-3">
          <HeaderSearch signedIn={signedIn} />
        </div>
      </header>
      <div className="space-y-3 px-3 py-3">
        <RememberAsk id={a.id} />
        <div className="px-2">
          <Link href="/asks" className="inline-flex items-center gap-2 py-1 text-[15px] font-bold text-ink hover:underline">
            <ArrowLeft aria-hidden className="h-[18px] w-[18px]" />
            Back to Asks
          </Link>
        </div>
        {sp.posted === "1" && a.mine ? (
          <p role="status" className="flex items-start gap-2 rounded-2xl border border-accent-line bg-accent-soft px-5 py-3 text-[15px] text-accent-deep">
            <CircleCheck aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0" />
            <span>
              <strong>Your question is posted.</strong> You will get a notification when someone answers.
            </span>
          </p>
        ) : null}

        <article aria-labelledby="h-q" className="rounded-[20px] border border-line bg-white px-5 pt-4 pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <Byline person={a.author} after={<><span aria-hidden>·</span><span>Posted {formatShortDate(a.createdAt)}</span></>} />
            <span className="ml-auto flex items-center gap-2">
              {a.author?.isSample ? <SampleTag /> : null}
              {a.solved ? (
                <Pill>
                  <CircleCheck aria-hidden className="h-3.5 w-3.5" />
                  Solved
                </Pill>
              ) : null}
              <Pill>{a.topic.name}</Pill>
            </span>
          </div>
          <h2 id="h-q" className="mt-3 text-2xl leading-8 font-extrabold tracking-tight">
            {a.title}
          </h2>
          {a.body ? <p className="mt-2 text-[16px] leading-7 whitespace-pre-line text-body">{a.body}</p> : null}
          {!signedIn ? (
            <p className="mt-3 text-sm text-muted">
              <SignInLink next={here}>Sign in to vote, save or answer</SignInLink>. Free, and no password.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {signedIn ? <VoteControl kind="ask" id={a.id} score={a.score} mine={a.myVote} signedIn next={here} /> : <Score n={a.score} />}
            <a href="#answers" className={chip}>
              <MessageSquare aria-hidden className="h-4 w-4" />
              {answersLabel(answerCount)}
            </a>
            {signedIn ? <SaveButton askId={a.id} saved={a.saved} signedIn next={here} /> : null}
            <ShareButton path={here} title={a.title} />
            {!a.mine ? <ReportButton target={{ kind: "ask", id: a.id }} label="Report this question" className={chip} signedIn={signedIn} /> : null}
          </div>

          {solution ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-accent-soft px-4 py-3 text-[15px] text-accent-deep">
              <CircleCheck aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0" />
              <span>
                {solution.author?.name ?? "A member"}&apos;s answer is marked as the solution
                {a.mine && !solution.mine ? `. ${solution.author?.name ?? "Its author"} earns 20 Standing in ${a.topic.name}.` : "."}
              </span>
            </p>
          ) : null}
          {a.mine && !a.solved && answerCount > 0 ? (
            <p className="mt-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">
              This is your question. When an answer solves it, press <strong>Mark as solution</strong>. Its author earns 20 Standing in {a.topic.name}.
            </p>
          ) : null}

          <AnswerForm askId={a.id} signedIn={signedIn} />

          <section id="answers" aria-label="Answers" className="mt-5 scroll-mt-40 border-t border-line">
            {answers.length ? (
              <h3 className="pt-4 text-[15px] font-extrabold">{answersLabel(answerCount)}</h3>
            ) : (
              <p className="pt-4 text-[15px] text-muted">No answers yet. Members who follow {a.topic.name} see new questions in their edition.</p>
            )}
            <div className="divide-y divide-line">
              {answers.map((x) => (
                <article key={x.id} id={`answer-${x.id}`} aria-label={`Answer by ${x.author?.name ?? "a member"}`} className="scroll-mt-40 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Byline person={x.author} after={<><span aria-hidden>·</span><span>{formatShortDate(x.createdAt)}</span></>} />
                    {x.isSolution ? (
                      <span className="ml-auto">
                        <Pill>
                          <CircleCheck aria-hidden className="h-3.5 w-3.5" />
                          Solution
                        </Pill>
                      </span>
                    ) : null}
                  </div>
                  {x.held ? (
                    <p className="mt-2 flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">
                      <Clock aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                      {x.mine
                        ? "Waiting for a moderator. A moderator reads a new member's first three answers before they go live. Only you can see it until then."
                        : "Held for review: a new member's answer. Only its author and editors can see it."}
                    </p>
                  ) : null}
                  <p className="mt-2 text-[15.5px] leading-7 whitespace-pre-line text-ink">{x.body}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {x.held ? (
                      viewer?.role === "editor" ? <HeldControls answerId={x.id} /> : null
                    ) : (
                      <>
                        {signedIn ? (
                          <VoteControl kind="answer" id={x.id} score={x.score} mine={x.myVote} signedIn next={`${here}#answer-${x.id}`} />
                        ) : (
                          <Score n={x.score} />
                        )}
                        {signedIn ? <ReplyButton name={x.author?.name ?? "Member"} /> : null}
                        {a.mine && !a.solved && !x.mine ? <MarkSolutionButton askId={a.id} answerId={x.id} /> : null}
                        {!x.mine ? (
                          <ReportButton target={{ kind: "answer", id: x.id }} label={`Report this answer by ${x.author?.name ?? "a member"}`} className={chip} signedIn={signedIn} />
                        ) : null}
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </article>
      </div>
    </>
  );

  return <Columns main={main} rail={<AsksRail summaries={all.map(recentSummary)} />} railLabel="Recent asks and about Asks" />;
}
