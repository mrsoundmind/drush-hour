"use client";
// Profile sections as tabs (Receipts, Replies, Asks, Thank-you notes, In the news), and "Show all" lists.
// Links such as /people/priya-nair#receipt-12 open the right tab, show the row even when it sits past the
// first few, and scroll to it. Every panel is rendered on the server; the tabs only choose which one shows.
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
export function useHash() {
  return useSyncExternalStore(
    subscribe,
    () => decodeURIComponent(window.location.hash.slice(1)),
    () => "",
  );
}

export type ProfileTab = { id: string; label: string; count?: number; panel: ReactNode; prefixes?: string[] };

function tabForHash(tabs: ProfileTab[], hash: string) {
  if (!hash) return null;
  return tabs.find((t) => t.id === hash || (t.prefixes ?? []).some((p) => hash.startsWith(p)))?.id ?? null;
}

export function ProfileTabs({ tabs, label = "Profile sections" }: { tabs: ProfileTab[]; label?: string }) {
  const hash = useHash();
  // A pick holds until the address's #part changes, so a link to #receipt-12 still wins after a click.
  const [pick, setPick] = useState<{ tab: string; hash: string } | null>(null);
  const selected = (pick && pick.hash === hash ? pick.tab : null) ?? tabForHash(tabs, hash) ?? tabs[0].id;
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!hash || !tabForHash(tabs, hash)) return;
    // Wait a frame so the newly shown panel and any expanded list are in the page.
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(hash);
      el?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(raf);
  }, [hash, tabs]);

  const choose = (id: string, focus = false) => {
    setPick({ tab: id, hash });
    if (focus) refs.current[id]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const to = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(tabs[to].id, true);
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {tabs.map((t, i) => {
          const on = t.id === selected;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              id={`tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${t.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => choose(t.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={`relative shrink-0 px-3 py-3 text-[15px] font-bold whitespace-nowrap ${on ? "text-ink" : "text-muted hover:text-ink"}`}
            >
              {t.label}
              {typeof t.count === "number" ? <span className="ml-1.5 font-semibold text-muted">{t.count}</span> : null}
              <span aria-hidden className={`absolute inset-x-3 bottom-0 h-[3px] rounded-full ${on ? "bg-accent" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={t.id !== selected} tabIndex={0} className="px-5 py-4 focus-visible:outline-2 focus-visible:outline-accent">
          {t.panel}
        </div>
      ))}
    </div>
  );
}

// The first few rows, then "Show all {n} …". Opens by itself when the address points at a hidden row.
export function ShowMore({ items, ids, initial, moreLabel, className = "divide-y divide-line" }: { items: ReactNode[]; ids?: string[]; initial: number; moreLabel: string; className?: string }) {
  const hash = useHash();
  const [open, setOpen] = useState(false);
  const targetHidden = Boolean(hash && ids && ids.indexOf(hash) >= initial);
  const all = open || targetHidden || items.length <= initial;
  const firstNew = useRef<HTMLLIElement>(null);
  return (
    <>
      <ul className={className}>
        {items.map((item, i) =>
          all || i < initial ? (
            <li key={ids?.[i] ?? i} ref={i === initial ? firstNew : undefined} tabIndex={i === initial ? -1 : undefined} className="outline-none">
              {item}
            </li>
          ) : null,
        )}
      </ul>
      {!all ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() => firstNew.current?.focus());
          }}
          className="mt-3 text-[15px] font-bold text-accent-deep hover:underline"
        >
          {moreLabel}
        </button>
      ) : null}
    </>
  );
}
