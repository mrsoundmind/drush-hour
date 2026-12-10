"use client";
// A live session's own thread: the composer, reply rows with the four tags, one level of nesting,
// held replies (decision 9), Copy link and Report. Report opens the shared report dialog (src/components/report),
// which works signed out too. Built for the live room only.
import Link from "next/link";
import { useActionState, useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { Ellipsis, Glasses, LifeBuoy, Link2, Receipt, Sprout, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReplyTag } from "@/db/schema";
import { postSessionReply, toggleSessionTag, type ReplyState } from "@/app/(site)/live/[event]/actions";
import { ReportDialog } from "@/components/report/report-button";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { Avatar, PersonName, Tick } from "./bits";
import { TAG_LABELS } from "./constants";

export type ThreadReply = {
  id: number;
  parentId: number | null;
  body: string;
  status: "held" | "published" | "sent_back" | "removed";
  reviewNote: string | null;
  ago: string;
  author: { id: string; name: string; slug: string | null; line: string; tick: string | null };
  counts: Record<ReplyTag, number>;
  mine: ReplyTag[];
  isOwn: boolean;
  children: ThreadReply[];
};

export type ThreadContext = {
  eventSlug: string;
  sessionId: number;
  // Signed in, and the thread has opened.
  signedIn: boolean;
  canPost: boolean;
  viewerName: string | null;
  signInHref: string;
};

const TAG_ICONS: Record<ReplyTag, LucideIcon> = { helped: LifeBuoy, backed: Receipt, new: Sprout, changed: Glasses };

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------

export function ThreadComposer({
  ctx,
  parentId,
  label,
  placeholder,
  autoFocus = false,
  onCancel,
}: {
  ctx: ThreadContext;
  parentId?: number;
  label: string;
  placeholder: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState<ReplyState, FormData>(postSessionReply, {});
  const form = useRef<HTMLFormElement>(null);
  const fieldId = useId();
  const statusId = useId();

  // Clear the box once a reply is in; keep what was typed when something went wrong.
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state.ok, state.at]);

  if (!ctx.signedIn) {
    return (
      <p className="border-t border-line pt-3.5 text-[15px] text-body">
        <Link href={ctx.signInHref} className="font-bold text-accent hover:underline">
          Sign in to reply
        </Link>{" "}
        or to tag a reply in this session&apos;s thread.
      </p>
    );
  }
  return (
    <form ref={form} action={action} onSubmit={submitWithoutReset(action)} className={parentId ? "mt-2" : "border-t border-line pt-3.5"}>
      <input type="hidden" name="sessionId" value={ctx.sessionId} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <div className="flex gap-3">
        {parentId ? null : <Avatar name={ctx.viewerName ?? "?"} me />}
        <label htmlFor={fieldId} className="sr-only">
          {label}
        </label>
        <input
          id={fieldId}
          name="body"
          type="text"
          required
          minLength={2}
          maxLength={2000}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-describedby={statusId}
          aria-invalid={state.error ? true : undefined}
          onKeyDown={(e) => {
            if (e.key === "Escape" && onCancel) onCancel();
          }}
          className="min-h-11 min-w-0 flex-1 rounded-full border border-line-strong bg-white px-4 text-[15px] placeholder:text-faint"
        />
        <button type="submit" disabled={pending} className="min-h-11 shrink-0 rounded-full bg-accent px-[18px] text-sm font-bold text-white hover:bg-accent-deep disabled:opacity-60">
          {pending ? "Posting…" : "Post"}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-muted hover:bg-wash">
            Cancel
          </button>
        ) : null}
      </div>
      <p id={statusId} aria-live="polite" className={`text-sm ${state.error || state.ok ? "mt-1.5" : ""} ${parentId ? "" : "pl-12"}`}>
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : state.ok ? <span className="text-body">{state.ok}</span> : null}
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

export function ReplyList({ replies, ctx }: { replies: ThreadReply[]; ctx: ThreadContext }) {
  if (replies.length === 0) return null;
  return (
    <div className="divide-y divide-line">
      {replies.map((r) => (
        <div key={r.id} className="py-3 first:pt-1">
          <ReplyItem reply={r} ctx={ctx} depth={0} />
        </div>
      ))}
    </div>
  );
}

