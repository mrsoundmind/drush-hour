"use client";
// Settings, Account: change the name people see, and the email you sign in with (confirmed by a link sent to it).
import { useActionState, useState } from "react";
import { confirmEmailChange, requestEmailChange, saveName, type FormState } from "@/app/(site)/settings/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonOutline, buttonSolid } from "@/components/ui";

const input = "mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]";

function Status({ id, state, pending }: { id: string; state: FormState; pending: boolean }) {
  return (
    <>
      <p id={id} role="alert" className="text-sm font-semibold text-warn empty:hidden">
        {pending ? "" : state.error}
      </p>
      <p role="status" className="text-sm font-semibold text-accent-deep empty:hidden">
        {!pending && !state.error ? state.done : ""}
      </p>
    </>
  );
}

export function NameForm({ name }: { name: string }) {
  const [state, dispatch, pending] = useActionState<FormState, FormData>(saveName, {});
  const [value, setValue] = useState(name);
  return (
    <form action={dispatch} onSubmit={submitWithoutReset(dispatch)} className="space-y-2" noValidate>
      <label htmlFor="account-name" className="block text-[15px] font-bold">
        Name
      </label>
      <p id="account-name-hint" className="text-sm text-muted">
        Shown on your profile and beside everything you post. Your profile link stays the same.
      </p>
      <input
        id="account-name"
        name="name"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={80}
        autoComplete="name"
        aria-describedby="account-name-hint account-name-error"
        aria-invalid={state.error ? true : undefined}
        className={input}
      />
      <Status id="account-name-error" state={state} pending={pending} />
      <button type="submit" disabled={pending || value.trim() === ""} className={buttonOutline}>
        {pending ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}

export function EmailForm({ email }: { email: string }) {
  const [state, dispatch, pending] = useActionState<FormState, FormData>(requestEmailChange, {});
  const [value, setValue] = useState("");
  return (
    <form action={dispatch} onSubmit={submitWithoutReset(dispatch)} className="space-y-2" noValidate>
      <label htmlFor="account-email" className="block text-[15px] font-bold">
        New sign-in email
      </label>
      <p id="account-email-hint" className="text-sm text-muted">
        You sign in with {email} now. We send a link to the new address; it changes when you open the link.
      </p>
      <input
        id="account-email"
        name="email"
        type="email"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoComplete="email"
        maxLength={200}
        aria-describedby="account-email-hint account-email-error"
        aria-invalid={state.error ? true : undefined}
        className={input}
      />
      <Status id="account-email-error" state={state} pending={pending} />
      <button type="submit" disabled={pending || value.trim() === ""} className={buttonOutline}>
        {pending ? "Sending…" : "Send a link to the new email"}
      </button>
    </form>
  );
}

// /settings/email: the page the link opens. One button, so a mail scanner opening the link changes nothing.
export function ConfirmEmailForm({ token, to }: { token: string; to: string }) {
  const [state, dispatch, pending] = useActionState<FormState, FormData>(confirmEmailChange, {});
  return (
    <form action={dispatch} className="mt-4 space-y-3">
      <input type="hidden" name="t" value={token} />
      <button type="submit" disabled={pending} className={buttonSolid}>
        {pending ? "Switching…" : `Use ${to} to sign in`}
      </button>
      <Status id="confirm-email-error" state={state} pending={pending} />
    </form>
  );
}
