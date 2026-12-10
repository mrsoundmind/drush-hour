"use client";
// "Why should it be looked at again?": the appeal form on /appeals/new. Members only.
import { useActionState, useEffect, useId, useRef } from "react";
import { sendAppeal, type AppealState } from "@/app/(site)/appeals/actions";
import { buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";

export function AppealForm({ t, id }: { t: "reply" | "ask" | "answer" | "role"; id: number }) {
  const [state, action, pending] = useActionState<AppealState, FormData>(sendAppeal, {});
  const ids = { text: useId(), hint: useId() };
  const error = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.error) error.current?.focus();
  }, [state.error, state.at]);
  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-5">
      <input type="hidden" name="t" value={t} />
      <input type="hidden" name="id" value={id} />
      <label htmlFor={ids.text} className="block text-sm font-bold">
        Why should it be looked at again?
      </label>
      <span id={ids.hint} className="mt-0.5 block text-sm text-muted">
        Say what the first decision missed: context, a source, or why it does not break the rule. Another editor reads it.
      </span>
      <textarea
        id={ids.text}
        name="text"
        rows={6}
        required
        minLength={20}
        maxLength={2000}
        aria-describedby={ids.hint}
        className="mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-accent"
      />
      <p ref={error} tabIndex={-1} aria-live="polite" className="mt-2 text-[15px] empty:hidden focus:outline-none">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
      </p>
      <button type="submit" disabled={pending} className={`${buttonSolid} mt-3`}>
        {pending ? "Sending…" : "Send the appeal"}
      </button>
    </form>
  );
}
