// Today's right column (Onboarding-Today board, decision 1): Your follows, Rising in {topic}, Open Asks.
// No search box and no Recent posts here: the search sits in the centre header.
import Link from "next/link";
import { FollowButton } from "@/components/follow-button";
import { Card, initials } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import type { OpenAsk, Rising } from "@/lib/today";

function joinNames(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function YourFollows({ names, projects }: { names: string[]; projects: string[] }) {
  return (
    <Card className="flex flex-col gap-3 px-5 py-4" label="Your follows">
      <h2 className="text-xl font-extrabold tracking-tight">Your follows</h2>
      {names.length ? (
        <>
          <ul className="flex flex-wrap gap-2">
            {names.map((n) => (
              <li key={n} className="rounded-full border border-accent-line bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent-deep">
                {n}
              </li>
            ))}
          </ul>
          <p className="text-sm leading-normal text-muted">
            These set the order of your edition.
            {projects.length ? ` ${joinNames(projects)} security alerts come to you by email.` : null}
          </p>
        </>
      ) : (
        <p className="text-sm leading-normal text-muted">You do not follow anything yet. Follows set the order of your edition.</p>
      )}
      <Link href="/follows" className="flex min-h-11 items-center text-[14.5px] font-bold text-accent hover:underline">
        Edit follows
      </Link>
    </Card>
  );
}

export function RisingCard({ rising, viewerId }: { rising: Rising; viewerId: string | null }) {
  return (
    <section aria-labelledby="rising-title" className="flex flex-col rounded-2xl border border-line bg-white pt-4 pb-2">
      <h2 id="rising-title" className="mx-5 mb-1.5 text-xl font-extrabold tracking-tight">
        Rising in {rising.topic}
      </h2>
      <ol>
        {rising.rows.map((r) => (
          <li key={r.userId} className="flex items-center gap-3 px-5 py-2.5">
            <span aria-hidden className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">
              {initials(r.name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              {r.slug ? (
                <Link href={`/people/${r.slug}`} className="truncate text-[15px] font-bold text-ink hover:underline">
                  {r.name}
                </Link>
              ) : (
                <span className="truncate text-[15px] font-bold">{r.name}</span>
              )}
              <span className="flex items-center gap-1.5 text-[13.5px] text-muted">
                +{r.points} this week
                {r.isNew ? <span className="rounded-full bg-accent-soft px-2 text-[11.5px] font-bold text-accent-deep">New</span> : null}
              </span>
            </span>
            {viewerId && r.subjectId && r.userId !== viewerId ? <FollowButton subjectId={r.subjectId} name={r.name} followed={r.followed} /> : null}
          </li>
        ))}
      </ol>
      {viewerId ? null : (
        <Link href="/sign-in?next=%2F" className="flex min-h-11 items-center px-5 text-[14.5px] font-semibold text-accent hover:underline">
          Sign in to follow members
        </Link>
      )}
      <Link
        href={`/rising?topic=${encodeURIComponent(rising.topicSlug)}`}
        className="flex min-h-11 items-center px-5 text-[14.5px] font-semibold text-accent hover:underline"
      >
        Show the full list
        <span className="sr-only">: Rising in {rising.topic} this week</span>
      </Link>
    </section>
  );
}

export function OpenAsksCard({ asks }: { asks: OpenAsk[] }) {
  return (
    <section aria-labelledby="open-asks-title" className="flex flex-col rounded-2xl border border-line bg-white pt-4 pb-1.5">
      <h2 id="open-asks-title" className="mx-5 mb-1.5 text-xl font-extrabold tracking-tight">
        Open Asks
      </h2>
      {asks.length ? (
        <ul>
          {asks.map((a, i) => (
            <li key={a.id} className={i ? "border-t border-line" : ""}>
              <Link href={`/asks/${a.id}`} className="flex flex-col gap-[3px] px-5 py-3 text-ink hover:bg-wash">
                <span className="text-[13px] text-muted">
                  {a.topic} · {a.answers} {a.answers === 1 ? "answer" : "answers"}
                </span>
                <span className="text-[15px] leading-snug font-bold">{a.title}</span>
                <span className="text-[13px] text-muted">Posted {formatShortDate(a.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-2 text-sm text-muted">Nothing is waiting for an answer right now.</p>
      )}
      <Link href="/asks" className="flex min-h-11 items-center px-5 text-[14.5px] font-semibold text-accent hover:underline">
        Show all Asks
      </Link>
    </section>
  );
}
