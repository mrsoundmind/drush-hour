"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonOutline, buttonSolid } from "./ui";

export function useSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    await authClient.signOut();
    router.push("/");
    router.refresh();
  };
  return { busy, signOut };
}

export function SignOutButtons({ otherSessions }: { otherSessions: number }) {
  const router = useRouter();
  const { busy, signOut } = useSignOut();
  const [others, setOthers] = useState(otherSessions);
  const [message, setMessage] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  const signOutOthers = async () => {
    setRevoking(true);
    const { error } = await authClient.revokeOtherSessions();
    setRevoking(false);
    if (error) {
      // Better Auth asks for a recent sign-in before ending other sessions.
      setMessage(
        error.code === "SESSION_NOT_FRESH"
          ? "For your safety, sign out and sign in again first, then sign out on other browsers."
          : "That did not work. Try again in a moment.",
      );
      return;
    }
    setMessage(`Signed out on ${others} other ${others === 1 ? "browser" : "browsers"}.`);
    setOthers(0);
    router.refresh();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={signOut} disabled={busy} className={buttonSolid}>
          <LogOut aria-hidden className="h-4 w-4" />
          {busy ? "Signing out…" : "Sign out"}
        </button>
        {others > 0 ? (
          <button type="button" onClick={signOutOthers} disabled={revoking} className={buttonOutline}>
            {revoking ? "Signing out…" : "Sign out on other browsers"}
          </button>
        ) : null}
      </div>
      <p aria-live="polite" className="mt-3 text-sm font-semibold empty:hidden">
        {message}
      </p>
    </div>
  );
}
