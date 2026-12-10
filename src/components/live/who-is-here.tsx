// The room's right column: "Who is here". Only members who chose "Show that I'm here" are listed.
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FollowButton } from "@/components/follow-button";
import { SampleTag } from "@/components/ui";
import type { Room } from "@/lib/live";
import { Avatar, PersonName, Tick } from "./bits";

export function WhoIsHere({
  here,
  viewerName,
  signedIn,
  isSample,
  everyoneHref,
  showingAll,
}: {
  here: Room["here"];
  viewerName: string | null;
  signedIn: boolean;
  isSample: boolean;
  everyoneHref: string;
  showingAll: boolean;
}) {
  const n = here.count;
  return (
    <section id="who-is-here" aria-labelledby="h-here" className="flex flex-col rounded-2xl border border-line bg-white pt-4 pb-1.5">
      <div className="flex items-center justify-between gap-2 px-5">
        <h2 id="h-here" className="text-xl font-extrabold tracking-tight">
          Who is here
        </h2>
        {isSample ? <SampleTag /> : null}
      </div>
      <p className="mx-5 mt-1 mb-1.5 text-sm leading-snug text-muted">
        {n === 0
          ? "Nobody has chosen to show they're here yet."
          : `${n} ${n === 1 ? "member chose" : "members chose"} to show they're here.`}
        {signedIn && n > 0 ? " People you follow come first." : ""}
      </p>
      <ul>
        {here.me && viewerName ? (
          <li className="flex items-center gap-3 px-5 py-2">
            <Avatar name={viewerName} size={40} me />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold">You</span>
              <span className="block text-[13.5px] text-muted">Shown as here until the event ends</span>
            </span>
          </li>
        ) : null}
        {here.people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-5 py-2">
            <Avatar name={p.name} size={40} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[15px] font-bold">
                <PersonName name={p.name} slug={p.slug} className="truncate" />
                {p.checked ? <Tick title={p.checked} /> : null}
              </span>
              <span className="block truncate text-[13.5px] text-muted">{p.line}</span>
            </span>
            {signedIn && p.subjectId ? <FollowButton subjectId={p.subjectId} name={p.name} followed={p.followed} /> : null}
          </li>
        ))}
      </ul>
      {here.more > 0 && !showingAll ? (
        <Link href={everyoneHref} className="mx-5 flex min-h-11 items-center gap-1.5 text-sm font-bold text-accent-deep hover:underline">
          See everyone here
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      ) : null}
    </section>
  );
}
