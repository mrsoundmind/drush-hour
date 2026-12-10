import { Suspense, type ReactNode } from "react";

// Sign-in has its own full screen, without the member menu (canvas board S3). It depends on who is signed in, so
// it renders per request, like the member site.
export default function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-gap" />}>
      {children}
    </Suspense>
  );
}
