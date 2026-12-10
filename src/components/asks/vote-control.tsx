"use client";
// Upvote and Downvote on a question or an answer. Pressing the same arrow again takes the vote back.
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { ArrowBigDown, ArrowBigUp } from "lucide-react";
import { vote } from "@/app/(site)/asks/actions";

type Vote = -1 | 0 | 1;

export function VoteControl({
  kind,
  id,
  score,
  mine,
  signedIn,
  next,
}: {
  kind: "ask" | "answer";
  id: number;
  score: number;
  mine: Vote;
  signedIn: boolean;
  next: string;
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useOptimistic({ score, mine });
  const label = kind === "ask" ? "Votes on this question" : "Votes on this answer";
  const press = (v: 1 | -1) =>
    start(async () => {
      const nextMine: Vote = state.mine === v ? 0 : v;
      setState({ score: state.score - state.mine + nextMine, mine: nextMine });
      await vote(kind, id, v);
    });
  const btn = "grid h-8 w-8 place-items-center rounded-full hover:bg-white disabled:opacity-60";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-0.5 rounded-full bg-gap p-0.5">
      {signedIn ? (
        <button type="button" aria-label="Upvote" aria-pressed={state.mine === 1} disabled={pending} onClick={() => press(1)} className={`${btn} ${state.mine === 1 ? "text-accent" : "text-muted"}`}>
          <ArrowBigUp aria-hidden className="h-5 w-5" fill={state.mine === 1 ? "currentColor" : "none"} />
        </button>
      ) : (
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} aria-label="Sign in to vote" className={`${btn} text-muted`}>
          <ArrowBigUp aria-hidden className="h-5 w-5" />
        </Link>
      )}
      <span className={`min-w-6 text-center text-sm font-bold ${state.mine === 0 ? "text-ink" : "text-accent-deep"}`} aria-live="polite">
        {state.score}
      </span>
      {signedIn ? (
        <button type="button" aria-label="Downvote" aria-pressed={state.mine === -1} disabled={pending} onClick={() => press(-1)} className={`${btn} ${state.mine === -1 ? "text-accent-deep" : "text-muted"}`}>
          <ArrowBigDown aria-hidden className="h-5 w-5" fill={state.mine === -1 ? "currentColor" : "none"} />
        </button>
      ) : (
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} aria-label="Sign in to vote" className={`${btn} text-muted`}>
          <ArrowBigDown aria-hidden className="h-5 w-5" />
        </Link>
      )}
    </div>
  );
}
