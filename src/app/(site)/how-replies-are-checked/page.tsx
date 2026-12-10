// How replies are checked: the first three replies held, role checks, the Top insight, On the record, reports,
// AI triage (it only suggests) and appeals. Plain words, for members and for anyone deciding whether to join.
import Link from "next/link";
import { ModerationRail } from "@/components/report/moderation-rail";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "How replies are checked", description: "Who reads replies on Drush Hour, what an editor decides, and how to appeal." };

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  {
    id: "first-replies",
    title: "Your first three replies are read first",
    body: (
      <>
        A new member&apos;s first three replies, on articles and in live sessions, wait for an editor before anyone else sees them. The same goes for a new member&apos;s first
        three answers in Asks. You can see your own while it waits. Once three are published, your replies go live straight away. If an editor sends one back, you get
        their note and nothing is published.
      </>
    ),
  },
  {
    id: "role-checks",
    title: "Role checks and the green tick",
    body: (
      <>
        You can ask for a role to be checked, such as maintaining a project. An editor checks it against a public source, such as the project&apos;s page on drupal.org.
        Once confirmed, a green tick shows after your name, with what was checked and when. If it cannot be confirmed, you are told what would prove it.
      </>
    ),
  },
  {
    id: "top-insight",
    title: "The Top insight",
    body: <>An editor can pin one reply under an article as the Top insight: the reply that adds most to it. It shows at the top of the thread, marked as pinned by the editor.</>,
  },
  {
    id: "on-the-record",
    title: "On the record",
    body: (
      <>
        An editor can mark a reply On the record when it is a statement worth keeping, for example from a maintainer or the person an article is about. It earns its
        author 15 Standing, with a receipt.
      </>
    ),
  },
  {
    id: "reports",
    title: "Reports",
    body: (
      <>
        Anyone signed in can report a reply, a question, an answer, a profile or a company page, or any page by its link. An editor reads every report and decides
        whether it breaks one of the{" "}
        <Link href="/community-rules" className="font-semibold text-accent hover:underline">
          community rules
        </Link>
        . The person who posted it never sees who reported it. You are told what was decided.
      </>
    ),
  },
  {
    id: "ai-triage",
    title: "AI only suggests",
    body: (
      <>
        Claude reads new reports and held replies and suggests to the editor whether to remove or keep each one, with its reason. The editor sees the suggestion marked
        as such. It is never acted on by itself: a person makes every decision.
      </>
    ),
  },
  {
    id: "appeals",
    title: "Appeals",
    body: (
      <>
        If your post was removed, or your role was not confirmed, you can appeal once. Every notice of a removal has a link to do it. Another editor, not the one who
        decided first where possible, looks at it again. They either keep the decision or overturn it, and tell you why. If it is overturned, your post goes back up
        at once.{" "}
        <Link href="/appeals" className="font-semibold text-accent hover:underline">
          Your appeals
        </Link>
      </>
    ),
  },
];

export default function HowRepliesAreCheckedPage() {
  const main = (
    <>
      <PageHeader title="How replies are checked" sub="Who reads what, and when" />
      <div className="space-y-3 px-3 py-3">
        <Card className="px-6 py-6" label="How replies are checked">
          <p className="text-[15.5px] leading-7 text-body">Editors read what members post in a few set places. Every decision is logged with its reason, and the member it affects is told.</p>
          <nav aria-label="On this page" className="mt-4">
            <ul className="flex flex-wrap gap-2">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="inline-flex rounded-full border border-line-strong px-3 py-1 text-sm font-semibold text-ink hover:bg-wash">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-6 space-y-6">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`h-${s.id}`} className="scroll-mt-24">
                <h2 id={`h-${s.id}`} className="text-lg font-extrabold">
                  {s.title}
                </h2>
                <p className="mt-1 text-[15.5px] leading-7 text-body">{s.body}</p>
              </section>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
  return <Columns main={main} rail={<ModerationRail current="/how-replies-are-checked" />} railLabel="How moderation works" />;
}
