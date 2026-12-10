// App-Live: the room for one event day. ?day=2 opens another day; sessions anchor as #session-{id}.
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FollowButton } from "@/components/follow-button";
import { PresenceButton } from "@/components/live/presence-button";
import { RoomHost } from "@/components/live/room-host";
import { EarlierCard, LaterList, NowCard, type CardContext } from "@/components/live/session-card";
import { WhoIsHere } from "@/components/live/who-is-here";
import { Columns } from "@/components/shell";
import { SampleTag } from "@/components/ui";
import { formatShortDate } from "@/lib/dates";
import { eventDates, eventName, getRoom } from "@/lib/live";
import { getViewer } from "@/lib/viewer";

type Props = { params: Promise<{ event: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props) {
  const { event } = await params;
  const name = await eventName(event);
  return { title: name ? `${name}, live room` : "Live room" };
}

export default async function LiveRoomPage({ params, searchParams }: Props) {
  const [{ event: slug }, sp, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const everyone = one(sp.here) === "all";
  const room = await getRoom(slug, { day: one(sp.day), viewer, everyoneHere: everyone });
  if (!room) notFound();
  const ev = room.event;
  const here = `/live/${ev.slug}?day=${room.day.n}`;
  const signIn = `/sign-in?next=${encodeURIComponent(here)}`;
  const c: CardContext = {
    eventSlug: ev.slug,
    signedIn: Boolean(viewer),
    viewerName: viewer?.name ?? null,
    tickOn: ev.openedOn ? formatShortDate(ev.openedOn) : null,
  };
  const daySessions = room.now.length + room.later.length + room.earlier.length;

  const main = (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 backdrop-blur">
        <div className="flex items-center gap-3.5 pt-2 pr-5 pb-1 pl-2.5">
          <Link href="/" aria-label="Back to Today's edition" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-wash">
            <ArrowLeft aria-hidden className="h-[22px] w-[22px]" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">{ev.name}</h1>
            <p className="text-sm text-muted">
              {ev.open ? `Live room · Day ${room.day.n} of ${room.days.length} · ${room.day.long}` : `Live room · ${eventDates(ev.startsOn, ev.endsOn)}`}
            </p>
          </div>
          {ev.isSample ? <SampleTag /> : null}
          {viewer ? (
            <FollowButton subjectId={ev.subjectId} name={ev.name} followed={ev.followed} />
          ) : (
            <Link href={signIn} className="shrink-0 text-sm font-bold text-accent hover:underline">
              Sign in to follow
            </Link>
          )}
        </div>
        {ev.open ? (
          <nav aria-label="Event days" className="flex">
            {room.days.map((d) => {
              const current = d.n === room.day.n;
              return (
                <Link
                  key={d.n}
                  href={`/live/${ev.slug}?day=${d.n}`}
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-[52px] flex-1 justify-center text-[15px] hover:bg-wash ${current ? "font-bold text-ink" : "items-center font-medium text-muted"}`}
                >
                  {current ? (
                    <span className="relative flex items-center">
                      {d.tab}
                      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 rounded bg-accent" />
                    </span>
                  ) : (
                    d.tab
                  )}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </header>

      <div className="space-y-4 px-3 py-4">
        <section aria-label="About this room" className="flex flex-col gap-3 rounded-[20px] border border-line bg-white px-5 py-4">
          <RoomHost ev={ev} />
          <p className="text-[15px] leading-relaxed text-body">
            Each session has its own thread. Replies follow the same rules as article threads, and editors pick the best for tomorrow&apos;s edition.
          </p>
          {ev.open ? (
            viewer ? (
              <PresenceButton eventId={ev.id} here={room.here.me} />
            ) : (
              <p className="border-t border-line pt-3 text-[15px] text-body">
                <Link href={signIn} className="font-bold text-accent hover:underline">
                  Sign in to show that you&apos;re here
                </Link>
                . Only people who choose to are listed.
              </p>
            )
          ) : null}
        </section>

        {!ev.open ? (
          <section className="rounded-[20px] border border-line bg-white px-5 py-5">
            <h2 className="text-lg font-extrabold">The room is not open yet</h2>
            <p className="mt-1 text-[15px] text-body">The room opens on the first morning, once the programme is published.</p>
          </section>
        ) : daySessions === 0 ? (
          <section className="rounded-[20px] border border-line bg-white px-5 py-5">
            <h2 className="text-lg font-extrabold">No sessions on this day</h2>
            <p className="mt-1 text-[15px] text-body">The published programme has nothing on {room.day.long}.</p>
          </section>
        ) : (
          <>
            {room.now.map((s) => (
              <NowCard key={s.id} s={s} c={c} />
            ))}
            <LaterList sessions={room.later} heading={room.day.isToday ? "Later today" : "Sessions"} />
            {room.earlier.map((s) => (
              <EarlierCard key={s.id} s={s} c={c} />
            ))}
          </>
        )}
      </div>
    </>
  );

  const rail = ev.open ? (
    <WhoIsHere
      here={room.here}
      viewerName={viewer?.name ?? null}
      signedIn={Boolean(viewer)}
      isSample={ev.isSample}
      everyoneHref={`${here}&here=all#who-is-here`}
      showingAll={everyone}
    />
  ) : (
    <section aria-labelledby="h-when" className="rounded-2xl border border-line bg-white px-5 py-4">
      <h2 id="h-when" className="text-xl font-extrabold tracking-tight">
        When and where
      </h2>
      <p className="mt-1 text-[15px] text-body">{eventDates(ev.startsOn, ev.endsOn)}</p>
      <p className="text-[15px] text-body">{ev.online ? "Online" : (ev.city ?? "[City to confirm]")}</p>
      <p className="mt-2 text-sm text-muted">Times in the room are local to the event.</p>
    </section>
  );

  return <Columns main={main} rail={rail} railLabel={ev.open ? "Who is here" : "About this event"} />;
}
