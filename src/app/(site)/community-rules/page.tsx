// The community rules (MO-01, MO-03): the numbered rules a removal cites, from src/components/thread/rules.ts.
// Rule 2 is the boards' wording; the rest are drafts until the owner confirms them.
import Link from "next/link";
import { ModerationRail } from "@/components/report/moderation-rail";
import { Columns } from "@/components/shell";
import { RULES } from "@/components/thread/rules";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Community rules", description: "The rules for replies, answers and profiles on Drush Hour, and what happens when one is broken." };

export default function CommunityRulesPage() {
  const main = (
    <>
      <PageHeader title="Community rules" sub="For replies, questions, answers and profiles" />
      <div className="space-y-3 px-3 py-3">
        <p role="note" className="rounded-2xl border border-warn/30 bg-warn-soft px-5 py-3 text-[15px] font-semibold text-warn">
          Draft rules, to be confirmed by the owner.
        </p>
        <Card className="px-6 py-6" label="The rules">
          <p className="text-[15.5px] leading-7 text-body">
            Drush Hour is for people who build and run Drupal sites. These rules keep the conversation useful. An editor applies them, and every removal names the rule it breaks.
          </p>
          <ol className="mt-5 space-y-5">
            {RULES.map((r) => (
              <li key={r.n} id={`rule-${r.n}`} className="flex scroll-mt-24 gap-4">
                <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-extrabold text-accent-deep">
                  {r.n}
                </span>
                <div>
                  <h2 className="text-lg leading-7 font-extrabold">
                    <span className="sr-only">Rule {r.n}: </span>
                    {r.text}
                  </h2>
                  <p className="mt-1 text-[15.5px] leading-7 text-body">{r.more}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
        <Card className="px-6 py-6" label="When a rule is broken">
          <h2 className="text-xl font-extrabold">When a rule is broken</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[15.5px] leading-7 text-body">
            <li>Anyone signed in can report a post. An editor reads every report. The person who posted it never sees who reported it.</li>
            <li>If the editor removes it, its author is told which rule it broke, and the reporter is told what was decided.</li>
            <li>
              You can appeal a removal once. Another editor looks at it again and decides, with a note.{" "}
              <Link href="/appeals" className="font-semibold text-accent hover:underline">
                Your appeals
              </Link>
            </li>
            <li>Illegal content is taken down as soon as an editor confirms it, and reported where the law requires it.</li>
          </ul>
          <p className="mt-4 text-[15px] text-body">
            More on who reads what:{" "}
            <Link href="/how-replies-are-checked" className="font-semibold text-accent hover:underline">
              How replies are checked
            </Link>
            .
          </p>
        </Card>
      </div>
    </>
  );
  return <Columns main={main} rail={<ModerationRail current="/community-rules" />} railLabel="How moderation works" />;
}
