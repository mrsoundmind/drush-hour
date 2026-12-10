"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

// A submit button that says what is happening while its form is being sent.
export function SubmitButton({ className, busy, children }: { className: string; busy: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? busy : children}
    </button>
  );
}
