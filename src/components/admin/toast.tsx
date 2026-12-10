"use client";
// The message under the tabs after an action, with Undo where the board has one. Read out by screen readers.
import { Check, CircleAlert, X } from "lucide-react";
import { createContext, use, useEffect, useState, useTransition, type ReactNode } from "react";
import { undoChange, type RowResult } from "@/app/admin/actions";

type Toast = { text: string; tone: "ok" | "error"; undo?: string };
type Ctx = { toast: Toast | null; show: (t: Toast | null) => void };

const ToastContext = createContext<Ctx | null>(null);

export function useToast() {
  const ctx = use(ToastContext);
  if (!ctx) throw new Error("useToast needs a ToastProvider.");
  return ctx;
}

export function toastFrom(r: RowResult): Toast {
  return r.ok ? { text: r.toast, tone: "ok", undo: r.undo } : { text: r.error, tone: "error" };
}

// `initial` is a message chosen by the server from a fixed list, after a redirect from Write or Upload.
export function ToastProvider({ initial, children }: { initial?: string | null; children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(initial ? { text: initial, tone: "ok" } : null);
  useEffect(() => {
    if (!initial) return;
    // Drop the message from the address, so a reload does not show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("toast");
    url.searchParams.delete("at");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, [initial]);
  return <ToastContext value={{ toast, show: setToast }}>{children}</ToastContext>;
}

export function ToastRegion() {
  const { toast, show } = useToast();
  const [pending, start] = useTransition();
  const undo = toast?.undo;
  const bar = toast ? (
    <div
      className={`flex items-center gap-3 rounded-[20px] border py-3 pr-4 pl-5 ${toast.tone === "error" ? "border-red-200 bg-red-50" : "border-accent-line bg-accent-soft"}`}
    >
      {toast.tone === "error" ? (
        <CircleAlert aria-hidden className="h-5 w-5 shrink-0 text-red-700" />
      ) : (
        <Check aria-hidden className="h-5 w-5 shrink-0 text-accent-deep" />
      )}
      <span className={`min-w-0 flex-1 text-[15px] leading-snug ${toast.tone === "error" ? "font-semibold text-red-800" : "text-ink"}`}>{toast.text}</span>
      {undo ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => show(toastFrom(await undoChange(undo))))}
          className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-white px-4 text-[14.5px] font-semibold text-ink hover:bg-wash disabled:opacity-60"
        >
          {pending ? "Undoing…" : "Undo"}
        </button>
      ) : null}
      <button type="button" aria-label="Close message" onClick={() => show(null)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-body hover:bg-white/70">
        <X aria-hidden className="h-[18px] w-[18px]" />
      </button>
    </div>
  ) : null;
  return (
    <>
      <div role="status" aria-live="polite" className="mb-4 empty:mb-0">
        {toast?.tone === "ok" ? bar : null}
      </div>
      <div role="alert" aria-live="assertive" className="mb-4 empty:mb-0">
        {toast?.tone === "error" ? bar : null}
      </div>
    </>
  );
}
