// One question as a card in the Asks feed: who asked, topic, title, details, votes, answers, Save and Share.
import Link from "next/link";
import { CircleCheck, MessageSquare } from "lucide-react";
import type { AskCard as AskCardData } from "@/lib/asks";
import { formatShortDate } from "@/lib/dates";
import { Byline, Pill } from "@/components/profile/person";
import { SampleTag } from "@/components/ui";
import { SaveButton, ShareButton, chip } from "./chips";
import { VoteControl } from "./vote-control";

export function answersLabel(n: number) {
  return n === 1 ? "1 answer" : `${n} answers`;
}

// A line for the Recent asks rail.
export function recentSummary(a: AskCardData) {
  const votes = a.score === 1 || a.score === -1 ? `${a.score} vote` : `${a.score} votes`;
  return {
    id: a.id,
    title: a.title,
    meta: `${a.topic.name} · Posted ${formatShortDate(a.createdAt)}`,
    stats: `${votes} · ${answersLabel(a.answers)}${a.solved ? " · Solved" : ""}`,
  };
}

export function AskCardView({ a, signedIn }: { a: AskCardData; signedIn: boolean }) {
  const href = `/asks/${a.id}`;
  return (
    <article aria-labelledby={`ask-${a.id}`} className="rounded-[20px] border border-line bg-white px-5 pt-4 pb-3">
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
      <h2 id={`ask-${a.id}`} className="mt-2.5 text-[19px] leading-[26px] font-extrabold tracking-tight">
        <Link href={href} className="hover:underline">
          {a.title}
        </Link>
      </h2>
      {a.body ? <p className="mt-1.5 line-clamp-2 text-[15px] leading-6 text-body">{a.body}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <VoteControl kind="ask" id={a.id} score={a.score} mine={a.myVote} signedIn={signedIn} next={href} />
        <Link href={`${href}#answers`} className={chip}>
          <MessageSquare aria-hidden className="h-4 w-4" />
          {answersLabel(a.answers)}
        </Link>
        <SaveButton askId={a.id} saved={a.saved} signedIn={signedIn} next={href} />
        <ShareButton path={href} title={a.title} />
      </div>
    </article>
  );
}
