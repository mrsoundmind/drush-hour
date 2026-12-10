"use client";
// The profile's own buttons: More options (Copy link, Report this profile), Say thank you, Copy credential link,
// and on an unclaimed profile, Claim and Ask for it to be removed. Reporting uses the shared report dialog
// (src/components/report), which works signed out too.
import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { Copy, Ellipsis, Flag, Heart, Link2 } from "lucide-react";
import { ReportDialog } from "@/components/report/report-button";
import type { ReportTarget } from "@/components/report/reasons";
import { buttonOutline, buttonSolid } from "@/components/ui";

type FormState = { error?: string; done?: string; n?: number };

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// "More options for this profile, including Report": a small menu, then the report form in place.
// Signed out, the Report item is a link to sign in: signed-out visitors see no control that saves anything.
export function MoreMenu({ path, target, signedIn, subject = "profile" }: { path: string; target: ReportTarget; signedIn: boolean; subject?: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [round, setRound] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    items.current[0]?.focus();
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = items.current.filter(Boolean) as HTMLElement[];
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const to = e.key === "ArrowDown" ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[to]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  const item = "flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[15px] font-semibold text-ink hover:bg-wash focus:bg-wash focus:outline-none";

  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={`More options for this ${subject}, including Report`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${uid}-menu` : undefined}
        onClick={() => setOpen((o) => !o)}
        className="grid h-9 w-9 place-items-center rounded-full border border-line-strong bg-white text-ink hover:bg-wash"
      >
        <Ellipsis aria-hidden className="h-5 w-5" />
      </button>
      {open ? (
        <div id={`${uid}-menu`} role="menu" onKeyDown={onMenuKey} className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-xl border border-line-strong bg-white py-1">
          <button
            ref={(el) => {
              items.current[0] = el;
            }}
            type="button"
            role="menuitem"
            className={item}
            onClick={async () => {
              const ok = await copy(new URL(path, window.location.origin).toString());
              setMsg(ok ? "Link copied" : "Could not copy the link");
              setOpen(false);
              button.current?.focus();
              window.setTimeout(() => setMsg(""), 3000);
            }}
          >
            <Link2 aria-hidden className="h-4 w-4" />
            Copy link
          </button>
          {signedIn ? (
            <button
              ref={(el) => {
                items.current[1] = el;
              }}
              type="button"
              role="menuitem"
              aria-haspopup="dialog"
              className={item}
              onClick={() => {
                setOpen(false);
                dialog.current?.showModal();
              }}
            >
              <Flag aria-hidden className="h-4 w-4" />
              Report this {subject}
            </button>
          ) : (
            <Link
              ref={(el) => {
                items.current[1] = el;
              }}
              role="menuitem"
              href={`/sign-in?next=${encodeURIComponent(path)}`}
              className={item}
            >
              <Flag aria-hidden className="h-4 w-4" />
              Sign in to report this {subject}
            </Link>
          )}
        </div>
      ) : null}
      <span role="status" className="absolute top-full right-0 mt-1 text-sm font-semibold whitespace-nowrap text-accent-deep empty:hidden">
        {msg}
      </span>
      {signedIn ? (
        <ReportDialog
          key={round}
          ref={dialog}
          target={target}
          title={`Report this ${subject}`}
          onClosed={(sent) => {
            button.current?.focus();
            if (sent) setRound((r) => r + 1);
          }}
        />
      ) : null}
    </div>
  );
}

// "Say thank you" (decision 10): a short note that shows on the member's profile.
export function SayThankYou({ action, firstName }: { action: (prev: FormState, formData: FormData) => Promise<FormState>; firstName: string }) {
  const [open, setOpen] = useState(false);
  const [state, dispatch, pending] = useActionState<FormState, FormData>(action, {});
  const uid = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) area.current?.focus();
  }, [open]);

  if (state.done)
    return (
      <p role="status" className="text-sm font-semibold text-accent-deep">
        {state.done}
      </p>
    );

  return (
    <div className={open ? "w-full" : undefined}>
      {!open ? (
        <button type="button" aria-expanded={false} aria-controls={`${uid}-form`} onClick={() => setOpen(true)} className={buttonOutline}>
          <Heart aria-hidden className="h-4 w-4" />
          Say thank you
        </button>
      ) : (
        <form id={`${uid}-form`} action={dispatch} className="mt-1 rounded-xl border border-line bg-wash px-4 py-3">
          <label htmlFor={`${uid}-body`} className="block text-sm font-bold">
            Your note to {firstName}
          </label>
          <p id={`${uid}-hint`} className="text-sm text-muted">
            Say what they did and what it changed for you. It shows on their profile with your name.
          </p>
          <textarea
            ref={area}
            id={`${uid}-body`}
            name="body"
            rows={3}
            maxLength={600}
            required
            aria-describedby={`${uid}-hint ${uid}-error`}
            className="mt-2 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]"
          />
          <p id={`${uid}-error`} role="alert" className="mt-1 text-sm font-semibold text-warn empty:hidden">
            {state.error}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="submit" disabled={pending} className={buttonSolid}>
              {pending ? "Sending…" : "Send thank you"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={buttonOutline}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// Copies an address made absolute in the browser. Used for "Copy credential link".
export function CopyButton({ path, label, done = "Link copied", className = buttonOutline }: { path: string; label: string; done?: string; className?: string }) {
  const [msg, setMsg] = useState("");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={className}
        onClick={async () => {
          const ok = await copy(new URL(path, window.location.origin).toString());
          setMsg(ok ? done : "Could not copy the link");
          window.setTimeout(() => setMsg(""), 3000);
        }}
      >
        <Copy aria-hidden className="h-4 w-4" />
        {label}
      </button>
      <span role="status" className="text-sm font-semibold text-accent-deep empty:hidden">
        {msg}
      </span>
    </span>
  );
}

// Unclaimed profile: "Is this you? Claim this profile" and "Ask for it to be removed".
export function ClaimButtons({
  claim,
  remove,
  signedIn,
  next,
}: {
  claim: () => Promise<FormState>;
  remove: (prev: FormState, formData: FormData) => Promise<FormState>;
  signedIn: boolean;
  next: string;
}) {
  const [claimed, setClaimed] = useState<FormState>({});
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState(false);
  const [state, dispatch, sending] = useActionState<FormState, FormData>(remove, {});
  const uid = useId();
  const firstField = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (removing) firstField.current?.focus();
  }, [removing]);

  if (!signedIn)
    return (
      <p className="mt-4 text-[15px] text-body">
        Is this you?{" "}
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-bold text-accent hover:underline">
          Sign in to claim this profile, or to ask for it to be removed
        </Link>
        .
      </p>
    );

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending || Boolean(claimed.done)} onClick={() => start(async () => setClaimed(await claim()))} className={buttonSolid}>
          {pending ? "Sending…" : "Is this you? Claim this profile"}
        </button>
        <button type="button" aria-expanded={removing} aria-controls={`${uid}-remove`} onClick={() => setRemoving((o) => !o)} className={buttonOutline}>
          Ask for it to be removed
        </button>
      </div>
      <p role="status" className="mt-2 text-sm font-semibold text-accent-deep empty:hidden">
        {claimed.done}
      </p>
      <p role="alert" className="mt-2 text-sm font-semibold text-warn empty:hidden">
        {claimed.error}
      </p>
      <div id={`${uid}-remove`}>
        {removing ? (
          state.done ? (
            <p role="status" className="mt-3 text-sm font-semibold text-accent-deep">
              {state.done}
            </p>
          ) : (
            <form action={dispatch} className="mt-3 rounded-xl border border-line bg-wash px-4 py-3">
              <p className="text-sm text-body">An editor reads every request and replies by email.</p>
              <label htmlFor={`${uid}-reason`} className="mt-3 block text-sm font-bold">
                Why it should go <span className="font-medium text-muted">(optional)</span>
              </label>
              <textarea
                ref={(el) => {
                  firstField.current = el;
                }}
                id={`${uid}-reason`}
                name="reason"
                rows={2}
                maxLength={500}
                className="mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]"
              />
              <p role="alert" className="mt-2 text-sm font-semibold text-warn empty:hidden">
                {state.error}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="submit" disabled={sending} className={buttonSolid}>
                  {sending ? "Sending…" : "Send request"}
                </button>
                <button type="button" onClick={() => setRemoving(false)} className={buttonOutline}>
                  Cancel
                </button>
              </div>
            </form>
          )
        ) : null}
      </div>
    </div>
  );
}

// A one-press request (for example "Verify this company"), with its answer read out in place.
export function RequestButton({ action, label, signedIn, next }: { action: () => Promise<FormState>; label: string; signedIn: boolean; next: string }) {
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  if (!signedIn)
    return (
      <p className="text-[15px]">
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-bold text-accent hover:underline">
          Sign in to {label[0].toLowerCase()}
          {label.slice(1)}
        </Link>
      </p>
    );
  return (
    <div>
      <button type="button" disabled={pending || Boolean(state.done)} onClick={() => start(async () => setState(await action()))} className={buttonOutline}>
        {pending ? "Sending…" : label}
      </button>
      <p role="status" className="mt-2 text-sm font-semibold text-accent-deep empty:hidden">
        {state.done}
      </p>
      <p role="alert" className="mt-2 text-sm font-semibold text-warn empty:hidden">
        {state.error}
      </p>
    </div>
  );
}
