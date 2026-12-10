"use client";
// The four rubric tags (decision 6: a member may press any of the four on the same reply).
import { BookCheck, RefreshCw, Sparkles, ThumbsUp } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toggleTag } from "@/app/(site)/articles/[slug]/actions";
import type { ReplyTag } from "@/db/schema";

const TAGS: { key: ReplyTag; label: string; Icon: typeof ThumbsUp }[] = [
  { key: "helped", label: "Helped me", Icon: ThumbsUp },
  { key: "backed", label: "Backed up", Icon: BookCheck },
  { key: "new", label: "New to me", Icon: Sparkles },
  { key: "changed", label: "Changed my view", Icon: RefreshCw },
];

const base = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13.5px] font-semibold transition-colors disabled:cursor-not-allowed";
const off = "border-line text-muted hover:border-line-strong hover:text-ink";
const on = "border-accent-line bg-accent-soft text-accent-deep";

type State = { counts: Record<ReplyTag, number>; mine: ReplyTag[] };

// mode: "member" can tag; "own" sees counts on their own reply; "signedOut" sees the counts as text, no buttons
// (nothing that saves is shown signed out).
export function TagGroup({
  replyId,
  counts,
  mine,
  mode,
  label = "Tag this reply",
}: {
  replyId: number;
  counts: Record<ReplyTag, number>;
  mine: ReplyTag[];
  mode: "member" | "own" | "signedOut";
  label?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [state, setState] = useOptimistic<State, ReplyTag>({ counts, mine }, (s, tag) => {
    const has = s.mine.includes(tag);
    return {
      counts: { ...s.counts, [tag]: Math.max(0, s.counts[tag] + (has ? -1 : 1)) },
      mine: has ? s.mine.filter((t) => t !== tag) : [...s.mine, tag],
    };
  });

  if (mode === "signedOut") {
    const shown = TAGS.filter(({ key }) => counts[key] > 0);
    if (!shown.length) return null;
    return (
      <ul aria-label={`Tags on this ${label.endsWith("insight") ? "insight" : "reply"}`} className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        {shown.map(({ key, label: text, Icon }) => (
          <li key={key} className="inline-flex items-center gap-1">
            <Icon aria-hidden className="h-[15px] w-[15px]" strokeWidth={2} />
            {text} <span className="font-semibold text-ink tabular-nums">{counts[key]}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {TAGS.map(({ key, label: text, Icon }) => {
          const pressed = state.mine.includes(key);
          const n = state.counts[key];
          const inner = (
            <>
              <Icon aria-hidden className="h-[15px] w-[15px]" strokeWidth={2} />
              {text}
              {n > 0 ? <span className="tabular-nums">{n}</span> : null}
            </>
          );
          return (
            <button
              key={key}
              type="button"
              aria-pressed={pressed}
              disabled={mode === "own" || pending}
              title={mode === "own" ? "Tags are for other people's replies" : undefined}
              onClick={() =>
                start(async () => {
                  setError("");
                  setState(key);
                  const res = await toggleTag(replyId, key, !pressed);
                  if (res.error) setError(res.error);
                })
              }
              className={`${base} ${pressed ? on : off} ${mode === "own" ? "opacity-70" : ""}`}
            >
              {inner}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="text-sm font-semibold text-warn empty:hidden">
        {error}
      </p>
    </div>
  );
}
