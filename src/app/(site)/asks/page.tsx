// Asks (App-Asks): the list of questions, by state (Open, Closed, Yours) and sorted Hot, New or Top.
// Anyone can read; members ask, answer, vote and save.
import Link from "next/link";
import { AskCardView, recentSummary } from "@/components/asks/ask-card";
import { AskComposer } from "@/components/asks/ask-composer";
import { SignInLink } from "@/components/report/sign-in-link";
import { AsksRail } from "@/components/asks/asks-rail";
import { HeaderSearch } from "@/components/asks/header-search";
import { Columns } from "@/components/shell";
import { ASK_TOPICS, listAsks, type AskSort, type AskTab } from "@/lib/asks";
import { getViewer } from "@/lib/viewer";

export const metadata = { title: "Asks" };

const TABS: { key: AskTab; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
  { key: "yours", label: "Yours" },
];
const SORTS: { key: AskSort; label: string }[] = [
  { key: "hot", label: "Hot" },
  { key: "new", label: "New" },
  { key: "top", label: "Top" },
];
const EMPTY: Record<AskTab, string> = {
  open: "Nothing open right now.",
  closed: "No solved questions yet.",
  yours: "You have not asked anything yet.",
};

function href(tab: AskTab, sort: AskSort) {
  const p = new URLSearchParams();
  if (tab !== "open") p.set("tab", tab);
  if (sort !== "hot") p.set("sort", sort);
  const q = p.toString();
  return q ? `/asks?${q}` : "/asks";
}

export default async function AsksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, viewer] = await Promise.all([searchParams, getViewer()]);
  const tab: AskTab = sp.tab === "closed" || sp.tab === "yours" ? sp.tab : "open";
  const sort: AskSort = sp.sort === "new" || sp.sort === "top" ? sp.sort : "hot";
  const { items, counts, all } = await listAsks(viewer?.id ?? null, tab, sort);
  const signedIn = Boolean(viewer);

  const main = (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 pt-4 backdrop-blur">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">Asks</h1>
            <p className="text-sm text-muted">Ask anything about Drupal. The community answers.</p>
          </div>
          {signedIn ? (
            <AskComposer topics={ASK_TOPICS} signedIn startOpen={sp.ask === "1"} />
          ) : (
            <SignInLink next="/asks?ask=1" className="shrink-0 text-sm font-semibold text-accent hover:underline">
              Sign in to ask a question
            </SignInLink>
          )}
        </div>
        <div className="mt-3">
          <HeaderSearch signedIn={signedIn} />
        </div>
        <nav aria-label="Questions by state" className="mt-2 flex gap-6">
          {TABS.filter((t) => t.key !== "yours" || signedIn).map((t) => {
            const on = t.key === tab;
            return (
              <Link
                key={t.key}
                href={href(t.key, sort)}
                aria-current={on ? "page" : undefined}
                className={`relative py-3 text-[15px] ${on ? "font-bold text-ink" : "font-medium text-muted hover:text-ink"}`}
              >
                {t.label} ({counts[t.key]})
                <span aria-hidden className={`absolute inset-x-0 bottom-0 h-1 rounded ${on ? "bg-accent" : "bg-transparent"}`} />
              </Link>
            );
          })}
        </nav>
      </header>
      <div className="space-y-3 px-3 py-3">
        <div role="group" aria-label="Sort questions" className="flex items-center gap-2 px-2">
          <span className="text-[13.5px] font-semibold text-muted">Sort by</span>
          {SORTS.map((s) => {
            const on = s.key === sort;
            return (
              <Link
                key={s.key}
                href={href(tab, s.key)}
                aria-current={on ? "true" : undefined}
                className={`rounded-full border px-3.5 py-1 text-[13.5px] font-bold ${on ? "border-accent-line bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"}`}
              >
                {s.label}
              </Link>
            );
          })}
        </div>
        {items.length ? (
          items.map((a) => <AskCardView key={a.id} a={a} signedIn={signedIn} />)
        ) : (
          <p className="rounded-2xl border border-line bg-white px-5 py-6 text-[15px] text-muted">
            {tab === "yours" && !signedIn ? "Sign in to see your questions." : EMPTY[tab]}
          </p>
        )}
      </div>
    </>
  );

  return <Columns main={main} rail={<AsksRail summaries={all.map(recentSummary)} />} railLabel="Recent asks and about Asks" />;
}
