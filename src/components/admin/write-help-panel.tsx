"use client";
// Writing help from Claude, beside the Write and Edit form. Suggestions only: "Use this" fills a field,
// the editor still saves, and nothing is ever applied or saved by Claude.
import { Bot, Check, CircleAlert, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { HelpKind, HelpResult } from "@/lib/admin/write-help";
import { useDraft, type DraftFields } from "./article-draft";

type Item = { id: number; r: HelpResult };
type Problem = { error: string; link?: string };

const PART_FIELD = { headline: "title", summary: "summary", text: "body" } as const;
const FIELD_NAME: Record<keyof DraftFields, string> = { title: "Headline", summary: "Summary", body: "Article text", sourceUrl: "Source link" };

const actBtn =
  "inline-flex min-h-10 w-full items-center justify-start gap-2 rounded-xl border border-line bg-white px-3 text-left text-[14px] font-semibold text-ink hover:border-accent-line hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50";
const smallSolid = "inline-flex min-h-9 items-center gap-1.5 rounded-full bg-accent px-3 text-[13.5px] font-bold text-white hover:bg-accent-deep";
const smallGhost = "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold text-body hover:bg-wash";

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the source";
  }
}

export function WriteHelpPanel() {
  const { fields, set } = useDraft();
  const ids = useId();
  const [pending, setPending] = useState<HelpKind | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [ask, setAsk] = useState("");
  const [said, setSaid] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const seq = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function run(kind: HelpKind) {
    if (pending) return;
    setProblem(null);
    setSaid("");
    const controller = new AbortController();
    abortRef.current = controller;
    setPending(kind);
    try {
      const res = await fetch("/admin/write/help", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, ...fields, instruction: kind === "ask" ? ask : undefined }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: HelpResult; error?: string; link?: string } | null;
      if (!res.ok || !data?.ok || !data.result) {
        setProblem({ error: data?.error ?? "Claude could not answer just now. Try again.", link: data?.link });
      } else {
        const result = data.result;
        setItems((list) => [{ id: ++seq.current, r: result }, ...list.filter((x) => x.r.kind !== result.kind)]);
        setSaid("Claude's suggestion is ready below.");
        if (kind === "ask") setAsk("");
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") setSaid("Stopped. Nothing was changed.");
      else setProblem({ error: "Claude could not be reached. Check your connection and try again." });
    } finally {
      setPending(null);
      abortRef.current = null;
    }
  }

  const drop = (id: number) => setItems((list) => list.filter((x) => x.id !== id));
  const apply = (id: number, key: keyof DraftFields, value: string) => {
    set(key, value);
    drop(id);
    setSaid(`${FIELD_NAME[key]} filled in. It is kept only when you save the article.`);
  };

  const busy = pending !== null;
  const label = (kind: HelpKind, text: string) => (pending === kind ? "Claude is writing…" : text);

  return (
    <section aria-labelledby={`${ids}-h`} className="rounded-2xl border border-line bg-white px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent-deep">
          <Bot className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id={`${ids}-h`} className="text-lg leading-tight font-extrabold tracking-tight">
            Writing help
          </h2>
          <p className="text-[13px] text-muted">From Claude. Suggestions only.</p>
        </div>
      </div>
      <p className="mt-2 text-[13px] leading-snug text-muted">Nothing changes until you press Use this, and nothing is saved until you save the article.</p>

      <div className="mt-3 grid gap-1.5">
        <button type="button" className={actBtn} disabled={busy} onClick={() => run("headlines")}>
          {label("headlines", "Suggest headlines")}
        </button>
        <button type="button" className={actBtn} disabled={busy} onClick={() => run("summary")}>
          {label("summary", "Write the summary")}
        </button>
        <button type="button" className={actBtn} disabled={busy} onClick={() => run("style")}>
          {label("style", "Edit for house style")}
        </button>
        <button type="button" className={actBtn} disabled={busy} onClick={() => run("check")}>
          {label("check", "Check against the source")}
        </button>
      </div>

      <form
        className="mt-3 flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          run("ask");
        }}
      >
        <label htmlFor={`${ids}-ask`} className="text-[12.5px] font-bold tracking-[0.05em] text-muted uppercase">
          Ask Claude to…
        </label>
        <textarea
          id={`${ids}-ask`}
          rows={2}
          maxLength={600}
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              run("ask");
            }
          }}
          placeholder="For example: shorten the second paragraph"
          className="w-full resize-y rounded-xl border border-line-strong px-3 py-2 text-[14.5px] outline-none focus:border-accent"
        />
        <button type="submit" disabled={busy || !ask.trim()} className={`${smallSolid} self-start disabled:cursor-not-allowed disabled:opacity-50`}>
          {pending === "ask" ? "Claude is writing…" : "Ask"}
        </button>
      </form>

      <div role="status" aria-live="polite" className="mt-3 text-[13.5px] empty:mt-0">
        {pending ? (
          <span className="flex items-center justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 font-semibold text-accent-deep">
            <span className="flex items-center gap-2">
              <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-accent" />
              Claude is writing…
            </span>
            <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-white px-2.5 text-[13px] font-semibold text-ink hover:bg-wash">
              <Square aria-hidden className="h-3 w-3" />
              Stop
            </button>
          </span>
        ) : said ? (
          <span className="text-muted">{said}</span>
        ) : null}
      </div>

      <div role="alert">
        {problem ? (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13.5px] font-semibold text-red-800">
            <CircleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {problem.error}{" "}
              {problem.link ? (
                <Link href={problem.link} className="underline">
                  {problem.link === "/admin/claude" ? "Open the Claude tab" : "Sign in"}
                </Link>
              ) : null}
            </span>
          </p>
        ) : null}
      </div>

      {items.length ? (
        <ul aria-label="Claude's suggestions" className="mt-3 space-y-3">
          {items.map(({ id, r }) => (
            <li key={id}>
              <Suggestion r={r} onDismiss={() => drop(id)} onUse={(key, value) => apply(id, key, value)} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Card({ title, children, onDismiss }: { title: string; children: ReactNode; onDismiss: () => void }) {
  return (
    <div className="rounded-xl border border-accent-line bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="text-[13px] font-bold tracking-[0.04em] text-accent-deep uppercase">{title}</h3>
        <button type="button" onClick={onDismiss} className={smallGhost} aria-label={`Dismiss: ${title}`}>
          <X aria-hidden className="h-3.5 w-3.5" />
          Dismiss
        </button>
      </div>
      <div className="space-y-2 px-3 py-2.5 text-[14px] leading-snug text-ink">{children}</div>
    </div>
  );
}

function UseButton({ onClick, what }: { onClick: () => void; what: string }) {
  return (
    <button type="button" onClick={onClick} className={smallSolid} aria-label={`Use this ${what}`}>
      <Check aria-hidden className="h-3.5 w-3.5" />
      Use this
    </button>
  );
}

function Suggestion({ r, onDismiss, onUse }: { r: HelpResult; onDismiss: () => void; onUse: (key: keyof DraftFields, value: string) => void }) {
  switch (r.kind) {
    case "headlines":
      return (
        <Card title="Headlines" onDismiss={onDismiss}>
          <ol className="space-y-2.5">
            {r.headlines.map((h, i) => (
              <li key={i} className="space-y-1.5">
                <p className="font-semibold">{h}</p>
                <UseButton what="headline" onClick={() => onUse("title", h)} />
              </li>
            ))}
          </ol>
        </Card>
      );
    case "summary":
      return (
        <Card title="Summary" onDismiss={onDismiss}>
          <p>{r.summary}</p>
          <UseButton what="summary" onClick={() => onUse("summary", r.summary)} />
        </Card>
      );
    case "style":
      return (
        <Card title="House style edit" onDismiss={onDismiss}>
          {r.changes.length ? (
            <ul className="list-disc space-y-1 pl-4 text-[13.5px] text-body">
              {r.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="text-body">No changes needed.</p>
          )}
          <details>
            <summary className="cursor-pointer text-[13.5px] font-semibold text-accent-deep">Read the revised text</summary>
            <div className="mt-2 max-h-72 overflow-y-auto rounded-lg bg-wash p-2.5 text-[13.5px] whitespace-pre-wrap">{r.text}</div>
          </details>
          <UseButton what="article text" onClick={() => onUse("body", r.text)} />
        </Card>
      );
    case "check":
      return (
        <Card title={`Checked against ${host(r.sourceUrl)}`} onDismiss={onDismiss}>
          {r.unsupported.length ? (
            <>
              <p className="text-body">
                {r.unsupported.length === 1 ? "One claim" : `${r.unsupported.length} claims`} in the draft {r.unsupported.length === 1 ? "is" : "are"} not supported by the source:
              </p>
              <ul className="space-y-2">
                {r.unsupported.map((u, i) => (
                  <li key={i} className="rounded-lg bg-warn-soft px-2.5 py-2">
                    <p className="font-semibold">&ldquo;{u.claim}&rdquo;</p>
                    <p className="mt-0.5 text-[13.5px] text-body">{u.note}</p>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-body">Claude found no claim that the source does not support. Read it against the source yourself before you publish.</p>
          )}
        </Card>
      );
    case "ask": {
      const key = r.part === "none" ? null : PART_FIELD[r.part];
      return (
        <Card title={key ? `Suggested ${FIELD_NAME[key].toLowerCase()}` : "Claude's answer"} onDismiss={onDismiss}>
          {key ? <div className="max-h-72 overflow-y-auto rounded-lg bg-wash p-2.5 text-[13.5px] whitespace-pre-wrap">{r.text}</div> : null}
          {r.note ? <p className="text-[13.5px] text-body">{r.note}</p> : null}
          {key ? <UseButton what={FIELD_NAME[key].toLowerCase()} onClick={() => onUse(key, r.text)} /> : null}
        </Card>
      );
    }
  }
}
