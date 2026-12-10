// Small pieces shared by the live room's server and client components.
import Link from "next/link";
import { initials } from "@/components/ui";

export function Avatar({ name, size = 36, me = false }: { name: string; size?: 36 | 40; me?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-bold ${size === 40 ? "h-10 w-10 text-sm" : "h-9 w-9 text-xs"} ${
        me ? "bg-accent text-white" : "bg-accent-soft text-accent-deep"
      }`}
    >
      {initials(name)}
    </span>
  );
}

// The green tick: a role an editor checked. The title says what it was checked against.
export function Tick({ title }: { title: string }) {
  return (
    <span title={title} className="inline-flex shrink-0">
      <svg viewBox="0 0 24 24" role="img" aria-label={title} className="h-[17px] w-[17px]">
        <circle cx="12" cy="12" r="11" className="fill-tick" />
        <path d="M7 12.4l3.3 3.3L17.2 8.8" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

// A name that links to the member's profile when they have one.
export function PersonName({ name, slug, className = "" }: { name: string; slug: string | null; className?: string }) {
  return slug ? (
    <Link href={`/people/${slug}`} className={`text-ink hover:underline ${className}`}>
      {name}
    </Link>
  ) : (
    <span className={className}>{name}</span>
  );
}
