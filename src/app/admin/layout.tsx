import { Suspense, type ReactNode } from "react";

export const metadata = { title: { default: "Admin", template: "%s · Drush Hour Admin" }, robots: { index: false, follow: false } };

// Admin has its own frame and its own sign-in. Nothing from the member site's menu appears here.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gap">
      <Suspense fallback={<div aria-busy="true" className="h-14 bg-ink" />}>{children}</Suspense>
    </div>
  );
}
