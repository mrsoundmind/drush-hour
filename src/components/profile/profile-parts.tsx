// Pieces of the profile (App-Profile) and the Standing card (App-Share). Server-safe: no hooks.
import Link from "next/link";
import { CircleCheck, MessageSquare, Newspaper, PenLine, Pin, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { Tick } from "@/components/profile/person";
import type { ReceiptKind } from "@/db/schema";
import { formatShortDate } from "@/lib/dates";
import { LEVELS_NOTE, TAG_LABELS, type Marks, type Receipt, type TopicStanding } from "@/lib/standing";

export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

const ICONS: Record<ReceiptKind, typeof MessageSquare> = {
  tags: MessageSquare,
  on_the_record: Pin,
  correction: PenLine,
  solution: CircleCheck,
  newcomer: UserPlus,
  cited: Newspaper,
};

// Owner: "Tags on your reply". Anyone else: "Tags on Priya's reply".
export function receiptTitle(r: Receipt, own: boolean, first: string) {
  const whose = own ? "your" : `${first}'s`;
  switch (r.kind) {
    case "tags":
      return `Tags on ${whose} reply`;
    case "on_the_record":
      return `An editor marked ${whose} reply On the record`;
    case "correction":
      return own ? "Your correction was accepted" : `${first}'s correction was accepted`;
    case "solution":
      return own ? "Your answer was marked as the solution" : `${first}'s answer was marked as the solution`;
    case "newcomer":
      return `${r.newcomerName ?? "A newcomer"} joined through ${whose} Standing card and took part`;
    case "cited":
      return own ? "You were cited in an article" : `${first} was cited in an article`;
  }
}

export function ReceiptRow({ r, own, first }: { r: Receipt; own: boolean; first: string }) {
  const Icon = ICONS[r.kind];
  const tags = r.kind === "tags" && r.detail ? (Object.entries(r.detail) as [keyof typeof TAG_LABELS, number][]).filter(([, n]) => n > 0) : [];
  return (
    <div id={`receipt-${r.id}`} className="flex scroll-mt-28 gap-3 py-4 target:bg-accent-soft">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-deep">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <span className="text-[15px] font-bold text-ink">{receiptTitle(r, own, first)}</span>
          <span className="shrink-0 text-[15px] font-extrabold text-accent-deep">+{r.points}</span>
        </div>
        <span className="mt-0.5 block text-[13.5px] text-muted">
          {formatShortDate(r.createdAt)} · {r.topic}
          {r.link ? (
            <>
              {" · "}
              <Link href={r.link.href} className="font-semibold text-body hover:underline">
                {r.link.title}
              </Link>
            </>
          ) : null}
        </span>
        {tags.length ? (
          <span className="mt-2 flex flex-wrap gap-1.5">
            {tags.map(([k, n]) => (
              <span key={k} className="inline-flex items-center gap-1.5 rounded-full bg-gap px-2.5 py-0.5 text-[12.5px] font-semibold text-body">
                {TAG_LABELS[k]}
                <span className="font-extrabold text-ink">{n}</span>
              </span>
            ))}
          </span>
        ) : null}
        <p className="mt-2 text-[14.5px] text-body">
          <span className="font-bold text-ink">Why this counted.</span> {r.why}
        </p>
      </div>
    </div>
  );
}

export function MarksList({ marks }: { marks: Marks }) {
  const items: [string, number][] = [
    ["On the record", marks.onRecord],
    ["Corrections accepted", marks.corrections],
    ["Solutions", marks.solutions],
    ["Thank-you notes", marks.notes],
  ];
  return (
    <ul aria-label="Marks" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map(([label, n]) => (
        <li key={label} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
          <span className="text-[13.5px] font-semibold text-muted">{label}</span>
          <span className="text-[17px] font-extrabold text-ink">{n}</span>
        </li>
      ))}
    </ul>
  );
}

function shortDay(d: Date) {
  return formatShortDate(d).replace(/ \d{4}$/, "");
}

