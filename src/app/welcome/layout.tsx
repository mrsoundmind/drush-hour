import { Suspense, type ReactNode } from "react";

// The welcome steps for a new member: their own full screen, without the member menu, the live bid panel or
// the right column, which load only once the steps are done.
export default function WelcomeLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}
