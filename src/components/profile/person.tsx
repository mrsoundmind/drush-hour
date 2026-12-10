// A member's name as it appears beside their posts: initials, name (linking to the profile), the green tick
// when an editor checked their role, and the byline. Server-safe: no hooks.
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import type { ReactNode } from "react";

export function Avatar({ initials, size = "md", solid = false }: { initials: string; size?: "sm" | "md" | "lg" | "xl"; solid?: boolean }) {
  const s = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg", xl: "h-20 w-20 text-2xl" }[size];
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold ${s} ${solid ? "bg-accent text-white" : "bg-accent-soft text-accent-deep"}`}>
      {initials}
    </span>
  );
}

// The green tick: shown only for a role an editor checked against a public source. The title says what and when.
export function Tick({ title, className = "h-[18px] w-[18px]" }: { title: string; className?: string }) {
  return (
    <span title={title} className="inline-flex shrink-0 text-tick">
      <BadgeCheck aria-hidden className={className} strokeWidth={2.2} />
      <span className="sr-only">{title}</span>
    </span>
  );
}

export function PersonName({ name, slug, className = "font-bold text-ink" }: { name: string; slug: string | null; className?: string }) {
  return slug ? (
    <Link href={`/people/${slug}`} className={`${className} hover:underline`}>
      {name}
    </Link>
  ) : (
    <span className={className}>{name}</span>
  );
}

// "{avatar} Name {tick} Byline · Posted 2 Dec 2026"
export function Byline({
  person,
  fallbackName = "Member",
  after,
}: {
  person: { name: string; slug: string | null; initials: string; byline: string; tick: { title: string } | null } | null;
  fallbackName?: string;
  after?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-muted">
      <Avatar initials={person?.initials ?? "?"} size="sm" />
      <PersonName name={person?.name ?? fallbackName} slug={person?.slug ?? null} />
      {person?.tick ? <Tick title={person.tick.title} className="h-4 w-4" /> : null}
      {person?.byline ? <span>{person.byline}</span> : null}
      {after}
    </div>
  );
}

export function Pill({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "plain" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${
        tone === "accent" ? "bg-accent-soft text-accent-deep" : "border border-line-strong text-muted"
      }`}
    >
      {children}
    </span>
  );
}