export function TopicRows({ topics }: { topics: TopicStanding[] }) {
  return (
    <ul className="mt-3 divide-y divide-line">
      {topics.map((t) => {
        const activity = t.weekReceipts
          ? `${plural(t.weekReceipts, "receipt", "receipts")} this week`
          : t.monthReceipts
            ? `${plural(t.monthReceipts, "receipt", "receipts")} this month`
            : null;
        return (
          <li key={t.topicId} className="flex items-center justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block text-[16px] font-bold text-ink">{t.name}</span>
              <span className="block text-[13.5px] text-muted">{[t.level, activity].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-[22px] leading-7 font-extrabold text-ink">{t.points}</span>
              <span className={`block text-[13px] font-semibold ${t.weekPoints ? "text-accent-deep" : "text-muted"}`}>
                {t.weekPoints ? `+${t.weekPoints} this week` : `Last earned ${shortDay(t.lastEarned)}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function LevelsNote() {
  return (
    <p className="mt-3 text-[13px] text-muted">
      Levels in each topic: Newcomer below 20, Contributor from 20, Trusted from 100, Expert from 300. {LEVELS_NOTE}
    </p>
  );
}

export function HowStandingIsEarned() {
  const rows: [string, string][] = [
    ["Tags from other members", "Weighted by the rater's Standing once a topic has enough raters; a colleague's tag counts a quarter"],
    ["On the record pick", "15 points"],
    ["Accepted correction", "20 points"],
    ["Answer marked as the solution", "20 points, once per question"],
    ["Cited in an article", "[points to confirm]"],
    ["A newcomer joins through a card", "5 points"],
  ];
  return (
    <section aria-labelledby="h-how" className="rounded-2xl border border-line bg-white px-5 py-5">
      <h2 id="h-how" className="text-lg font-extrabold">
        How Standing is earned
      </h2>
      <dl className="mt-2 divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="py-2.5">
            <dt className="text-[15px] font-bold text-ink">{k}</dt>
            <dd className="text-sm text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-body">Standing cannot be bought. Sponsors and paid company pages earn none.</p>
      <LevelsNote />
    </section>
  );
}

export function RailCard({ title, id, children, label }: { title: string; id: string; children: ReactNode; label?: string }) {
  return (
    <section aria-labelledby={label ? undefined : id} aria-label={label} className="rounded-2xl border border-line bg-white px-5 py-5">
      <h2 id={id} className="text-lg font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// The Standing card face (App-Share): sized 1200 by 628 and scaled with the column (cqw units).
// ---------------------------------------------------------------------------

export type CardFace = {
  name: string;
  initials: string;
  byline: string;
  tick: { title: string } | null;
  topics: [string, number, string][];
  marks: [number, number, number, number];
  slug: string;
  issued: string;
  code: string;
};

export function cardLabel(c: { name: string; topics: [string, number, string][] }) {
  if (c.topics.length === 0) return `${c.name}'s Standing card: no Standing in the last 12 months yet`;
  const parts = c.topics.map(([t, p, l]) => `${p} in ${t}, ${l}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}` : parts[0];
  return `${c.name}'s Standing card: ${list}`;
}

export function StandingCardFace({ c }: { c: CardFace }) {
  const marks: [number, string][] = [
    [c.marks[0], "On the record"],
    [c.marks[1], c.marks[1] === 1 ? "correction accepted" : "corrections accepted"],
    [c.marks[2], c.marks[2] === 1 ? "solution" : "solutions"],
    [c.marks[3], c.marks[3] === 1 ? "thank-you note" : "thank-you notes"],
  ];
  return (
    <div className="@container w-full">
      <div role="img" aria-label={cardLabel(c)} className="relative flex aspect-[1200/628] w-full flex-col overflow-hidden rounded-[1.4cqw] border border-line-strong bg-white text-ink">
        <div aria-hidden className="h-[1cqw] w-full bg-accent" />
        <div aria-hidden className="flex flex-1 flex-col justify-between px-[4.5cqw] pt-[3cqw] pb-[3cqw]">
          <div className="flex items-center justify-between">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/wordmark.svg" alt="" className="h-auto w-[17cqw]" />
            <span className="text-[1.7cqw] font-bold tracking-wide text-muted">Standing card</span>
          </div>
          <div className="flex items-center gap-[2cqw]">
            <span className="grid h-[8.5cqw] w-[8.5cqw] shrink-0 place-items-center rounded-full bg-accent-soft text-[3.2cqw] font-extrabold text-accent-deep">{c.initials}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-[0.8cqw] text-[4.2cqw] leading-[1.1] font-extrabold tracking-tight">
                <span className="truncate">{c.name}</span>
                {c.tick ? <Tick title={c.tick.title} className="h-[3.2cqw] w-[3.2cqw]" /> : null}
              </span>
              <span className="mt-[0.4cqw] block truncate text-[2cqw] text-muted">{c.byline}</span>
            </span>
          </div>
          <div className="flex gap-[1.6cqw]">
            {c.topics.length ? (
              c.topics.map(([t, p, l]) => (
                <span key={t} className="min-w-0 flex-1 rounded-[1cqw] border border-line px-[2cqw] py-[1.4cqw]">
                  <span className="block text-[4.6cqw] leading-none font-extrabold text-accent-deep">{p}</span>
                  <span className="mt-[0.8cqw] block truncate text-[1.9cqw] font-bold">{t}</span>
                  <span className="block text-[1.6cqw] text-muted">{l}</span>
                </span>
              ))
            ) : (
              <span className="flex-1 rounded-[1cqw] border border-line px-[2cqw] py-[1.4cqw] text-[2cqw] text-muted">Standing starts at zero.</span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-[3cqw] gap-y-[0.6cqw]">
            {marks.map(([n, label]) => (
              <span key={label} className="text-[1.8cqw] text-muted">
                <span className="mr-[0.6cqw] text-[2.4cqw] font-extrabold text-ink">{n}</span>
                {label}
              </span>
            ))}
          </div>
          <div className="flex items-end justify-between gap-[2cqw] border-t border-line pt-[1.4cqw] text-[1.55cqw] text-muted">
            <span>
              Every point has a receipt · drushhour.com/people/{c.slug}
              <span className="block font-mono text-[1.4cqw]">Signed by Drush Hour · {c.code}</span>
            </span>
            <span className="shrink-0 text-right">Last 12 months · {formatShortDate(`${c.issued}T12:00:00Z`)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
