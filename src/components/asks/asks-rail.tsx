// The Asks right column: Recent asks, About Asks and the rules.
import { SampleTag } from "@/components/ui";
import { RecentAsks, type RecentSummary } from "./recent-asks";

export function AsksRail({ summaries }: { summaries: RecentSummary[] }) {
  return (
    <>
      <RecentAsks summaries={summaries} />
      <section aria-labelledby="h-about" className="rounded-2xl border border-line bg-white px-5 py-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="h-about" className="text-lg font-extrabold">
            About Asks
          </h2>
          <SampleTag />
        </div>
        <p className="mt-2 text-[15px] text-body">
          Ask anything about Drupal: an error, a module choice, a migration, a call for speakers. Members answer and vote, and the best answers rise to the top.
        </p>
        <p className="mt-2 text-[15px] text-body">When you mark an answer as the solution, its author earns 20 Standing in that topic.</p>
        <h3 className="mt-4 text-[15px] font-extrabold">Rules</h3>
        <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 text-[15px] text-body">
          <li>Search first. Your question may already have an answer.</li>
          <li>Say which Drupal version you are on.</li>
          <li>One question per post.</li>
          <li>Be kind. No selling.</li>
          <li>Mark the answer that solved it, so the next person finds it.</li>
        </ol>
      </section>
    </>
  );
}
