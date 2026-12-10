"use client";
// "Follow [event]" on the Live events tab, for the next event's room.
import { useOptimistic, useTransition } from "react";
import { setFollow } from "@/app/actions";

export function EventFollow({ subjectId, name, followed }: { subjectId: number; name: string; followed: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(followed);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={on}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setOn(!on);
            await setFollow(subjectId, !on);
          })
        }
        className={`min-h-11 min-w-[120px] rounded-full border px-4 text-sm font-bold disabled:opacity-60 ${
          on ? "border-accent-line bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"
        }`}
      >
        {on ? "Following" : `Follow ${name}`}
      </button>
      <span aria-live="polite" className="text-[13.5px] text-muted">
        {on ? "You will hear when its room opens. Press again to stop." : "You hear when its room opens."}
      </span>
    </div>
  );
}
