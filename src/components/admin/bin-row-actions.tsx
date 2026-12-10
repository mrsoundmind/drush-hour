"use client";
// Restore, or Delete for good with the inline "This can't be undone." check.
import { useRef, useState, useTransition } from "react";
import { deleteForGood, restoreArticle } from "@/app/admin/actions";
import { toastFrom, useToast } from "./toast";

export function BinRowActions({ id, title }: { id: number; title: string }) {
  const { show } = useToast();
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const askRef = useRef<HTMLButtonElement>(null);

  if (asking) {
    return (
      <div role="group" aria-label={`Delete for good: ${title}`} className="flex shrink-0 flex-col items-end gap-1.5">
        <span className="text-[13.5px] font-semibold text-red-700">This can&apos;t be undone.</span>
        <span className="flex gap-1.5">
          <button
            type="button"
            autoFocus
            disabled={pending}
            onClick={() => {
              setAsking(false);
              requestAnimationFrame(() => askRef.current?.focus());
            }}
            className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-body hover:bg-wash"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => show(toastFrom(await deleteForGood(id))))}
            className="inline-flex min-h-11 items-center rounded-full bg-red-700 px-[18px] text-[14.5px] font-bold text-white hover:bg-red-800 disabled:opacity-60"
          >
            {pending ? "Deleting…" : "Delete for good"}
          </button>
        </span>
      </div>
    );
  }
  return (
    <div role="group" aria-label={`Actions for ${title}`} className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => show(toastFrom(await restoreArticle(id))))}
        className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-white px-4 text-[14.5px] font-semibold text-ink hover:bg-wash disabled:opacity-60"
      >
        {pending ? "Restoring…" : "Restore"}
      </button>
      <button
        ref={askRef}
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
      >
        Delete for good
      </button>
    </div>
  );
}
