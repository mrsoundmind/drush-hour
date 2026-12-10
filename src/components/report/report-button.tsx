"use client";
// The Report control on every post (MO-01): a small "Report" button that opens a dialog with a reason and an
// optional note. Signed out, there is no button and no form, only "Sign in to report".
// Use it anywhere, in server or client components. Pass signedIn when the page knows it, so the right thing is
// in the first HTML; without it the control asks the session and shows nothing until it knows.
//   <ReportButton target={{ kind: "reply", id: replyId }} label="Report this reply" signedIn={Boolean(viewer)} />
//   <ReportButton target={{ kind: "profile", id: subjectId }} label="Report this profile" signedIn={Boolean(viewer)} />
//   <ReportButton target={{ kind: "url", url: "/live/drupalcon-2026" }} label="Report this page" signedIn={Boolean(viewer)} />
// For "profile" and "company" the id is the subject id.
import { Flag } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { sendReport, type ReportState } from "@/app/(site)/report/actions";
import { authClient } from "@/lib/auth-client";
import { NOTE_MAX, REPORT_REASONS, type ReportTarget } from "./reasons";
import { SignInLink } from "./sign-in-link";
import { buttonOutline, buttonSolid } from "../ui";
import { submitWithoutReset } from "../submit-without-reset";

type Props = { target: ReportTarget; label: string; className?: string; signedIn?: boolean };

const triggerCls =
  "inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-muted hover:bg-wash hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

export function ReportButton(props: Props) {
  if (props.signedIn === undefined) return <FromSession {...props} />;
  return props.signedIn ? <Control {...props} /> : <SignInToReport />;
}

function FromSession(props: Props) {
  const session = authClient.useSession();
  if (session.isPending) return null;
  return session.data ? <Control {...props} /> : <SignInToReport />;
}

function SignInToReport() {
  return (
    <SignInLink className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-muted hover:bg-wash hover:text-ink">
      <Flag aria-hidden className="h-3.5 w-3.5" />
      Sign in to report
    </SignInLink>
  );
}

function Control({ target, label, className }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()} className={className ?? triggerCls}>
        <Flag aria-hidden className="h-3.5 w-3.5" />
        Report
      </button>
      <ReportDialog
        key={round}
        ref={dialog}
        target={target}
        title={label}
        onClosed={(sent) => {
          button.current?.focus();
          // A fresh form next time, once a report went through.
          if (sent) setRound((r) => r + 1);
        }}
      />
    </>
  );
}

// The dialog on its own, for menus that open it from their own item (the reply menu, the Top insight menu).
// Render it for signed-in members only.
export function ReportDialog({
  ref,
  target,
  title,
  onClosed,
}: {
  ref: React.RefObject<HTMLDialogElement | null>;
  target: ReportTarget;
  title: string;
  onClosed?: (sent: boolean) => void;
}) {
  const [state, action, pending] = useActionState<ReportState, FormData>(sendReport, {});
  const titleId = useId();
  const noteId = useId();
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state.error) errorRef.current?.focus();
  }, [state.error, state.at]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => onClosed?.(!!state.ok)}
      className="m-auto w-[460px] max-w-[calc(100vw-2rem)] rounded-2xl border border-line-strong bg-white p-0 text-ink backdrop:bg-ink/40"
    >
      <form action={action} onSubmit={submitWithoutReset(action)} className="px-7 py-6">
        <input type="hidden" name="kind" value={target.kind} />
        {target.id ? <input type="hidden" name="id" value={target.id} /> : null}
        {target.url ? <input type="hidden" name="url" value={target.url} /> : null}
        <h2 id={titleId} className="text-xl font-extrabold">
          {title}
        </h2>
        <p className="mt-1 text-[15px] text-body">
          An editor reads every report and decides. The person who posted it will not see who reported it.{" "}
          <a href="/community-rules" className="font-semibold text-accent hover:underline">
            Community rules
          </a>
        </p>
        {state.ok ? null : (
          <>
            <fieldset className="mt-4">
              <legend className="text-sm font-bold">Why are you reporting it?</legend>
              <div className="mt-2 space-y-1.5">
                {REPORT_REASONS.map((r) => (
                  <label
                    key={r.value}
                    className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3 py-2 text-[15px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
                  >
                    <input type="radio" name="reason" value={r.value} required className="accent-[#4F46E5]" />
                    {r.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor={noteId} className="mt-4 block text-sm font-bold">
              Anything the editor should know? <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id={noteId}
              name="note"
              rows={3}
              maxLength={NOTE_MAX}
              className="mt-1.5 w-full rounded-xl border border-line-strong px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-accent"
            />
          </>
        )}
        <p ref={errorRef} tabIndex={-1} aria-live="polite" className="mt-3 text-[15px] empty:hidden focus:outline-none">
          {state.error ? <span className="font-semibold text-warn">{state.error}</span> : state.ok ? <span className="font-semibold text-ink">{state.ok}</span> : null}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={buttonOutline}>
            {state.ok ? "Close" : "Cancel"}
          </button>
          {state.ok ? null : (
            <button type="submit" disabled={pending} className={buttonSolid}>
              {pending ? "Sending…" : "Send report"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
