"use client";
// Shares a page with the browser's share sheet, or copies its link where there is none.
import { Share2 } from "lucide-react";
import { useState } from "react";
import { buttonOutline } from "@/components/ui";

export function ShareButton({ path, title, className = "" }: { path: string; title: string; className?: string }) {
  const [note, setNote] = useState("");
  return (
    <span className={`flex items-center gap-2 ${className}`}>
      <span aria-live="polite" className="text-sm text-muted">
        {note}
      </span>
      <button
        type="button"
        onClick={async () => {
          const url = new URL(path, window.location.origin).toString();
          try {
            if (navigator.share) {
              await navigator.share({ title, url });
              return;
            }
            await navigator.clipboard.writeText(url);
            setNote("Link copied.");
          } catch {
            // Cancelled, or the browser refused.
          }
        }}
        className={`${buttonOutline} min-h-11`}
      >
        <Share2 aria-hidden className="h-4 w-4" />
        Share
      </button>
    </span>
  );
}
