"use client";
// What a signed-out visitor sees instead of any form or button that saves something:
// one line, worded for the action ("Sign in to reply"), linking to /sign-in and back to this page.
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export const signInHref = (next: string) => `/sign-in?next=${encodeURIComponent(next)}`;

export function SignInLink({ children, next, className, line = false }: { children: ReactNode; next?: string; className?: string; line?: boolean }) {
  const path = usePathname();
  const link = (
    <Link href={signInHref(next ?? path)} className={className ?? "font-semibold text-accent hover:underline"}>
      {children}
    </Link>
  );
  return line ? <p className="text-sm text-muted">{link}</p> : link;
}
