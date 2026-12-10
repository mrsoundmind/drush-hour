"use client";
// "Show that I'm here". The label says the state; aria-pressed says it to screen readers too.
import { useOptimistic, useState, useTransition } from "react";
import { Users } from "lucide-react";
import { setPresence } from "@/app/(site)/live/[event]/actions";

export function PresenceButton({ eventId, here }: { eventId: number; here: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(here);
  const [error, setError] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-line pt-3">
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError("");
            setOn(!on);
            const r = await setPresence(eventId, !on);
            if (r.error) setError(r.error);
          })
        }
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-bold disabled:opacity-70 ${
          on ? "border-accent-line bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"
        }`}
      >
        <Users aria-hidden className="h-[18px] w-[18px]" />
        {on ? "You're shown as here" : "Show that I'm here"}
      </button>
      <p className="min-w-[220px] flex-1 text-[13.5px] leading-snug text-muted" aria-live="polite">
        {error ? (
          <span className="font-semibold text-warn">{error}</span>
        ) : on ? (
          "Press again to stop. Your name leaves the list straight away."
        ) : (
          "Only people who choose to are listed. You can stop at any time."
        )}
      </p>
    </div>
  );
}
