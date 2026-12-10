"use client";
// Today's sticky header (title, centre search, the three tabs) and the three panels. Switching tabs is client
// only; inactive panels stay rendered but hidden, so what a member opened or typed in one survives a switch.
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

const TABS = [
  { id: "edition", label: "Today's edition" },
  { id: "day", label: "This day in Drupal" },
  { id: "live", label: "Live events" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function TodayTabs({ top, edition, day, live }: { top: ReactNode; edition: ReactNode; day: ReactNode; live: ReactNode }) {
  const [tab, setTab] = useState<TabId>("edition");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  // Arrow keys, Home and End move between tabs, as in the WAI-ARIA tabs pattern.
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = TABS.length - 1;
    const to = e.key === "ArrowRight" ? (i === last ? 0 : i + 1) : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (to === null) return;
    e.preventDefault();
    setTab(TABS[to].id);
    buttons.current[to]?.focus();
  };

  const panels: Record<TabId, ReactNode> = { edition, day, live };
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur-lg">
        {top}
        <div role="tablist" aria-label="Edition views" data-tour="tabs" className="flex">
          {TABS.map((t, i) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-controls={`panel-${t.id}`}
                aria-selected={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onKey(e, i)}
                className={`flex flex-1 justify-center text-[15px] hover:bg-wash ${on ? "font-bold text-ink" : "font-medium text-muted"}`}
              >
                <span className="relative flex min-h-[52px] items-center">
                  {t.label}
                  <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 rounded ${on ? "bg-accent" : "bg-transparent"}`} />
                </span>
              </button>
            );
          })}
        </div>
      </header>
      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={tab !== t.id}>
          {panels[t.id]}
        </div>
      ))}
    </>
  );
}
