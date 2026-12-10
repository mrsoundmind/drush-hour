// The big pictures on the right of each joining screen (Onboarding v2, canvas page "Onboarding v2, big headings").
// Each is the real thing drawn at 320 px and scaled up by the panel. They are decoration: the heading and line
// beside them carry the meaning, so the panel hides them from screen readers. Server-safe: no hooks.
import { Check, Star } from "lucide-react";
import Image from "next/image";

const row = "flex items-center gap-2.5 rounded-[10px] border border-line bg-white px-2 py-[7px]";
const pill = "ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold";
const card = "flex rounded-xl border border-line bg-white";
const thumb = "block h-[34px] w-16 shrink-0 rounded-md bg-[#E2E8F0] object-cover";

// One article as Today lists it: its image (1200 x 628, shown small), topic and read time, then the title.
export function PictureRow({
  title,
  image,
  topic,
  readMinutes,
  tag,
  followed,
}: {
  title: string;
  image: string | null;
  topic: string | null;
  readMinutes: number;
  tag?: "Lead" | "Followed";
  followed?: boolean;
}) {
  // The read time never shortens: a long topic gets the ellipsis. On a phone, where the picture is narrower than
  // 320 px, the tag moves to its own line instead of squeezing the topic.
  return (
    <span className={`${row} ${followed ? "border-accent-line" : ""}`}>
      {image ? <Image src={image} alt="" width={64} height={34} unoptimized className={thumb} /> : <span className={thumb} />}
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11px] leading-[1.35] whitespace-nowrap text-[#64748B] sm:flex-nowrap">
          <span className="flex min-w-0 items-center gap-1">
            {topic ? (
              <>
                <span className="min-w-0 truncate">{topic}</span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            <span className="shrink-0">{readMinutes} min read</span>
          </span>
          {tag ? <span className={`${pill} ${tag === "Lead" ? "bg-[#F1F5F9] text-ink" : "bg-accent-soft text-accent-deep"}`}>{tag}</span> : null}
        </span>
        <span className="line-clamp-2 text-[12.5px] leading-[1.3] font-bold text-ink">{title}</span>
      </span>
    </span>
  );
}

// Slide 1: the edition, ending with "You're caught up".
export function EditionPicture() {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12px] font-bold text-muted">This morning</span>
      <PictureRow
        title="Drupal CMS 2.2.10 fixes installer failure"
        image="/images/articles/drupal-cms-2-2-10-fixes-installer-failure.svg"
        topic="Drupal CMS"
        readMinutes={1}
        tag="Lead"
      />
      <PictureRow title="Security update for Webform" image="/images/articles/security-update-module-placeholder.svg" topic="Security" readMinutes={1} tag="Followed" />
      <PictureRow title="WCAG 2.2 and Drupal admin themes" image="/images/articles/wcag-2-2-session-admin-themes.svg" topic="Accessibility" readMinutes={2} />
      <span className="flex items-center justify-center gap-1.5 pt-1 text-[13px] font-extrabold text-accent-deep">
        <Check className="h-4 w-4" strokeWidth={1.75} />
        You&apos;re caught up
      </span>
    </div>
  );
}

// Slide 2: a Standing receipt, laid out like ReceiptRow in profile-parts.tsx.
export function ReceiptPicture() {
  return (
    <span className={`${card} gap-2.5 p-3.5`}>
      <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-accent-soft text-accent-deep">
        <Star className="h-[17px] w-[17px]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-[13.5px] leading-[1.3] font-bold">An editor marked your reply On the record</span>
          <span className="shrink-0 text-[14px] font-extrabold text-accent-deep">+15</span>
        </span>
        <span className="text-[12px] leading-[1.35] text-[#64748B]">3 Dec · Drupal CMS · Drupal CMS 2.2.10 fixes installer failure</span>
        <span className="pt-0.5 text-[12.5px] leading-[1.4] text-body">
          <b className="text-ink">Why this counted.</b> Your reply named the failing step and linked the fix.
        </span>
      </span>
    </span>
  );
}

// Slide 3: the fields of StandingCardFace in profile-parts.tsx, without its buttons: it is a picture.
export function StandingCardPicture() {
  const topics: [string, string, string][] = [
    ["140", "Accessibility", "Trusted"],
    ["45", "Drupal CMS", "Contributor"],
  ];
  const marks: [string, string][] = [
    ["3", "On the record"],
    ["1", "correction accepted"],
    ["4", "solutions"],
  ];
  return (
    <span className="flex aspect-[1200/628] w-full flex-col overflow-hidden rounded-lg border border-line-strong bg-white">
      <span className="h-[3px] shrink-0 bg-accent" />
      <span className="flex flex-1 flex-col justify-between px-3 py-2">
        <span className="flex items-center gap-2">
          <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-accent-soft text-[10.5px] font-extrabold text-accent-deep">PN</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-1 text-[13px] leading-[1.1] font-extrabold">
              Priya Nair
              <svg viewBox="0 0 24 24" className="h-[15px] w-[15px] shrink-0">
                <circle cx="12" cy="12" r="10" fill="#16A34A" />
                <path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="truncate text-[10.5px] text-[#64748B]">Accessibility tester · Independent</span>
          </span>
          <span className="shrink-0 text-[10px] font-bold text-[#64748B]">Standing card</span>
        </span>
        <span className="flex gap-1.5">
          {topics.map(([n, t, level]) => (
            <span key={t} className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5">
              <span className="block text-[17px] leading-none font-extrabold text-accent-deep">{n}</span>
              <span className="mt-[3px] block truncate text-[11px] font-bold">{t}</span>
              <span className="block text-[10.5px] text-[#64748B]">{level}</span>
            </span>
          ))}
        </span>
        <span className="flex flex-wrap gap-x-2.5 gap-y-0.5">
          {marks.map(([n, label]) => (
            <span key={label} className="text-[10.5px] text-[#64748B]">
              <b className="mr-[3px] text-[12px] text-ink">{n}</b>
              {label}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

// Step 1: a reply with the name being typed.
export function ReplyPicture({ name, initials }: { name: string; initials: string }) {
  return (
    <span className={`${card} flex-col gap-2.5 p-3.5`}>
      <span className="flex items-center gap-2.5">
        <span className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-[#0F766E] text-[13px] font-extrabold text-white">{initials}</span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[14px] font-extrabold [overflow-wrap:anywhere]">{name}</span>
          <span className="text-[11.5px] text-[#64748B]">New member · now</span>
        </span>
      </span>
      {[94, 78, 52].map((w) => (
        <span key={w} className="block h-[7px] rounded-full bg-[#E2E8F0]" style={{ width: `${w}%` }} />
      ))}
    </span>
  );
}

// Step 3: the morning email.
export function MailPicture() {
  return (
    <span className={`${card} flex-col overflow-hidden`}>
      <span className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <span className="h-6 w-6 shrink-0 rounded-md bg-accent" />
        <span className="flex-1 text-[12px] font-extrabold">Drush Hour</span>
        <span className="text-[11px] text-[#64748B]">07:00</span>
      </span>
      <span className="flex flex-col gap-2 p-3">
        <span className="text-[13.5px] leading-[1.3] font-extrabold">Your edition: Drupal CMS 2.2.10 fixes installer failure</span>
        {["Security update for Webform", "WCAG 2.2 and Drupal admin themes", "LocalGov Drupal seeks funding for an FOI module"].map((r) => (
          <span key={r} className="flex items-center gap-2 text-[12px] text-body">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            {r}
          </span>
        ))}
        <span className="pt-1 text-[11px] text-[#64748B]">Unsubscribe in one click</span>
      </span>
    </span>
  );
}
