"use client";
// "Running an event?": the organiser sends the published programme to the editors, who open a room for each day.
import { useActionState, useId } from "react";
import { sendProgramme, type ProgrammeState } from "@/app/(site)/live/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonSolid } from "@/components/ui";

const field = "mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]";

// Signed-in members only: the page shows a sign-in line instead when signed out.
export function SendProgrammeForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<ProgrammeState, FormData>(sendProgramme, {});
  const uid = useId();
  if (state.done)
    return (
      <p role="status" className="mt-3 text-[15px] font-semibold text-accent-deep">
        {state.done}
      </p>
    );
  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="mt-3 space-y-3" noValidate>
      <div>
        <label htmlFor={`${uid}-name`} className="block text-sm font-bold">
          Event name
        </label>
        <input id={`${uid}-name`} name="eventName" required minLength={2} maxLength={120} className={field} />
      </div>
      <div>
        <label htmlFor={`${uid}-url`} className="block text-sm font-bold">
          Link to the published programme
        </label>
        <input id={`${uid}-url`} name="programmeUrl" type="url" inputMode="url" required placeholder="https://" maxLength={500} className={field} />
      </div>
      <div>
        <label htmlFor={`${uid}-dates`} className="block text-sm font-bold">
          Dates <span className="font-medium text-muted">(optional)</span>
        </label>
        <input id={`${uid}-dates`} name="dates" maxLength={80} placeholder="3 to 5 June 2027" className={field} />
      </div>
      <p className="text-sm text-muted">The editors will reply to {email}.</p>
      <div>
        <label htmlFor={`${uid}-note`} className="block text-sm font-bold">
          Anything the editors should know <span className="font-medium text-muted">(optional)</span>
        </label>
        <textarea id={`${uid}-note`} name="note" rows={2} maxLength={1000} className={field} />
      </div>
      {/* Left empty by people; hidden from sight and from screen readers. */}
      <div aria-hidden className="hidden">
        <label htmlFor={`${uid}-website`}>Website</label>
        <input id={`${uid}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <p role="alert" className="text-sm font-semibold text-warn empty:hidden">
        {state.error}
      </p>
      <button type="submit" disabled={pending} className={buttonSolid}>
        {pending ? "Sending…" : "Send the programme"}
      </button>
    </form>
  );
}
