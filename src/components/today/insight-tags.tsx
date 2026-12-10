"use client";
// The four tags under a Top insight (decision 6: a member may press any of them on the same reply).
// The count changes at once, with a short pop; the server's count follows.
import { useOptimistic, useRef, useState, useTransition } from "react";
import { tagInsight } from "@/app/welcome/actions";
import type { ReplyTag } from "@/db/schema";
import { TAGS } from "./tags";

type Counts = Record<ReplyTag, number>;
type State = { counts: Counts; mine: ReplyTag[] };

function pop(el: HTMLElement | null) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 360, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" });
}

export function InsightTags({ replyId, counts, mine, canTag }: { replyId: number; counts: Counts; mine: ReplyTag[]; canTag: boolean }) {
  const [state, apply] = useOptimistic<State, { tag: ReplyTag; on: boolean }>({ counts, mine }, (s, { tag, on }) => ({
    counts: { ...s.counts, [tag]: Math.max(0, s.counts[tag] + (on ? 1 : -1)) },
    mine: on ? [...s.mine, tag] : s.mine.filter((t) => t !== tag),
  }));
  const [error, setError] = useState("");
  const [, start] = useTransition();
  const icons = useRef<Partial<Record<ReplyTag, HTMLSpanElement | null>>>({});

  if (!canTag) {
    const shown = TAGS.filter((t) => counts[t.tag] > 0);
    if (shown.length === 0) return null;
    return (
      <ul aria-label="Tags on this insight" className="-mx-2.5 flex flex-wrap gap-1 border-t border-line pt-0.5">
        {shown.map(({ tag, label, Icon }) => (
          <li key={tag} className="flex min-h-11 items-center gap-1.5 px-2.5 text-sm font-semibold text-muted">
            <Icon aria-hidden className="h-[18px] w-[18px]" />
            {label}
            <span className="font-bold">{counts[tag]}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <div role="group" aria-label="Tag this insight" className="-mx-2.5 flex justify-between gap-1 border-t border-line pt-0.5">
        {TAGS.map(({ tag, label, Icon }) => {
          const on = state.mine.includes(tag);
          const n = state.counts[tag];
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setError("");
                if (!on) pop(icons.current[tag] ?? null);
                start(async () => {
                  apply({ tag, on: !on });
                  const r = await tagInsight(replyId, tag, !on);
                  if (r.error) setError(r.error);
                });
              }}
              className={`flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold hover:bg-wash ${on ? "text-accent-deep" : "text-muted"}`}
            >
              <span
                ref={(el) => {
                  icons.current[tag] = el;
                }}
                className="inline-flex"
              >
                <Icon aria-hidden className="h-[18px] w-[18px]" fill={on ? "var(--color-accent-soft)" : "none"} />
              </span>
              {label}
              {n > 0 ? <span className="font-bold">{n}</span> : null}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="text-sm font-semibold text-warn empty:hidden">
        {error}
      </p>
    </>
  );
}