function ReplyItem({ reply, ctx, depth }: { reply: ThreadReply; ctx: ThreadContext; depth: 0 | 1 }) {
  const [answering, setAnswering] = useState(false);
  const [notice, setNotice] = useState("");
  const [round, setRound] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const live = reply.status === "published";
  return (
    <article id={`reply-${reply.id}`} aria-label={`Reply from ${reply.author.name}`} className="flex scroll-mt-28 gap-3">
      <Avatar name={reply.author.name} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5 text-[15px] font-bold">
              <PersonName name={reply.author.name} slug={reply.author.slug} />
              {reply.author.tick ? <Tick title={reply.author.tick} /> : null}
            </span>
            <span className="block text-[13.5px] text-muted">
              {reply.author.line ? `${reply.author.line} · ` : null}
              {reply.ago}
            </span>
          </div>
          {live ? (
            <ReplyMenu
              replyId={reply.id}
              ctx={ctx}
              onReport={() => {
                setNotice("");
                dialog.current?.showModal();
              }}
              onNotice={setNotice}
            />
          ) : null}
        </div>

        {reply.status === "held" ? (
          <p className="mt-1.5 rounded-lg bg-wash px-3 py-2 text-[13.5px] text-body">
            <span className="font-bold text-ink">Held for review.</span> Only you can see it for now. As a new member, your first three
            replies wait for an editor.
          </p>
        ) : reply.status === "sent_back" ? (
          <p className="mt-1.5 rounded-lg bg-warn-soft px-3 py-2 text-[13.5px] text-warn">
            <span className="font-bold">Sent back by an editor.</span> Only you can see it.{reply.reviewNote ? ` Their note: ${reply.reviewNote}` : ""}
          </p>
        ) : null}

        <p className="mt-1.5 text-[15px] leading-relaxed break-words whitespace-pre-line">{reply.body}</p>

        {live ? (
          <div className="-ml-[7px] flex flex-wrap items-center gap-x-2">
            <TagBar reply={reply} ctx={ctx} onNotice={setNotice} />
            {depth === 0 && ctx.canPost ? (
              <button
                type="button"
                aria-expanded={answering}
                onClick={() => setAnswering((v) => !v)}
                className="ml-auto min-h-11 rounded-full px-2.5 text-[13px] font-bold text-muted hover:bg-wash"
              >
                Reply
              </button>
            ) : null}
          </div>
        ) : null}

        <p aria-live="polite" className="text-sm text-body">
          {notice}
        </p>
        {live && ctx.signedIn ? (
          <ReportDialog
            key={round}
            ref={dialog}
            target={{ kind: "reply", id: reply.id }}
            title={`Report this reply from ${reply.author.name}`}
            onClosed={(sent) => {
              if (sent) {
                setNotice("Reported. An editor will look at it.");
                setRound((r) => r + 1);
              }
            }}
          />
        ) : null}
        {answering ? (
          <ThreadComposer
            ctx={ctx}
            parentId={reply.id}
            label={`Reply to ${reply.author.name}`}
            placeholder={`Reply to ${reply.author.name}`}
            autoFocus
            onCancel={() => setAnswering(false)}
          />
        ) : null}
        {reply.children.length ? (
          <div className="mt-2 space-y-3 border-l-2 border-line pl-4">
            {reply.children.map((c) => (
              <ReplyItem key={c.id} reply={c} ctx={ctx} depth={1} />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// The four tags. A member may press any of them on the same reply (decision 6), but not on their own.
// ---------------------------------------------------------------------------

function TagBar({ reply, ctx, onNotice }: { reply: ThreadReply; ctx: ThreadContext; onNotice: (s: string) => void }) {
  const [, start] = useTransition();
  const [mine, flip] = useOptimistic(reply.mine, (cur: ReplyTag[], tag: ReplyTag) => (cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag]));
  return (
    <div role="group" aria-label="Tag this reply" className="flex flex-wrap items-center">
      {TAG_LABELS.map(({ tag, label }) => {
        const Icon = TAG_ICONS[tag];
        const was = reply.mine.includes(tag);
        const on = mine.includes(tag);
        const n = reply.counts[tag] - (was ? 1 : 0) + (on ? 1 : 0);
        const cls = `flex min-h-11 items-center gap-1.5 rounded-full px-[7px] text-[13px] font-semibold ${on ? "text-accent-deep" : "text-muted"}`;
        const inner = (
          <>
            <Icon aria-hidden className={`h-4 w-4 ${on ? "fill-accent-soft" : ""}`} />
            {label}
            {n > 0 ? <span className="font-bold">{n}</span> : null}
          </>
        );
        // Signed out, the counts are there to read; tagging needs signing in (one line under the composer).
        if (!ctx.signedIn) {
          return n > 0 ? (
            <span key={tag} className={cls}>
              {inner}
            </span>
          ) : null;
        }
        if (reply.isOwn) {
          return (
            <span key={tag} className={cls} title="Others tag your reply. You cannot tag your own.">
              {inner}
            </span>
          );
        }
        return (
          <button
            key={tag}
            type="button"
            aria-pressed={on}
            onClick={() =>
              start(async () => {
                onNotice("");
                flip(tag);
                const r = await toggleSessionTag(reply.id, tag, !on);
                if (r.error) onNotice(r.error);
              })
            }
            className={`${cls} hover:bg-wash`}
          >
            {inner}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// More options: Copy link, Report this reply
// ---------------------------------------------------------------------------

function ReplyMenu({ replyId, ctx, onReport, onNotice }: { replyId: number; ctx: ThreadContext; onReport: () => void; onNotice: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = (at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[14.5px] font-semibold hover:bg-wash";
  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-label="More options for this reply, including Report"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`-my-2 -mr-2.5 grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-wash ${open ? "bg-accent-soft" : ""}`}
      >
        <Ellipsis aria-hidden className="h-5 w-5" />
      </button>
      {open ? (
        <div id={menuId} role="menu" className="absolute top-10 -right-2.5 z-20 flex w-[220px] flex-col rounded-[14px] border border-line-strong bg-white p-1.5">
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={async () => {
              setOpen(false);
              const url = `${window.location.origin}/live/${ctx.eventSlug}/sessions/${ctx.sessionId}#reply-${replyId}`;
              try {
                await navigator.clipboard.writeText(url);
                onNotice("Link copied.");
              } catch {
                onNotice(`Copy this link: ${url}`);
              }
              trigger.current?.focus();
            }}
          >
            <Link2 aria-hidden className="h-[18px] w-[18px]" />
            Copy link
          </button>
          {ctx.signedIn ? (
            <button
              type="button"
              role="menuitem"
              aria-haspopup="dialog"
              className={`${item} text-warn`}
              onClick={() => {
                setOpen(false);
                onReport();
              }}
            >
              <TriangleAlert aria-hidden className="h-[18px] w-[18px]" />
              Report this reply
            </button>
          ) : (
            <Link role="menuitem" href={ctx.signInHref} className={`${item} text-warn`}>
              <TriangleAlert aria-hidden className="h-[18px] w-[18px]" />
              Sign in to report this reply
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}
