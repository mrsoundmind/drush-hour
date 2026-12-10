// "Hosted by Aisha Rahman, Organiser, [DrupalCon name] · Run with the organisers' agreement".
import type { EventHeader } from "@/lib/live";
import { Avatar, PersonName, Tick } from "./bits";

export function RoomHost({ ev }: { ev: EventHeader }) {
  if (!ev.host) return null;
  return (
    <div className="flex items-center gap-3">
      <Avatar name={ev.host.name} size={40} />
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-[15px]">
          <span className="text-muted">Hosted by</span>
          <PersonName name={ev.host.name} slug={ev.host.slug} className="font-bold" />
          {ev.host.tickTitle ? <Tick title={ev.host.tickTitle} /> : null}
        </span>
        <span className="block text-[13.5px] text-muted">
          {ev.host.role ? <span className="font-semibold text-body">{ev.host.role}</span> : null}
          {ev.host.role ? " · " : ""}Run with the organisers&apos; agreement
        </span>
      </div>
    </div>
  );
}
