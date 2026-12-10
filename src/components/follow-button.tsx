"use client";
import { useOptimistic, useTransition } from "react";
import { setFollow } from "@/app/actions";

// MD-01. The label says what pressing it will do; aria-pressed says the current state.
export function FollowButton({ subjectId, name, followed }: { subjectId: number; name: string; followed: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(followed);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${on ? "Following" : "Follow"} ${name}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setOn(!on);
          await setFollow(subjectId, !on);
        })
      }
      className={`min-w-[104px] rounded-full px-4 py-1.5 text-sm font-bold disabled:opacity-60 ${
        on ? "border border-line-strong bg-white text-ink hover:bg-wash" : "bg-ink text-white hover:bg-body"
      }`}
    >
      {on ? "Following" : "Follow"}
    </button>
  );
}
