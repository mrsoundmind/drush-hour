"use client";
// Small client controls on the article page: Share, the reply sort, "Show more replies", and the recent list.
import { Share2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";

export function ShareButton({ title, path }: { title: string; path: string }) {
  const [status, setStatus] = useState("");
  return (
    <span className="flex items-center gap-2">
      <span aria-live="polite" className="text-sm text-muted">
        {status}
      </span>
      <button
        type="button"
        onClick={async () => {
          const url = `${window.location.origin}${path}`;
          if (navigator.share) {
            try {
              await navigator.share({ title, url });
              return;
            } catch {
              // Cancelled, or not allowed here: copy the link instead.
            }
          }
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Link copied.");
          } catch {
            setStatus(url);
          }
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1.5 text-sm font-bold hover:bg-wash"
      >
        <Share2 aria-hidden className="h-4 w-4" />
        Share
      </button>
    </span>
  );
}

export function SortSelect({ value }: { value: "helpful" | "newest" }) {
  const router = useRouter();
  const path = usePathname();
  const id = useId();
  return (
    <span className="flex items-center gap-2 text-sm">
      <label htmlFor={id} className="text-muted">
        Sort replies
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          router.replace(`${path}${e.target.value === "newest" ? "?sort=newest" : ""}#discussion`, { scroll: false });
        }}
        className="rounded-full border border-line-strong bg-white px-3 py-1.5 font-semibold outline-none focus:border-accent"
      >
        <option value="helpful">Most helpful</option>
        <option value="newest">Newest</option>
      </select>
    </span>
  );
}

export function ShowMore({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return <>{children}</>;
  return (
    <button type="button" onClick={() => setOpen(true)} className="mx-auto mt-1 block rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-bold hover:bg-wash">
      Show {count} more {count === 1 ? "reply" : "replies"}
    </button>
  );
}

// Opening an article adds it to the browser's recent list (Today's "Recent posts" rail). Nothing leaves the browser.
export function RecentPost({ item }: { item: { id: string; title: string; meta: string; stats: string } }) {
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("dh.recent.posts");
      const cur = raw ? (JSON.parse(raw) as { opened?: { id: string }[]; cleared?: boolean }) : null;
      const was = Array.isArray(cur?.opened) ? cur.opened : [];
      const opened = [item, ...was.filter((p) => p && p.id !== item.id)].slice(0, 8);
      window.localStorage.setItem("dh.recent.posts", JSON.stringify({ opened, cleared: Boolean(cur?.cleared) }));
    } catch {
      // Storage blocked: the list is a convenience only.
    }
  }, [item]);
  return null;
}
