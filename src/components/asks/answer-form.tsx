"use client";
// "Your answer" under a question, and the buttons that act on one answer.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { CircleCheck, Reply } from "lucide-react";
import { decideHeld, markSolution, postAnswer, type AnswerFormState } from "@/app/(site)/asks/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonOutline, buttonSolid } from "@/components/ui";
import { chip } from "./chips";

export function AnswerForm({ askId, signedIn }: { askId: number; signedIn: boolean }) {
  const [state, action, pending] = useActionState<AnswerFormState, FormData>(postAnswer, {});
  const box = useRef<HTMLTextAreaElement>(null);
  // Clear the box once an answer is in; keep it when there is an error.
  useEffect(() => {
    if (state.done && box.current) box.current.value = "";
  }, [state.done, state.n]);

  if (!signedIn)
    return (
      <p className="mt-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">
        <Link href={`/sign-in?next=${encodeURIComponent(`/asks/${askId}`)}`} className="font-bold text-accent hover:underline">
          Sign in to answer
        </Link>
        . Free, and no password.
      </p>
    );

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-4">
      <input type="hidden" name="askId" value={askId} />
      <label htmlFor="answer-body" className="text-sm font-bold">
        Your answer
      </label>
      <textarea
        ref={box}
        id="answer-body"
        name="body"
        rows={3}
        maxLength={5000}
        placeholder="Share what you know. Say which Drupal version it applies to."
        aria-invalid={state.error ? true : undefined}
        aria-describedby="answer-status"
        className="mt-1.5 w-full rounded-xl border border-line-strong bg-white px-3 py-2.5 text-[15px] placeholder:text-faint focus:border-accent"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p id="answer-status" aria-live="polite" className={`text-sm font-semibold empty:hidden ${state.error ? "text-warn" : "text-accent-deep"}`}>
          {state.error ?? state.done}
        </p>
        <button type="submit" disabled={pending} className={`${buttonSolid} ml-auto`}>
          {pending ? "Posting…" : "Post answer"}
        </button>
      </div>
    </form>
  );
}

// "Reply" on an answer: there is one level of answers, so it starts an answer that names the person.
export function ReplyButton({ name }: { name: string }) {
  return (
    <button
      type="button"
      className={chip}
      onClick={() => {
        const box = document.getElementById("answer-body") as HTMLTextAreaElement | null;
        if (!box) return;
        if (!box.value.trim()) box.value = `${name}: `;
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }}
    >
      <Reply aria-hidden className="h-4 w-4" />
      Reply
    </button>
  );
}

export function MarkSolutionButton({ askId, answerId }: { askId: number; answerId: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        className={chip}
        onClick={() =>
          start(async () => {
            const r = await markSolution(askId, answerId);
            setError(r.error ?? "");
          })
        }
      >
        <CircleCheck aria-hidden className="h-4 w-4" />
        {pending ? "Marking…" : "Mark as solution"}
      </button>
      <span role="alert" className="text-sm font-semibold text-warn empty:hidden">
        {error}
      </span>
    </span>
  );
}

// Editors see held answers in place, with the same two choices as on the Desk.
export function HeldControls({ answerId }: { answerId: number }) {
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-wrap gap-2">
      <button type="button" disabled={pending} className={buttonSolid} onClick={() => start(() => decideHeld(answerId, "publish"))}>
        Publish
      </button>
      <button type="button" disabled={pending} className={buttonOutline} onClick={() => start(() => decideHeld(answerId, "remove"))}>
        Remove
      </button>
    </span>
  );
}
