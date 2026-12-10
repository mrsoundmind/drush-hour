"use client";
// Publish or Remove one held answer in Asks, with an optional note, and the result read out.
import { useActionState } from "react";
import { decideAnswerWithState, type DecideState } from "@/app/admin/desk/actions";
import { buttonOutline, buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";

export function HeldAnswerForm({ answerId }: { answerId: number }) {
  const [state, action, pending] = useActionState<DecideState, FormData>(decideAnswerWithState, {});
  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-2.5">
      <input type="hidden" name="id" value={answerId} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`note-${answerId}`}>
          Note for the member (optional)
        </label>
        <input
          id={`note-${answerId}`}
          name="note"
          maxLength={600}
          placeholder="Note for the member (optional)"
          className="min-h-10 min-w-0 flex-1 rounded-full border border-line px-3.5 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        />
        <button type="submit" name="decision" value="publish" disabled={pending} className={buttonSolid}>
          Publish
        </button>
        <button type="submit" name="decision" value="remove" disabled={pending} className={buttonOutline}>
          Remove
        </button>
      </div>
      <p aria-live="polite" className="mt-2 text-[15px] empty:hidden">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : state.ok ? <span className="font-semibold text-ink">{state.ok}</span> : null}
      </p>
    </form>
  );
}
