"use client";
import { useActionState } from "react";
import { adminCode, adminPassword, adminRestart, adminSetup, type SetupState, type SignInState } from "@/app/admin/auth-actions";
import { buttonOutline, buttonSolid } from "@/components/ui";

const input = "w-full rounded-xl border border-line-strong px-4 py-3 text-[17px] outline-none focus:border-accent aria-invalid:border-red-600";

function Locked() {
  return (
    <div role="alert">
      <h2 className="text-xl font-extrabold">Too many tries</h2>
      <p className="mt-2 text-[15px] text-body">Sign-in is paused for this account for 15 minutes. We have emailed the account owner about the attempts.</p>
      <p className="mt-2 text-[15px] text-body">If this was not you, tell another admin. They can reset your sign-in.</p>
    </div>
  );
}

export function PasswordForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(adminPassword, null);
  if (state?.locked) return <Locked />;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="ad-email" className="block text-[15px] font-bold">
        Staff email
      </label>
      <input id="ad-email" name="email" type="email" autoComplete="username" required className={input} aria-invalid={Boolean(state?.error)} />
      <label htmlFor="ad-pw" className="block text-[15px] font-bold">
        Password
      </label>
      <input id="ad-pw" name="password" type="password" autoComplete="current-password" required className={input} aria-invalid={Boolean(state?.error)} />
      <p aria-live="polite" className="min-h-5 text-[15px] font-semibold text-red-700">
        {state?.error}
      </p>
      <button type="submit" className={`${buttonSolid} w-full py-3 text-base`} disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}

export function CodeForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(adminCode, null);
  if (state?.locked) return <Locked />;
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="next" value={next} />
        <label htmlFor="ad-code" className="block text-[15px] font-bold">
          6-digit code
        </label>
        <input
          id="ad-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
          className={`${input} tracking-[0.3em]`}
          aria-invalid={Boolean(state?.error)}
        />
        <p aria-live="polite" className="min-h-5 text-[15px] font-semibold text-red-700">
          {state?.error}
        </p>
        <button type="submit" className={`${buttonSolid} w-full py-3 text-base`} disabled={pending}>
          {pending ? "Checking…" : "Verify and sign in"}
        </button>
      </form>
      <form action={adminRestart}>
        <button type="submit" className={`${buttonOutline} w-full`}>
          Start again
        </button>
      </form>
    </div>
  );
}

export function SetupForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<SetupState, FormData>(adminSetup, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <label htmlFor="su-pw" className="block text-[15px] font-bold">
        Choose a password
      </label>
      <input id="su-pw" name="password" type="password" autoComplete="new-password" minLength={12} required className={input} />
      <p className="text-sm text-muted">At least 12 characters. A passphrase of a few words is easiest.</p>
      <label htmlFor="su-pw2" className="block text-[15px] font-bold">
        Type it again
      </label>
      <input id="su-pw2" name="confirm" type="password" autoComplete="new-password" minLength={12} required className={input} />
      <label htmlFor="su-code" className="block text-[15px] font-bold">
        6-digit code from your authenticator app
      </label>
      <input id="su-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className={`${input} tracking-[0.3em]`} />
      <p aria-live="polite" className="min-h-5 text-[15px] font-semibold text-red-700">
        {state?.error}
      </p>
      <button type="submit" className={`${buttonSolid} w-full py-3 text-base`} disabled={pending}>
        {pending ? "Saving…" : "Finish and sign in"}
      </button>
    </form>
  );
}
