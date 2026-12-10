// Live rooms: events happening now and coming up. Each opens its own room (App-Live).
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FollowButton } from "@/components/follow-button";
import { Columns } from "@/components/shell";
import { Card, PageHeader, SampleTag } from "@/components/ui";
import { formatLongDate } from "@/lib/dates";
import { eventDates, listEvents } from "@/lib/live";
import { getViewer } from "@/lib/viewer";
import { SendProgrammeForm } from "./send-programme-form";

export const metadata = { title: "Live rooms" };

export default async function LivePage() {
  const viewer = await getViewer();
  const events = await listEvents(viewer?.id ?? null);

  const main = (
    <>
      <PageHeader title="Live rooms" sub="Events happening now and coming up. Times in each room are local to the event." />
      <div className="space-y-3 px-3 py-3">
        {events.length === 0 ? (
          <Card className="px-5 py-5">
            <h2 className="text-lg font-extrabold">No events now or coming up</h2>
            <p className="mt-1 text-[15px] text-body">When an event&apos;s programme is published, its room appears here.</p>
          </Card>
        ) : null}
        {events.map((e) => (
          <Card key={e.id} as="article" className="px-5 py-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              {e.state === "live" && e.open ? (
                <span className="flex items-center gap-[7px] font-extrabold text-ink">
                  <span aria-hidden className="h-[17px] w-[17px] rounded-full border-4 border-accent-line bg-accent" />
                  Live now · Day {e.dayN} of {e.dayCount}
                </span>
              ) : (
                <span className="font-bold text-ink">{e.state === "live" ? "On now" : `Starts ${formatLongDate(e.startsOn)}`}</span>
              )}
              <span aria-hidden>·</span>
              <span>{eventDates(e.startsOn, e.endsOn)}</span>
              <span aria-hidden>·</span>
              <span>{e.online ? "Online" : (e.city ?? "[City to confirm]")}</span>
              {e.isSample ? (
                <span className="ml-auto">
                  <SampleTag />
                </span>
              ) : null}
            </div>
            <h2 className="mt-2 text-xl leading-tight font-extrabold tracking-tight">
              <Link href={`/live/${e.slug}`} className="text-ink hover:underline">
                {e.name}
              </Link>
            </h2>
            <p className="mt-1 text-[15px] text-body">
              {e.open
                ? [
                    `${e.sessions} ${e.sessions === 1 ? "session" : "sessions"}, each with its own thread`,
                    e.here ? `${e.here} ${e.here === 1 ? "member" : "members"} showing they're here` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") + "."
                : "The room opens on the first morning, once the programme is published."}
            </p>
            {e.host ? (
              <p className="mt-1 text-sm text-muted">
                Hosted by {e.host.name}
                {e.host.role ? `, ${e.host.role}` : ""}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Link href={`/live/${e.slug}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-accent-deep hover:underline">
                {e.open ? "Open the room" : "See the event"}
                <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
              {viewer ? (
                <FollowButton subjectId={e.subjectId} name={e.name} followed={e.followed} />
              ) : (
                <Link href={`/sign-in?next=${encodeURIComponent("/live")}`} className="text-sm font-bold text-accent hover:underline">
                  Sign in to follow
                  <span className="sr-only"> {e.name}</span>
                </Link>
              )}
            </div>
          </Card>
        ))}
      </div>
    </>
  );

  const rail = (
    <>
      <Card className="px-5 py-4" label="How live rooms work">
        <h2 className="text-xl font-extrabold tracking-tight">How live rooms work</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-body">
          Each event day has a room, and each session has its own thread. Replies follow the same rules as article threads, and editors pick the best for
          tomorrow&apos;s edition.
        </p>
        <p className="mt-2 text-sm text-muted">Only people who choose to are listed as here. Rooms run with the organisers&apos; agreement.</p>
      </Card>
      <section id="run-an-event" aria-labelledby="h-run-an-event" className="scroll-mt-6 rounded-2xl border border-line bg-white px-5 py-4">
        <h2 id="h-run-an-event" className="text-xl font-extrabold tracking-tight">
          Running an event?
        </h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-body">
          Send the programme to the editors and we open a room for each day. A room costs organisers nothing.
        </p>
        {viewer ? (
          <SendProgrammeForm email={viewer.email} />
        ) : (
          <p className="mt-3 text-[15px]">
            <Link href={`/sign-in?next=${encodeURIComponent("/live#run-an-event")}`} className="font-bold text-accent hover:underline">
              Sign in to send a programme
            </Link>
          </p>
        )}
      </section>
    </>
  );

  return <Columns main={main} rail={rail} railLabel="How live rooms work, and sending a programme" />;
}
