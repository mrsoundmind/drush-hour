"use client";
// The search pill in the centre column's header (decision 2). It runs the same search as the Search page.
import Link from "next/link";
import { useActionState } from "react";
import { Search } from "lucide-react";
import { ask, type AskState } from "@/app/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";

export function HeaderSearch({ signedIn }: { signedIn: boolean }) {
  const [state, action, pending] = useActionState<AskState, FormData>(ask, {});
  if (!signedIn)
    return (
      <Link
        href="/sign-in?next=%2Fsearch"
        title="Members can search Drush Hour"
        className="flex h-11 items-center gap-2.5 rounded-full border border-line bg-gap px-4 text-[15px] text-muted hover:bg-wash"
      >
        <Search aria-hidden className="h-[18px] w-[18px]" />
        Search Drush Hour
      </Link>
    );
  return (
    <form role="search" action={action} onSubmit={submitWithoutReset(action)}>
      <div className="flex h-11 items-center gap-2.5 rounded-full border border-line bg-gap px-4 focus-within:border-accent focus-within:bg-white">
        <Search aria-hidden className="h-[18px] w-[18px] shrink-0 text-muted" />
        <input
          name="question"
          type="search"
          aria-label="Search Drush Hour"
          placeholder="Search Drush Hour"
          maxLength={300}
          required
          aria-describedby="header-search-status"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
      </div>
      <p id="header-search-status" aria-live="polite" className={`px-4 pt-1 text-sm font-semibold empty:hidden ${pending ? "text-muted" : "text-warn"}`}>
        {pending ? "Searching…" : state.error}
      </p>
    </form>
  );
}
