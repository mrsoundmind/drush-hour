"use client";
// Settings, "Your RSS feed" (DS-03): a private link to the articles about what you follow, to paste into a feed
// reader. "Make a new link" stops the old one, for when it has been shared by mistake.
import { Check, Copy, RefreshCw, Rss } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { makeFeedLink, type FormState } from "@/app/(site)/settings/actions";
import { buttonOutline, buttonSolid } from "@/components/ui";

export function FeedLink({ url }: { url: string | null }) {
  const [state, make, pending] = useActionState<FormState>(makeFeedLink, {});
  // Remembered with the link it was for: a new link means the old "Copied" no longer applies.
  const [copy, setCopy] = useState<{ url: string; how: "copied" | "select" } | null>(null);
  const copied = copy && copy.url === url ? copy.how : "";
  const field = useRef<HTMLInputElement>(null);

  const copyLink = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopy({ url, how: "copied" });
    } catch {
      // No clipboard permission: select the link so the member can copy it themselves.
      field.current?.select();
      setCopy({ url, how: "select" });
    }
  };

  return (
    <div className="mt-3">
      {url ? (
        <>
          <label htmlFor="feed-url" className="block text-[15px] font-bold">
            Your feed link
          </label>
          <p id="feed-url-hint" className="text-sm text-muted">
            Private to you: anyone with it can read the list of articles about what you follow.
          </p>
          <input
            ref={field}
            id="feed-url"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            aria-describedby="feed-url-hint"
            className="mt-1 w-full rounded-lg border border-line-strong bg-wash px-3 py-2 font-mono text-[13px]"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={copyLink} className={buttonSolid}>
              {copied === "copied" ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}
              {copied === "copied" ? "Copied" : "Copy link"}
            </button>
            <form action={make}>
              <button type="submit" disabled={pending} className={buttonOutline}>
                <RefreshCw aria-hidden className="h-4 w-4" />
                {pending ? "Making…" : "Make a new link"}
              </button>
            </form>
          </div>
        </>
      ) : (
        <form action={make}>
          <button type="submit" disabled={pending} className={buttonSolid}>
            <Rss aria-hidden className="h-4 w-4" />
            {pending ? "Making…" : "Make my feed link"}
          </button>
        </form>
      )}
      <p role="status" aria-live="polite" className="mt-2 text-sm font-semibold text-accent-deep empty:hidden">
        {copied === "copied" ? "Copied the link." : copied === "select" ? "The link is selected. Copy it with your keyboard." : !pending ? (state.done ?? "") : ""}
      </p>
    </div>
  );
}
