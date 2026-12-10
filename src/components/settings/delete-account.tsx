"use client";
// Settings, "Delete your account" (AC-04). Two steps: open the form, then type your email to confirm.
import { Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { deleteMyAccount, type FormState } from "@/app/(site)/settings/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonOutline } from "@/components/ui";

export function DeleteAccount({ email, isEditor }: { email: string; isEditor: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, dispatch, pending] = useActionState<FormState, FormData>(deleteMyAccount, {});
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button ref={opener} type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-controls="delete-account-form" className={buttonOutline}>
        <Trash2 aria-hidden className="h-4 w-4" />
        Delete your account…
      </button>
    );
  }

  return (
    <form
      id="delete-account-form"
      action={dispatch}
      onSubmit={submitWithoutReset(dispatch)}
      className="rounded-xl border border-warn/40 bg-warn-soft px-4 py-4"
      aria-labelledby="delete-account-title"
      noValidate
    >
      <h3 id="delete-account-title" className="text-[15px] font-extrabold text-ink">
        Delete your account for good
      </h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-body">
        <li>Your profile, follows, Standing, tags, votes, notifications, searches and email choices are deleted. This cannot be undone.</li>
        <li>Your published replies, answers and questions stay where they are, shown as &ldquo;Former member&rdquo;, so the replies under them still make sense.</li>
        <li>You are signed out on every browser. Bids in an auction that is still open are withdrawn.</li>
        {isEditor ? <li>Your Admin sign-in ends too.</li> : null}
      </ul>
      <p className="mt-2 text-sm text-muted">If you want a copy, download your data first.</p>
      <label htmlFor="delete-confirm" className="mt-3 block text-[15px] font-bold">
        Type your email, {email}, to confirm
      </label>
      <input
        ref={field}
        id="delete-confirm"
        name="confirmEmail"
        type="email"
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        aria-describedby="delete-error"
        aria-invalid={state.error ? true : undefined}
        className="mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]"
      />
      <p id="delete-error" role="alert" className="mt-2 text-sm font-semibold text-warn empty:hidden">
        {pending ? "" : state.error}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !matches}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-bold text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Trash2 aria-hidden className="h-4 w-4" />
          {pending ? "Deleting…" : "Delete my account"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setTyped("");
            requestAnimationFrame(() => opener.current?.focus());
          }}
          className={buttonOutline}
        >
          Keep my account
        </button>
      </div>
    </form>
  );
}
