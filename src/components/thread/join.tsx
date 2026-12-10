"use client";
// App-Welcome: a signed-out reader can read the whole article. Replying, tagging and following open this prompt,
// which says why joining helps and sends them to sign in, then back to this article.
import Link from "next/link";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { buttonOutline, buttonSolid } from "../ui";

export type JoinReason = "join" | "signin" | "tag" | "reply" | "read" | "follow" | "correct";

const TEXT: Record<JoinReason, [string, string]> = {
  join: ["Join Drush Hour", "Reply to articles, tag what helped you, and follow the people and projects you care about."],
  signin: ["Sign in to Drush Hour", "Use the way you joined. There is no password."],
  tag: ["Join to tag this reply", "Tags tell the author what helped, and earn them Standing when people at other companies agree."],
  reply: ["Join to reply", "People in this article answer here. A moderator reads a new member's first three replies before they go live."],
  read: ["Join to read all {n} replies", "Members see every reply, with the most useful first."],
  follow: ["Join to follow people", "Their replies, and the articles that name them, come to you in the 07:00 edition."],
  correct: ["Join to propose a correction", "Corrections go to the editors, who check them against the source. Accepted ones are logged on the article."],
};

const JoinContext = createContext<(reason: JoinReason) => void>(() => {});

export function JoinProvider({ next, total, children }: { next: string; total: number; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [reason, setReason] = useState<JoinReason>("join");
  const open = useCallback((r: JoinReason) => {
    opener.current = document.activeElement as HTMLElement | null;
    setReason(r);
    ref.current?.showModal();
  }, []);
  const [title, why] = TEXT[reason];
  const href = `/sign-in?next=${encodeURIComponent(next)}`;

  return (
    <JoinContext.Provider value={open}>
      {children}
      <dialog
        ref={ref}
        aria-labelledby="join-title"
        aria-describedby="join-why"
        onClose={() => opener.current?.focus()}
        onClick={(e) => {
          // A click on the backdrop closes it.
          if (e.target === ref.current) ref.current?.close();
        }}
        className="m-auto w-[440px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line-strong bg-white p-0 text-ink backdrop:bg-ink/40"
      >
        <div className="px-7 py-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id="join-title" className="text-[22px] leading-7 font-extrabold tracking-tight">
              {title.replace("{n}", String(total))}
            </h2>
            <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="-mt-1 -mr-2 grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          <p id="join-why" className="mt-2 text-[15px] text-body">
            {why}
          </p>
          <div className="mt-5 space-y-2">
            <Link href={href} className={`${buttonSolid} w-full py-3 text-base`}>
              {reason === "signin" ? "Sign in" : "Join Drush Hour"}
            </Link>
            {reason === "signin" ? null : (
              <p className="text-center text-sm text-muted">
                Already a member?{" "}
                <Link href={href} className="font-bold text-accent hover:underline">
                  Sign in
                </Link>
              </p>
            )}
          </div>
          <p className="mt-4 text-sm text-muted">Free, and no password: sign in with an email link or GitHub. You come back to this article after.</p>
          <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
            By joining you agree to the{" "}
            <Link href="/community-rules" className="font-semibold text-accent hover:underline">
              community rules
            </Link>{" "}
            and the privacy notice [privacy notice: the owner to write and link before launch]. We never post anywhere for you.
          </p>
        </div>
      </dialog>
    </JoinContext.Provider>
  );
}

export function useJoin() {
  return useContext(JoinContext);
}

// A button that opens the join prompt for a reason, styled by the caller.
export function JoinButton({ reason, className, children, label, pressed }: { reason: JoinReason; className?: string; children: ReactNode; label?: string; pressed?: boolean }) {
  const open = useJoin();
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={() => open(reason)} className={className ?? buttonOutline}>
      {children}
    </button>
  );
}
