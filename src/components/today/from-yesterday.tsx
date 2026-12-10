// LV-04 on Today: "From yesterday's room". Up to three of the most-tagged session replies from the event day
// before today, then the busiest sessions, each linking to its thread. Shown only when a room was open yesterday.
import { ArrowRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { Avatar, PersonName, Tick } from "@/components/live/bits";
import { TAG_LABELS } from "@/components/live/constants";
import { SampleTag } from "@/components/ui";
import type { YesterdaysRoom } from "@/lib/live";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function excerpt(body: string, max = 260) {
  return body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body;
}

export function FromYesterday({ room }: { room: YesterdaysRoom }) {
  const one = room.rooms.length === 1 ? room.rooms[0] : null;
  const sample = room.rooms.some((r) => r.isSample);
  return (
    <section aria-labelledby="from-yesterday" className="flex flex-col gap-3 rounded-[20px] border border-line bg-white px-5 pt-[18px] pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="from-yesterday" className="text-xs font-bold tracking-[0.08em] text-accent uppercase">
          From yesterday&apos;s room
        </h2>
        {sample ? (
          <span className="ml-auto">
            <SampleTag />
          </span>
        ) : null}
      </div>
      <p className="text-sm text-muted">
        {one
          ? `${one.name} · Day ${one.dayN} · ${one.long.replace(",", "")}. The replies members tagged most, each with its thread.`
          : `${room.rooms.map((r) => r.name).join(" and ")}, yesterday. The replies members tagged most, each with its thread.`}
      </p>

      {room.items.length ? (
        <ol className="divide-y divide-line">
          {room.items.map((it) =>
            it.kind === "reply" ? (
              <li key={it.key} className="flex gap-3 py-3">
                <Avatar name={it.author.name} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-[15px] font-bold">
                    <PersonName name={it.author.name} slug={it.author.slug} />
                    {it.author.tick ? <Tick title={it.author.tick} /> : null}
                    {it.author.line ? <span className="text-[13.5px] font-normal text-muted">· {it.author.line}</span> : null}
                  </p>
                  <p className="text-[13.5px] text-muted">
                    In {it.sessionTitle}
                    {one ? "" : ` · ${it.eventName}`}
                  </p>
                  <blockquote className="mt-1.5 text-[15px] leading-relaxed break-words">{excerpt(it.body)}</blockquote>
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13.5px] text-body">
                    {TAG_LABELS.filter(({ tag }) => it.counts[tag] > 0).map(({ tag, label }) => (
                      <span key={tag}>
                        {label} <span className="font-bold text-ink">{it.counts[tag]}</span>
                      </span>
                    ))}
                  </p>
                  <Link href={it.href} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-bold text-accent hover:underline">
                    Read the thread
                    <span className="sr-only">: {it.sessionTitle}</span>
                    <ArrowRight aria-hidden className="h-4 w-4" />
                  </Link>
                </div>
              </li>
            ) : (
              <li key={it.key} className="flex gap-3 py-3">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-strong text-muted">
                  <MessageCircle className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] text-muted">
                    {it.time}
                    {it.place ? ` · ${it.place}` : ""}
                    {one ? "" : ` · ${it.eventName}`}
                  </p>
                  <p className="text-[16px] leading-snug font-bold">{it.sessionTitle}</p>
                  <p className="text-[13.5px] text-muted">
                    {it.replies ? `${plural(it.replies, "reply", "replies")}${it.tags ? ` · ${plural(it.tags, "tag", "tags")}` : ""}` : "No replies in its thread yet"}
                  </p>
                  <Link href={it.href} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[14.5px] font-bold text-accent hover:underline">
                    Open the session thread
                    <span className="sr-only">: {it.sessionTitle}</span>
                    <ArrowRight aria-hidden className="h-4 w-4" />
                  </Link>
                </div>
              </li>
            ),
          )}
        </ol>
      ) : (
        <p className="text-[15px] text-body">The room had no sessions yesterday.</p>
      )}

      <div className="flex flex-wrap gap-x-4 border-t border-line pt-1">
        {room.rooms.map((r) => (
          <Link key={r.slug} href={`/live/${r.slug}?day=${r.dayN}`} className="flex min-h-11 items-center gap-1.5 text-[14.5px] font-bold text-accent hover:underline">
            {room.rooms.length > 1 ? `Open ${r.name}, Day ${r.dayN}` : `Open the room for Day ${r.dayN}`}
            <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        ))}
      </div>
    </section>
  );
}
