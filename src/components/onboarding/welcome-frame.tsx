"use client";
// The joining frame (Onboarding v2): a white page with the logo and a quiet "Not you? Sign out" at the top, and no
// member menu or bid panel. Each screen below it brings its own two columns and action row. /welcome renders over
// the whole window, so the frame makes everything outside itself inert while it is open: keyboard and
// screen-reader users stay in the steps.
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { quietButton } from "./steps";

export function WelcomeFrame({ from, children }: { from?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const made: HTMLElement[] = [];
    for (let node: HTMLElement | null = ref.current; node && node !== document.body; node = node.parentElement) {
      const parent = node.parentElement;
      if (!parent) break;
      for (const sib of parent.children) {
        if (sib === node || !(sib instanceof HTMLElement) || sib.inert || sib.tagName === "SCRIPT") continue;
        sib.inert = true;
        made.push(sib);
      }
    }
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      for (const el of made) el.inert = false;
      document.documentElement.style.overflow = overflow;
    };
  }, []);

  const signOut = async () => {
    setBusy(true);
    await authClient.signOut();
    router.push(from ? `/articles/${from}` : "/");
    router.refresh();
  };

  return (
    <div ref={ref} className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-white text-ink">
      <div className="flex min-h-full flex-col">
        <header className="mx-auto flex w-full max-w-[1328px] items-center justify-between gap-4 px-5 py-4 sm:px-10 lg:px-14 lg:py-7">
          <span className="flex min-h-12 items-center">
            <Image src="/wordmark.svg" alt="Drush Hour" width={150} height={28} priority />
          </span>
          <button type="button" onClick={signOut} disabled={busy} className={quietButton}>
            {busy ? "Signing out…" : "Not you? Sign out"}
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
