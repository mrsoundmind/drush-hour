"use client";
// "More options for this reply, including Report": Copy link, Report this reply (signed in or out), and for editors
// the Top insight and On the record. Escape or a click elsewhere closes it; the arrow keys move between items.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, Flag, Link2, Pin, PinOff, ShieldCheck } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { markOnRecord, pinTopInsight, type FormState } from "@/app/(site)/articles/[slug]/actions";
import { ReportDialog } from "../report/report-button";
import { signInHref } from "../report/sign-in-link";

export function ReplyMenu({
  replyId,
  slug,
  what = "reply",
  canReport,
  signedIn,
  editor,
}: {
  replyId: number;
  slug: string;
  what?: "reply" | "insight";
  canReport: boolean;
  // Signed out, Report is a link to sign in (no form is shown signed out).
  signedIn: boolean;
  // Editors only: whether it is pinned or On the record now, and whether it can be pinned (top of the thread).
  editor: { pinned: boolean; onRecord: boolean; canPin: boolean } | null;
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [round, setRound] = useState(0);
  const [pending, start] = useTransition();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const menuId = useId();
  const path = usePathname();

  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    items()[0]?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const copy = async () => {
    const url = `${window.location.origin}/articles/${slug}#reply-${replyId}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied.");
    } catch {
      setStatus(`Copy this link: ${url}`);
    }
    close();
  };
  const editorAct = (fn: () => Promise<FormState>) => {
    close();
    start(async () => {
      const res = await fn();
      setStatus(res.error ?? res.ok ?? "");
    });
  };

  const item = "flex w-full items-center gap-2.5 px-4 py-2 text-left text-[14.5px] font-semibold hover:bg-wash focus:bg-wash focus:outline-none";
  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-label={`More options for this ${what}, including Report`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        disabled={pending}
        className={`grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink ${open ? "bg-accent-soft text-ink" : ""}`}
      >
        <Ellipsis aria-hidden className="h-[18px] w-[18px]" />
      </button>
      {open ? (
        <div id={menuId} role="menu" aria-label={`Options for this ${what}`} className="absolute top-full right-0 z-20 mt-1 w-60 overflow-hidden rounded-xl border border-line-strong bg-white py-1.5">
          <button type="button" role="menuitem" onClick={copy} className={item}>
            <Link2 aria-hidden className="h-4 w-4 text-muted" />
            Copy link
          </button>
          {canReport && !signedIn ? (
            <Link role="menuitem" href={signInHref(`${path}#reply-${replyId}`)} className={item}>
              <Flag aria-hidden className="h-4 w-4 text-muted" />
              Sign in to report
            </Link>
          ) : null}
          {canReport && signedIn ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                dialog.current?.showModal();
              }}
              className={item}
            >
              <Flag aria-hidden className="h-4 w-4 text-muted" />
              Report this {what}
            </button>
          ) : null}
          {editor ? (
            <>
              <div role="separator" className="my-1 border-t border-line" />
              {editor.canPin || editor.pinned ? (
                <button type="button" role="menuitem" onClick={() => editorAct(() => pinTopInsight(replyId, !editor.pinned))} className={item}>
                  {editor.pinned ? <PinOff aria-hidden className="h-4 w-4 text-muted" /> : <Pin aria-hidden className="h-4 w-4 text-muted" />}
                  {editor.pinned ? "Unpin the Top insight" : "Pin as the Top insight"}
                </button>
              ) : null}
              <button type="button" role="menuitem" onClick={() => editorAct(() => markOnRecord(replyId, !editor.onRecord))} className={item}>
                <ShieldCheck aria-hidden className="h-4 w-4 text-muted" />
                {editor.onRecord ? "Take it off the record" : "Mark On the record"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
      {status && !status.startsWith("Link copied") ? (
        <p className="absolute top-full right-0 z-10 mt-1 w-64 rounded-lg border border-line bg-white px-3 py-2 text-sm text-body" role="status">
          {status}{" "}
          <button type="button" onClick={() => setStatus("")} className="font-bold text-accent hover:underline">
            OK
          </button>
        </p>
      ) : null}
      {canReport && signedIn ? (
        <ReportDialog
          key={round}
          ref={dialog}
          target={{ kind: "reply", id: replyId }}
          title={`Report this ${what}`}
          onClosed={(sent) => {
            button.current?.focus();
            if (sent) setRound((n) => n + 1);
          }}
        />
      ) : null}
    </div>
  );
}
