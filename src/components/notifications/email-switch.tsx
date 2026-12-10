"use client";
// An email choice as a switch (role="switch"). Used on Notifications and in Settings.
import { useOptimistic, useState, useTransition } from "react";
import { setEmailChoice, type EmailChoice } from "@/app/(site)/notifications/actions";

export function EmailSwitch({ name, label, hint, on }: { name: EmailChoice; label: string; hint: string; on: boolean }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useOptimistic(on);
  const [error, setError] = useState("");
  const id = `switch-${name}`;
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span id={`${id}-label`} className="block text-[15px] font-bold">
          {label}
        </span>
        <span id={`${id}-hint`} className="block text-sm text-muted">
          {hint}
        </span>
        <span role="alert" className="block text-sm font-semibold text-warn empty:hidden">
          {error}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        aria-describedby={`${id}-hint`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setValue(!value);
            const r = await setEmailChoice(name, !value);
            setError(r?.error ?? "");
          })
        }
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full px-0.5 transition-colors disabled:opacity-60 ${value ? "justify-end bg-accent" : "justify-start bg-line-strong"}`}
      >
        <span aria-hidden className="h-6 w-6 rounded-full bg-white" />
      </button>
    </div>
  );
}
