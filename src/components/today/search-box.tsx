"use client";
// The search box in Today's centre header (decision 2). A search is a plain question: it runs the same search as
// the Search page and lands there with the answer and its sources. Signed out, it leads to sign-in first.
// It sits on the header's one row and fills the space between the greeting and Edit follows (board E4, 5 Dec);
// it never gets narrower than 200 px, so the greeting shortens first.
import { Search } from "lucide-react";
import { useActionState } from "react";
import { ask, type AskState } from "@/app/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";

const PILL =
  "flex min-h-12 w-full items-center gap-2.5 rounded-full border border-[#E2E8F0] bg-[#EEF1F5] px-4 focus-within:border-accent focus-within:bg-white focus-within:outline-3 focus-within:outline-accent/25";
const INPUT = "min-h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:cursor-pointer";

export function TodaySearch({ signedIn }: { signedIn: boolean }) {
  if (!signedIn) {
    // The words are not sent anywhere: signing in comes first, then the Search page.
    return (
      <div className="min-w-[200px] flex-1">
        <form role="search" action="/sign-in" data-tour="search" className={PILL} title="Members can search Drush Hour">
          <input type="hidden" name="next" value="/search" />
          <Search aria-hidden className="h-5 w-5 shrink-0 text-muted" />
          <input id="dh-search" type="search" aria-label="Search Drush Hour" placeholder="Search Drush Hour" className={INPUT} />
        </form>
      </div>
    );
  }
  return <MemberSearch />;
}

function MemberSearch() {
  const [state, action, pending] = useActionState<AskState, FormData>(ask, {});
  return (
    <div className="min-w-[200px] flex-1">
      <form role="search" action={action} onSubmit={submitWithoutReset(action)} data-tour="search" className={PILL}>
        <Search aria-hidden className="h-5 w-5 shrink-0 text-muted" />
        <input
          id="dh-search"
          name="question"
          type="search"
          aria-label="Search Drush Hour"
          placeholder="Search Drush Hour"
          maxLength={300}
          required
          aria-invalid={state.error ? true : undefined}
          aria-describedby="dh-search-status"
          className={INPUT}
        />
      </form>
      <p id="dh-search-status" aria-live="polite" className="text-sm empty:hidden">
        {state.error ? <span className="mt-1 block font-semibold text-warn">{state.error}</span> : pending ? <span className="mt-1 block text-muted">Searching Drush Hour…</span> : null}
      </p>
    </div>
  );
}
