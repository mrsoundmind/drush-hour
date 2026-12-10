// "Live events" tab: a room for each event day that is on now, else the next room, and what is coming up.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SampleTag } from "@/components/ui";
import type { LiveEvents, LiveSession } from "@/lib/today";
import { EventFollow } from "./event-follow";

const fullDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
// "Thursday 3 December 2026", without the comma Intl adds after the weekday.
const longDay = (iso: string) => fullDay.format(at(iso)).replace(",", "");
const dates = (from: string, to: string) => (from === to ? dayMonthYear.format(at(from)) : `${dayMonth.format(at(from))} to ${dayMonthYear.format(at(to))}`);

function SessionBox({ label, s }: { label: string; s: LiveSession }) {
  const by = [s.speaker, s.replies ? `${s.replies} ${s.replies === 1 ? "reply" : "replies"} so far` : null].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-line bg-wash px-3.5 py-3">
      <span className="text-xs font-bold tracking-[0.06em] text-accent-deep uppercase">
        {label} · {s.start} to {s.end}
        {s.place ? ` · ${s.place}` : ""}
      </span>
      <span className="text-base leading-snug font-bold">{s.title}</span>
      {by ? <span className="text-sm text-muted">{by}</span> : null}
    </div>
  );
}

export function LivePanel({ live, sample, signedIn }: { live: LiveEvents; sample: boolean; signedIn: boolean }) {
  const rooms = live.onNow;
  const open = rooms.filter((r) => r.roomOpen);
  return (
    <section aria-labelledby="live-title" className="flex flex-col gap-4 px-3 pt-4 pb-12">
      <div className="flex flex-col gap-1 px-3">
        <div className="flex items-center gap-2">
          <h2 id="live-title" className="text-[19px] font-extrabold tracking-tight">
            Live events
          </h2>
          {sample && (rooms.length || live.comingUp.length) ? (
            <span className="ml-auto">
              <SampleTag />
            </span>
          ) : null}
        </div>
        <p className="text-[14.5px] leading-normal text-muted">
          Rooms for Drupal events that are on now. Each event day gets a room, with a thread for every session, opened by an editor from the event&apos;s
          published programme. The best of each room goes into the next day&apos;s edition.
        </p>
      </div>

      {rooms.length ? <h3 className="mx-3 px-3 pt-1 text-xs font-bold tracking-[0.06em] text-muted uppercase">On now</h3> : null}
      {rooms.map((r) => (
        <article key={r.slug} aria-labelledby={`room-${r.slug}`} className="flex flex-col gap-3 rounded-[20px] border border-line bg-white px-5 pt-[18px] pb-3.5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            {r.roomOpen ? (
              <>
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent ring-4 ring-accent-soft" />
                <span className="font-bold text-accent-deep">Room open</span>
              </>
            ) : (
              <span className="font-bold text-ink">Room not open yet</span>
            )}
            <span aria-hidden>·</span>
            <span>
              Day {r.day} of {r.days}
            </span>
            <span aria-hidden>·</span>
            <span>{longDay(r.dateLabel)}</span>
          </div>
          <h4 id={`room-${r.slug}`} className="text-2xl leading-tight font-extrabold tracking-tight">
            {r.roomOpen ? (
              <Link href={`/live/${r.slug}`} className="text-ink hover:underline">
                {r.name}
              </Link>
            ) : (
              r.name
            )}
          </h4>
          {r.roomOpen ? (
            <>
              <span className="text-sm text-muted">
                {r.present} {r.present === 1 ? "member chose to show they're there" : "members chose to show they're there"}
              </span>
              {r.current ? <SessionBox label="Now" s={r.current} /> : r.next ? <SessionBox label="Next" s={r.next} /> : null}
              {r.later.length ? (
                <ul>
                  {r.later.map((s) => (
                    <li key={`${s.time}-${s.title}`} className="flex gap-3 border-t border-line py-2 text-[14.5px] leading-snug">
                      <span className="w-12 shrink-0 font-bold">{s.time}</span>
                      <span className="text-body">{s.title}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <span className="text-[13.5px] text-muted">Highlights from today go into tomorrow&apos;s edition</span>
                <Link
                  href={`/live/${r.slug}`}
                  className="ml-auto flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-[18px] text-[14.5px] font-bold text-white hover:bg-accent-deep"
                >
                  Open the room
                  <ArrowRight aria-hidden className="h-4 w-4" />
                </Link>
              </div>
            </>
          ) : (
            <p className="text-[15px] text-body">The room opens on the first morning, once the programme is published.</p>
          )}
        </article>
      ))}

      {open.length === 0 ? (
        <article aria-labelledby="no-rooms" className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-white px-5 pt-[18px] pb-4">
          <h3 id="no-rooms" className="text-xl font-extrabold tracking-tight">
            No rooms today
          </h3>
          <p className="text-[15px] leading-relaxed text-body">
            Rooms are open only while an event is on.
            {live.next ? ` The next one opens on ${dayMonthYear.format(at(live.next.startsOn))} for ${live.next.name}.` : null}
          </p>
          {live.next ? (
            signedIn ? (
              <EventFollow subjectId={live.next.subjectId} name={live.next.name} followed={live.next.followed} />
            ) : (
              <Link href="/sign-in?next=%2F" className="flex min-h-11 items-center text-[14.5px] font-bold text-accent hover:underline">
                Sign in to follow {live.next.name}
              </Link>
            )
          ) : null}
          {live.last ? (
            <Link href={`/live/${live.last.slug}`} className="flex min-h-11 w-full items-center gap-1.5 border-t border-line pt-1.5 text-[14.5px] font-bold text-accent hover:underline">
              Last room: {live.last.name}, {dates(live.last.startsOn, live.last.endsOn)}. Read its threads
              <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          ) : null}
        </article>
      ) : null}

      {live.comingUp.length ? (
        <>
          <h3 className="mx-3 px-3 pt-1 text-xs font-bold tracking-[0.06em] text-muted uppercase">Coming up</h3>
          {live.comingUp.map((e) => (
            <article key={e.slug} className="flex flex-col gap-1 rounded-[20px] border border-line bg-white px-5 py-4">
              <h4 className="text-lg font-extrabold tracking-tight">{e.name}</h4>
              <span className="text-sm text-muted">
                {dates(e.startsOn, e.endsOn)} · {e.online ? "Online" : (e.city ?? "[City]")}
              </span>
              <span className="text-sm leading-normal text-body">
                {e.startsOn === e.endsOn ? "One room for the day, with a thread for every session." : "The room opens on the first morning, once the programme is published."}
              </span>
            </article>
          ))}
        </>
      ) : null}

      <p className="px-3 text-sm leading-normal text-muted">
        Running an event?{" "}
        <Link href="/live#run-an-event" className="font-bold text-accent hover:underline">
          Send the programme to the editors
        </Link>{" "}
        and we open a room for each day. A room costs organisers nothing.
      </p>
    </section>
  );
}
