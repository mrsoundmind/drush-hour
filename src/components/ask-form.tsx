"use client";
// Search box (AA-01). Searches are written as plain questions; the answer cites the articles it comes from.
import { useActionState, useRef } from "react";
import { Search } from "lucide-react";
import { ask, type AskState } from "@/app/actions";
import { submitWithoutReset } from "./submit-without-reset";

export function AskForm({ defaultValue = "", examples = [] }: { defaultValue?: string; examples?: string[] }) {
  const [state, action, pending] = useActionState<AskState, FormData>(ask, {});
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="rounded-2xl border border-line bg-white p-2">
      <form ref={form} action={action} onSubmit={submitWithoutReset(action)} role="search">
        <label htmlFor="question" className="sr-only">
          Search Drush Hour
        </label>
        <div className="flex items-center gap-2">
          <Search aria-hidden className="ml-2 h-5 w-5 shrink-0 text-muted" />
          <input
            ref={input}
            id="question"
            name="question"
            type="search"
            defaultValue={defaultValue}
            placeholder="Search Drush Hour"
            maxLength={300}
            required
            aria-describedby="ask-help"
            aria-invalid={state.error ? true : undefined}
            className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[17px] outline-none placeholder:text-faint"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-full bg-accent px-5 py-2.5 text-[15px] font-bold text-white hover:bg-accent-deep disabled:opacity-60"
          >
            {pending ? "Searching…" : "Search"}
          </button>
        </div>
        <p id="ask-help" className="px-3 pt-1 pb-1 text-sm text-muted" aria-live="polite">
          {state.error ? <span className="font-semibold text-warn">{state.error}</span> : pending ? "Searching Drush Hour articles…" : "Answers use only what Drush Hour has published."}
        </p>
      </form>
      {examples.length ? (
        <div className="border-t border-line px-3 pt-2 pb-1">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">Try a search</p>
          <ul className="mt-1.5 space-y-1">
            {examples.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!input.current || !form.current) return;
                    input.current.value = q;
                    form.current.requestSubmit();
                  }}
                  className="text-left text-[15px] text-accent-deep hover:underline disabled:opacity-60"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
