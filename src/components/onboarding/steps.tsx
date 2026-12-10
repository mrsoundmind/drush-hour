// Shared pieces of the joining screens (Onboarding v2, big headings, approved 8 Dec 2026): one idea per screen,
// a very large heading and one short line on the left, one big picture on the right, and the action row in the
// same place at the bottom of every screen. Server-safe: no hooks.
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SampleTag } from "@/components/ui";

// The two columns. They stack below 1024 px, picture under the text.
export const screenMain =
  "mx-auto grid w-full max-w-[1328px] flex-1 content-center items-center gap-10 px-5 sm:px-10 lg:grid-cols-2 lg:gap-[72px] lg:px-14";

export const footerRow =
  "mx-auto flex w-full max-w-[1328px] items-center justify-between gap-3 px-5 pt-6 pb-8 sm:px-10 lg:px-14 lg:pt-7 lg:pb-11";

export const primaryButton =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-full bg-accent px-6 text-[17px] font-bold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-[200px] sm:px-8";

export const quietButton =
  "inline-flex min-h-12 items-center gap-2 rounded-full px-3.5 text-[15.5px] font-semibold text-muted hover:bg-wash hover:text-ink disabled:opacity-60";

// The left column: progress (steps only), kicker, heading, line, then whatever the screen asks.
export function TextColumn({
  kicker,
  title,
  line,
  big,
  step,
  tight,
  children,
}: {
  kicker: string;
  title: string;
  line: string;
  // Welcome slides: 76 px. Steps: 64 px.
  big?: boolean;
  step?: 1 | 2 | 3;
  // Less space between the parts when the screen has a lot to pick from.
  tight?: boolean;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="ob-heading" className={`flex min-w-0 flex-col ${tight ? "gap-4" : "gap-6"}`}>
      {step ? <Progress step={step} /> : null}
      <p className="text-[16px] font-bold text-accent">{kicker}</p>
      <h1
        id="ob-heading"
        className={`leading-[1.06] font-extrabold tracking-[-0.035em] text-balance text-ink ${big ? "text-[44px] sm:text-[60px] lg:text-[76px]" : "text-[40px] sm:text-[52px] lg:text-[64px]"}`}
      >
        {title}
      </h1>
      <p className="max-w-[520px] text-[18px] leading-[1.5] text-muted lg:text-[21px]">{line}</p>
      {children}
    </section>
  );
}

// Three bars. The kicker says "Step n of 3" in words, so the bars are hidden from screen readers.
function Progress({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div aria-hidden className="flex w-[240px] gap-1.5">
      {[1, 2, 3].map((k) => (
        <span key={k} className={`h-1 flex-1 rounded-full ${k <= step ? "bg-accent" : "bg-[#E2E8F0]"}`} />
      ))}
    </div>
  );
}

// The big grey panel on the right. Its picture is drawn at 320 px and scaled up, and is hidden from screen readers
// unless `readable` (the edition preview on step 2, which changes as you pick).
export function Panel({
  children,
  sample,
  readable,
  zoom = "sm:[zoom:1.3] lg:[zoom:1.6]",
  height = "lg:h-[clamp(440px,calc(100svh-264px),600px)]",
}: {
  children: ReactNode;
  sample?: boolean;
  readable?: boolean;
  zoom?: string;
  height?: string;
}) {
  return (
    <div className={`relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-[28px] bg-gap px-4 py-12 lg:py-0 ${height}`}>
      {sample ? (
        <span className="absolute top-5 right-5 rounded-full bg-white">
          <SampleTag />
        </span>
      ) : null}
      <div aria-hidden={readable ? undefined : true} className={`w-[320px] max-w-full ${zoom}`}>
        {children}
      </div>
    </div>
  );
}

export function BackLink({ href }: { href?: string }) {
  if (!href) return <span aria-hidden />;
  return (
    <Link href={href} className={quietButton}>
      <ArrowLeft aria-hidden className="h-[18px] w-[18px]" />
      Back
    </Link>
  );
}

export function joinNames(names: string[]) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
