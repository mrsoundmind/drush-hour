"use client";
// The one button on the unsubscribe page. The result is announced, and the button goes once it has worked.
import { useActionState } from "react";
import { unsubscribe, type UnsubscribeState } from "@/app/email/unsubscribe/actions";
import { buttonSolid } from "@/components/ui";

export function UnsubscribeForm({ token, button }: { token: string; button: string }) {
  const [state, action, pending] = useActionState<UnsubscribeState, FormData>(unsubscribe, {});
  return (
    <form action={action} className="mt-6">
      <input type="hidden" name="t" value={token} />
      {state.ok ? null : (
        <button type="submit" disabled={pending} className={buttonSolid}>
          {pending ? "Turning it off…" : button}
        </button>
      )}
      <p aria-live="polite" role="status" className={state.ok ? "rounded-xl bg-wash px-4 py-3 text-[15px] font-bold text-ink" : state.error ? "mt-3 text-[15px] text-ink" : "sr-only"}>
        {state.ok ?? state.error ?? ""}
      </p>
    </form>
  );
}
