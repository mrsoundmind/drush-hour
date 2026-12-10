"use client";
import { useTransition } from "react";
import { setStoryStatus } from "@/app/actions";

export function StoryStatusButton({ id, to, label }: { id: number; to: "ready" | "published"; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setStoryStatus(id, to))}
      className="rounded-full border border-line-strong px-3 py-1 text-sm font-bold hover:bg-wash disabled:opacity-60"
    >
      {label}
    </button>
  );
}
