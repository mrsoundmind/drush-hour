"use client";
// The /report page form: any page by its link, here or elsewhere, including illegal content. Members only.
import { useActionState, useEffect, useId, useRef } from "react";
import { sendReport, type ReportState } from "@/app/(site)/report/actions";
import { NOTE_MAX, REPORT_REASONS } from "./reasons";
import { buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";

const field = "mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-accent";

export function ReportPageForm({ url }: { url: string }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(sendReport, {});
  const ids = { url: useId(), urlHint: useId(), note: useId() };
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.error || state.ok) status.current?.focus();
  }, [state.error, state.ok, state.at]);

  if (state.ok)
    return (
      <div className="mt-4">
        <p ref={status} tabIndex={-1} role="status" className="rounded-xl border border-accent-line bg-accent-soft px-4 py-3 text-[15px] font-semibold text-accent-deep focus:outline-none">
          {state.ok} You will find the outcome in your notifications.
        </p>
        <a href="/report" className="mt-3 inline-block text-sm font-semibold text-accent hover:underline">
          Report something else
        </a>
      </div>
    );

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-4 space-y-4">
      <input type="hidden" name="kind" value="url" />
      <div>
        <label htmlFor={ids.url} className="block text-sm font-bold">
          Link to the page
        </label>
        <input id={ids.url} name="url" type="text" inputMode="url" required maxLength={2000} defaultValue={url} aria-describedby={ids.urlHint} className={field} />
        <span id={ids.urlHint} className="mt-1 block text-sm text-muted">
          A page on Drush Hour (starting with /) or anywhere else (starting with https://).
        </span>
      </div>
      <fieldset>
        <legend className="text-sm font-bold">What is wrong with it?</legend>
        <div className="mt-2 space-y-1.5">
          {REPORT_REASONS.map((r) => (
            <label
              key={r.value}
              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3 py-2 text-[15px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
            >
              <input type="radio" name="reason" value={r.value} required className="accent-[#4F46E5]" />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={ids.note} className="block text-sm font-bold">
          What should the editor know? <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea id={ids.note} name="note" rows={4} maxLength={NOTE_MAX} className={field} />
      </div>
      <p ref={status} tabIndex={-1} aria-live="polite" className="text-[15px] empty:hidden focus:outline-none">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
      </p>
      <button type="submit" disabled={pending} className={buttonSolid}>
        {pending ? "Sending…" : "Send report"}
      </button>
    </form>
  );
}
