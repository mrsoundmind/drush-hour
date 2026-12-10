"use client";
// The small grey buttons under a question: Save and Share.
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { Bookmark, Share2 } from "lucide-react";
import { toggleSave } from "@/app/(site)/asks/actions";

export const chip =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-gap px-3 text-[13.5px] font-semibold text-body hover:bg-line disabled:opacity-60";

export function SaveButton({ askId, saved, signedIn, next }: { askId: number; saved: boolean; signedIn: boolean; next: string }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useOptimistic(saved);
  if (!signedIn)
    return (
      <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={chip}>
        <Bookmark aria-hidden className="h-4 w-4" />
        Save
      </Link>
    );
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setOn(!on);
          await toggleSave(askId, !on);
        })
      }
      className={`${chip} ${on ? "text-accent-deep" : ""}`}
    >
      <Bookmark aria-hidden className="h-4 w-4" fill={on ? "currentColor" : "none"} />
      {on ? "Saved" : "Save"}
    </button>
  );
}

// Shares the question's address: the system share sheet where there is one, else the clipboard.
export function ShareButton({ path, title }: { path: string; title: string }) {
  const [msg, setMsg] = useState("");
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMsg("Link copied");
    } catch {
      setMsg("");
    }
    window.setTimeout(() => setMsg(""), 3000);
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={share} className={chip}>
        <Share2 aria-hidden className="h-4 w-4" />
        Share
      </button>
      <span role="status" className="text-sm font-semibold text-accent-deep empty:hidden">
        {msg}
      </span>
    </span>
  );
}
