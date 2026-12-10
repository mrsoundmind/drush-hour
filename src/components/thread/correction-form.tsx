"use client";
// "Propose a correction" (decision 10: not designed, so the simplest sensible form). Editors decide on the Desk.
import { PencilLine } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { proposeCorrection, type FormState } from "@/app/(site)/articles/[slug]/actions";
import { buttonOutline, buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";
import { SignInLink } from "../report/sign-in-link";

const field = "mt-1 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] outline-none placeholder:text-faint focus:border-accent";
const opener = "mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-bold hover:bg-wash";

export function CorrectionForm({ storyId, signedIn }: { storyId: number; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(proposeCorrection, {});
  const id = useId();
  // Close the form once a proposal is saved (adjusting state during render, not in an effect).
  const [handled, setHandled] = useState<number | undefined>(undefined);
  if (state.ok && state.at !== handled) {
    setHandled(state.at);
    setOpen(false);
  }

  if (!signedIn)
    return (
      <p className="mt-4 text-sm text-muted">
        Spotted a mistake? <SignInLink>Sign in to propose a correction</SignInLink>
      </p>
    );

  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={`${id}-form`} onClick={() => setOpen((o) => !o)} className={opener}>
        <PencilLine aria-hidden className="h-4 w-4" />
        Propose a correction
      </button>
      <p aria-live="polite" className="mt-2 text-sm empty:hidden">
        {!open && state.ok ? <span className="font-semibold text-ink">{state.ok}</span> : null}
      </p>
      {open ? (
        <form id={`${id}-form`} action={action} onSubmit={submitWithoutReset(action)} className="mt-3 space-y-3">
          <input type="hidden" name="storyId" value={storyId} />
          <label className="block">
            <span className="text-sm font-bold">What is wrong, and what should it say?</span>
            <textarea name="text" required rows={3} maxLength={1000} className={field} />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Headline if accepted</span>
            <span className="block text-sm text-muted">Only if the headline is wrong.</span>
            <input name="proposedTitle" maxLength={160} className={field} />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Source</span>
            <span className="block text-sm text-muted">What shows it, such as release notes.</span>
            <input name="sourceLabel" maxLength={160} className={field} />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Link to the source</span>
            <input name="sourceUrl" type="url" inputMode="url" placeholder="https://" maxLength={500} className={field} />
          </label>
          <p className="text-sm text-muted">An editor checks it against the source. Accepted corrections are logged on the article and earn you Standing.</p>
          <p aria-live="polite" className="text-sm empty:hidden">
            {state.error ? <span className="font-semibold text-warn">{state.error}</span> : null}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={buttonOutline}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={buttonSolid}>
              {pending ? "Sending…" : "Send to the editors"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
