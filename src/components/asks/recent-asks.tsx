"use client";
// "Recent asks": the questions this browser opened, kept only in this browser (dh.recent.asks), as on the board.
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

const KEY = "dh.recent.asks";
type Stored = { opened: number[]; cleared: boolean };
export type RecentSummary = { id: number; title: string; meta: string; stats: string };

const listeners = new Set<() => void>();
function read(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
function parse(raw: string): Stored {
  try {
    const v = raw ? (JSON.parse(raw) as Stored) : null;
    return v && Array.isArray(v.opened) ? { opened: v.opened.filter((x) => Number.isInteger(x)), cleared: Boolean(v.cleared) } : { opened: [], cleared: false };
  } catch {
    return { opened: [], cleared: false };
  }
}
function write(next: Stored) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
}

// Put on a question's page: remembers that it was opened.
export function RememberAsk({ id }: { id: number }) {
  useEffect(() => {
    const cur = parse(read());
    write({ opened: [id, ...cur.opened.filter((x) => x !== id)].slice(0, 8), cleared: cur.cleared });
  }, [id]);
  return null;
}

export function RecentAsks({ summaries }: { summaries: RecentSummary[] }) {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const { opened } = parse(raw);
  const seen = opened.map((id) => summaries.find((s) => s.id === id)).filter((s): s is RecentSummary => Boolean(s)).slice(0, 5);
  return (
    <section aria-labelledby="h-recent" className="rounded-2xl border border-line bg-white px-5 py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="h-recent" className="text-lg font-extrabold">
          Recent asks
        </h2>
        {seen.length ? (
          <button type="button" onClick={() => write({ opened: [], cleared: true })} className="text-sm font-bold text-accent hover:underline">
            Clear
          </button>
        ) : null}
      </div>
      {seen.length ? (
        <ul className="mt-2 divide-y divide-line">
          {seen.map((s) => (
            <li key={s.id}>
              <Link href={`/asks/${s.id}`} className="block py-2.5 hover:bg-wash">
                <span className="block text-[13px] text-muted">{s.meta}</span>
                <span className="block text-[15px] font-bold text-ink">{s.title}</span>
                <span className="block text-[13px] text-muted">{s.stats}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] text-muted">Questions you open show up here.</p>
      )}
    </section>
  );
}
