"use client";
// Step 1 of 3 (Onboarding v2): the member's name, with the reply on the right showing it as they type.
import { ArrowRight } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { saveName, type NameState } from "@/app/welcome/actions";
import { BackLink, footerRow, Panel, primaryButton, screenMain, TextColumn } from "./steps";
import { ReplyPicture } from "./welcome-pictures";

// First letter of the first word and of the last word; one word gives one letter; nothing gives "?".
function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

export function NameStep({ initial, from, next, backHref }: { initial: string; from?: string; next?: string; backHref: string }) {
  const [state, action, pending] = useActionState<NameState, FormData>(saveName, {});
  const [name, setName] = useState(initial);
  const [localError, setLocalError] = useState<string | null>(null);
  // A server error stays until the member types again.
  const [seen, setSeen] = useState(state);
  const [typedSince, setTypedSince] = useState(false);
  if (seen !== state) {
    setSeen(state);
    setTypedSince(false);
  }
  const error = localError ?? (typedSince ? undefined : state.error);
  const input = useRef<HTMLInputElement>(null);
  const shown = name.trim();

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!shown) {
          e.preventDefault();
          setLocalError("Please add your name.");
          input.current?.focus();
        }
      }}
      noValidate
      className="flex flex-1 flex-col"
    >
      {from ? <input type="hidden" name="from" value={from} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <main className={screenMain}>
        <TextColumn kicker="Step 1 of 3" title="What should we call you?" line="Shown on your replies and your Standing card." step={1}>
          <div className="flex max-w-[520px] flex-col gap-2.5 pt-2">
            <label htmlFor="ob-name" className="text-[16px] font-bold">
              Your name
            </label>
            <input
              ref={input}
              id="ob-name"
              name="name"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setLocalError(null);
                setTypedSince(true);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "ob-name-error" : undefined}
              className={`min-h-[68px] w-full rounded-2xl border-2 bg-white px-5 text-[24px] font-semibold text-ink outline-none focus:outline-3 ${
                error ? "border-warn focus:outline-warn/25" : "border-line-strong focus:border-accent focus:outline-accent/25"
              }`}
            />
            {error ? (
              <p id="ob-name-error" role="alert" className="text-[15px] font-semibold text-warn">
                {error}
              </p>
            ) : null}
          </div>
        </TextColumn>
        <Panel>
          <ReplyPicture name={shown || "Your name"} initials={initialsOf(name)} />
        </Panel>
      </main>

      <div className={footerRow}>
        <BackLink href={backHref} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Continue"}
          {pending ? null : <ArrowRight aria-hidden className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </form>
  );
}
