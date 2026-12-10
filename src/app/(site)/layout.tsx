import { Suspense, type ReactNode } from "react";
import { Shell, ShellFallback } from "@/components/shell";

// The member site: menu, the page, and the page's right column. Admin has a frame of its own.
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    // Every screen depends on who is signed in, so the whole site renders per request.
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
