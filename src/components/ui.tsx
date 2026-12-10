import Link from "next/link";
import type { ReactNode } from "react";

export function SampleTag() {
  return (
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-line-strong px-2 py-0.5 text-xs font-medium text-muted">
      Sample data
    </span>
  );
}

// One post sits on one white surface; grey gaps only between different posts.
export function Card({ children, className = "", as: As = "section", label }: { children: ReactNode; className?: string; as?: "section" | "article" | "div"; label?: string }) {
  return (
    <As aria-label={label} className={`rounded-2xl border border-line bg-white ${className}`}>
      {children}
    </As>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center rounded-md bg-accent-soft px-2 py-0.5 text-sm font-semibold text-accent-deep">{children}</span>;
}

export function ButtonLink({ href, children, variant = "outline" }: { href: string; children: ReactNode; variant?: "outline" | "solid" }) {
  const cls =
    variant === "solid"
      ? "bg-accent text-white hover:bg-accent-deep"
      : "border border-line-strong bg-white text-ink hover:bg-wash";
  return (
    <Link href={href} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${cls}`}>
      {children}
    </Link>
  );
}

export const buttonSolid =
  "inline-flex items-center justify-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-bold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-50";
export const buttonOutline =
  "inline-flex items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 py-2 text-sm font-bold text-ink hover:bg-wash disabled:cursor-not-allowed disabled:opacity-50";

export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-white/95 px-5 py-4 backdrop-blur">
      <div>
        <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">{title}</h1>
        {sub ? <p className="text-sm text-muted">{sub}</p> : null}
      </div>
      {children}
    </header>
  );
}

// A bracketed aside such as "(test)" is left out, so "Full demo (test)" gives "Fd", not "F(".
export function initials(name: string) {
  const letters = name
    .replace(/\([^)]*\)/g, "")
    .replace(/\[|\]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]);
  return (letters[0] ?? "?") + (letters.length > 1 ? letters[letters.length - 1] : "");
}
