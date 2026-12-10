"use client";
// Reply to this article, or to one reply. A new member's first three replies wait for an editor (decision 9).
import Link from "next/link";
import { Info } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { postReply, type FormState } from "@/app/(site)/articles/[slug]/actions";
import { buttonOutline, buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";
import { SignInLink } from "../report/sign-in-link";

export function Composer({
  storyId,
  parentId,
  label = "Your reply",
  isNew,
  postingAs,
  autoFocus = false,
  onCancel,
}: {
  storyId: number;
  parentId?: number;
  label?: string;
  isNew: boolean;
  postingAs: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(postReply, {});
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state.ok, state.at]);

  return (
    <form ref={form} action={action} onSubmit={submitWithoutReset(action)} className="min-w-0 flex-1">
      <input type="hidden" name="storyId" value={storyId} />
      {parentId ? <input type="hidden" name="parentId" value={parentId} /> : null}
      <label htmlFor={`${id}-body`} className={parentId ? "text-sm font-bold" : "sr-only"}>
        {label}
      </label>
      <textarea
        id={`${id}-body`}
        name="body"
        rows={parentId ? 2 : 3}
        required
        maxLength={4000}
        autoFocus={autoFocus}
        placeholder="Add what you know: the error you saw, the fix that worked, a source"
        className="mt-1 w-full resize-y rounded-xl border border-line-strong px-3.5 py-2.5 text-[15px] leading-6 outline-none placeholder:text-faint focus:border-accent"
      />
      {isNew ? (
        <p role="note" className="mt-2 flex gap-2 text-sm text-body">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          <span>
            You&apos;re new here, so a moderator reads your first three replies before they go live.{" "}
            <Link href="/how-replies-are-checked" className="font-semibold text-accent hover:underline">
              How replies are checked
            </Link>
          </span>
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">Posting as {postingAs}</span>
        <span className="flex gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} className={buttonOutline}>
              Cancel
            </button>
          ) : null}
          <button type="submit" disabled={pending} className={buttonSolid}>
            {pending ? "Posting…" : "Post reply"}
          </button>
        </span>
      </div>
      <p aria-live="polite" className="mt-2 text-[15px] empty:hidden">
        {state.error ? <span className="font-semibold text-warn">{state.error}</span> : state.ok ? <span className="font-semibold text-ink">{state.ok}</span> : null}
      </p>
    </form>
  );
}

// The row under a reply: its tags, and "Reply", which opens a composer under it.
export function ReplyRow({
  tags,
  storyId,
  parentId,
  authorName,
  signedIn,
  canReply,
  isNew,
  postingAs,
}: {
  tags: ReactNode;
  storyId: number;
  parentId: number;
  authorName: string;
  signedIn: boolean;
  canReply: boolean;
  isNew: boolean;
  postingAs: string;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const replyBtn = "rounded-full px-3 py-1 text-sm font-bold text-muted hover:bg-wash hover:text-ink";
  return (
    <>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
        {tags}
        {!signedIn ? (
          canReply ? (
            <SignInLink className="px-3 py-1 text-sm font-bold text-accent hover:underline">Sign in to reply</SignInLink>
          ) : null
        ) : canReply ? (
          <button ref={opener} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={replyBtn}>
            Reply
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-3">
          <Composer
            storyId={storyId}
            parentId={parentId}
            label={`Your reply to ${authorName}`}
            isNew={isNew}
            postingAs={postingAs}
            autoFocus
            onCancel={() => {
              setOpen(false);
              opener.current?.focus();
            }}
          />
        </div>
      ) : null}
    </>
  );
}
