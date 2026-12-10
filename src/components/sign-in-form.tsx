"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { buttonOutline, buttonSolid } from "./ui";

export function SignInForm({ next, github, devMail }: { next: string; github: boolean; devMail: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  // A first sign-in goes through the welcome steps, then on to where the member was heading.
  const welcome = `/welcome?next=${encodeURIComponent(next)}`;

  return (
    <div className="space-y-5">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setState("sending");
          const { error } = await authClient.signIn.magicLink({ email, callbackURL: next, newUserCallbackURL: welcome });
          if (error) {
            setError(error.message ?? "That did not work. Try again.");
            setState("error");
          } else setState("sent");
        }}
        className="space-y-3"
      >
        <label htmlFor="email" className="block text-[15px] font-bold">
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-xl border border-line-strong px-4 py-3 text-[17px] outline-none focus:border-accent"
        />
        <button type="submit" className={`${buttonSolid} w-full py-3 text-base`} disabled={state === "sending"}>
          {state === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        <p aria-live="polite" className="text-[15px]">
          {state === "sent" ? (
            <span className="text-body">
              Check your email for a link. It works once and expires in 15 minutes.
              {devMail ? (
                <>
                  {" "}
                  In development the link is not emailed: open{" "}
                  <a href="/dev/mail" className="font-bold text-accent hover:underline">
                    the dev mailbox
                  </a>
                  .
                </>
              ) : null}
            </span>
          ) : state === "error" ? (
            <span className="font-semibold text-warn">{error}</span>
          ) : null}
        </p>
      </form>

      {github ? (
        <>
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <button
            type="button"
            className={`${buttonOutline} w-full py-3 text-base`}
            onClick={() => authClient.signIn.social({ provider: "github", callbackURL: next, newUserCallbackURL: welcome })}
          >
            Continue with GitHub
          </button>
        </>
      ) : null}
    </div>
  );
}
