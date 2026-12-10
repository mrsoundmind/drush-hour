// Small pieces shared by the thread and the Desk: initials, the green tick, and the person line.
import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck } from "lucide-react";
import type { PersonView, Tick } from "@/lib/thread";
import { initials } from "../ui";

export function Avatar({ name, size = "md", tone = "ink" }: { name: string; size?: "sm" | "md"; tone?: "ink" | "accent" }) {
  const dim = size === "sm" ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm";
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold text-white ${dim} ${tone === "accent" ? "bg-accent" : "bg-ink"}`}>
      {initials(name)}
    </span>
  );
}

// The green tick: an editor checked this role. The title says what was checked and when; screen readers hear it too.
export function TickMark({ tick }: { tick: Tick }) {
  return (
    <span title={tick.title} className="ml-1 inline-flex align-[-3px]">
      <BadgeCheck aria-hidden className="h-[18px] w-[18px] text-tick" strokeWidth={2.2} />
      <span className="sr-only">. {tick.title}.</span>
    </span>
  );
}

export function PersonName({ p }: { p: PersonView }) {
  return (
    <span className="font-bold text-ink">
      {p.profileSlug ? (
        <Link href={`/people/${p.profileSlug}`} className="hover:underline">
          {p.name}
        </Link>
      ) : (
        p.name
      )}
      {p.tick ? <TickMark tick={p.tick} /> : null}
    </span>
  );
}

// "Maintainer, Drupal CMS · Harbour Labs", "Quoted in this article · Site builder · Independent".
export function PersonLine({ p, extra }: { p: PersonView; extra?: ReactNode }) {
  const parts: ReactNode[] = [];
  if (p.tick) parts.push(<span key="role" className="font-semibold text-ink">{p.tick.label}</span>);
  if (p.headline) parts.push(<span key="head">{p.headline}</span>);
  parts.push(
    p.company ? (
      <Link key="co" href={`/companies/${p.company.slug}`} className="hover:underline">
        {p.company.name}
      </Link>
    ) : (
      <span key="co">Independent</span>
    ),
  );
  return (
    <span className="block text-sm text-muted">
      {parts.map((x, i) => (
        <span key={i}>
          {i > 0 ? " · " : null}
          {x}
        </span>
      ))}
      {extra}
    </span>
  );
}

// "2 h ago", "50 min ago". Older than a day: the date alone says enough.
export function ago(d: Date, now: Date): string | null {
  const min = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  return null;
}
