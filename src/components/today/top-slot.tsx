"use client";
// "From Drush Hour": one card at the top of the edition, above the sponsored line. The monthly recap, or
// Community Honours. Show / Hide opens it in place; "Close this card" writes a dismissal and the card goes at once,
// with no "Closed" line left in its place.
import { ArrowRight, ChevronDown, Share2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { closeTopCard } from "@/app/welcome/actions";
import { SampleTag, buttonOutline, buttonSolid, initials } from "@/components/ui";
import type { HonoursCard, RecapCard, TopCard } from "@/lib/today";

const NUMBER_WORDS = ["None", "One", "Two", "Three", "Four", "Five"];

export function TopSlot({ cards }: { cards: TopCard[] }) {
  // Closing shows at once; the server's answer follows.
  const [override, setOverride] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef(false);

  const dismissed = (c: TopCard) => override[c.key] ?? c.dismissed;
  const card = cards.find((c) => !dismissed(c));

  // When another card takes the closed one's place, focus moves to it once, rather than being lost.
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    toggleRef.current?.focus();
  }, [card]);

  const close = (key: string) => {
    setOverride((o) => ({ ...o, [key]: true }));
    start(() => closeTopCard(key, true));
  };

  if (!card) return null;

  const title = card.kind === "recap" ? `Your ${card.month} in Standing` : `Community Honours ${card.year}`;
  const line =
    card.kind === "recap"
      ? `+${card.points} from ${card.receipts} ${card.receipts === 1 ? "receipt" : "receipts"}`
      : card.announcedToday
        ? "Announced today"
        : `Announced ${card.announcedOn}`;
  const panelId = `top-card-${card.key.replace(/[^a-z0-9]/g, "-")}`;

  return (
    <section aria-labelledby={`${panelId}-title`} className="@container rounded-[20px] border border-line bg-white">
      <div className="flex items-center gap-2 py-1.5 pr-2.5 pl-5">
        <span className="hidden shrink-0 rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] text-accent-deep uppercase @md:inline">From Drush Hour</span>
        <h2 id={`${panelId}-title`} className="min-w-0 flex-1">
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-1.5 text-left hover:bg-wash"
          >
            <span className="min-w-0 truncate text-base font-extrabold tracking-tight">{title}</span>
            {/* In a narrow column the line gives way first, then the label, so the title never runs under the buttons. */}
            <span className="hidden min-w-0 truncate text-[14.5px] font-normal text-muted @lg:inline">{line}</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-sm font-bold text-accent">
              {open ? "Hide" : "Show"}
              <ChevronDown aria-hidden className={`h-4 w-4 ${open ? "rotate-180" : ""}`} />
            </span>
          </button>
        </h2>
        <button
          type="button"
          aria-label="Close this card"
          title="Close this card"
          onClick={() => {
            close(card.key);
            setOpen(false);
            focusNext.current = true;
          }}
          className="-my-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink"
        >
          <X aria-hidden className="h-5 w-5" />
        </button>
      </div>
      <div id={panelId} hidden={!open} className="space-y-3 border-t border-line px-5 py-3.5">
        {card.sample ? (
          <div>
            <SampleTag />
          </div>
        ) : null}
        {card.kind === "recap" ? <Recap card={card} /> : <Honours card={card} />}
      </div>
    </section>
  );
}

function Stat({ value, label, plain = false }: { value: string; label: string; plain?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[14px] border border-line bg-wash px-3.5 py-3">
      {plain ? (
        <span className="py-0.5 text-[17px] leading-tight font-extrabold text-ink">{value}</span>
      ) : (
        <span className="text-[26px] leading-tight font-extrabold tracking-tight text-accent-deep">{value}</span>
      )}
      <span className="text-[13.5px] text-muted">{label}</span>
    </div>
  );
}

function Recap({ card }: { card: RecapCard }) {
  const [note, setNote] = useState("");
  const profile = card.profileSlug ? `/people/${card.profileSlug}#month-${card.key.slice("recap:".length)}` : null;
  const share = async () => {
    if (!profile) return;
    const url = new URL(profile, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: `${card.firstName} on Drush Hour`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote("Link to your card copied.");
    } catch {
      // Cancelled, or the browser refused: nothing to say.
    }
  };
  return (
    <>
      <p className="text-[15px] leading-normal text-muted">
        {card.firstName}, this is what other people got from your work last month, with a receipt for every point.
      </p>
      <div className="flex gap-2.5">
        <Stat value={`+${card.points}`} label="Standing earned" />
        <Stat value={String(card.receipts)} label="Receipts" />
        {card.topTopic ? <Stat value={card.topTopic} label="Your top topic" plain /> : null}
      </div>
      {profile ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={profile} className={`${buttonSolid} min-h-11 px-[18px]`}>
            See your month
            <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
          <button type="button" onClick={share} className={`${buttonOutline} min-h-11`}>
            <Share2 aria-hidden className="h-4 w-4" />
            Share my card
          </button>
          <span aria-live="polite" className="text-sm text-muted">
            {note}
          </span>
        </div>
      ) : null}
    </>
  );
}

function Honours({ card }: { card: HonoursCard }) {
  const [all, setAll] = useState(false);
  const first = card.honourees.slice(0, 3);
  const more = card.honourees.length > first.length;
  const shown = all ? card.honourees : first;
  const where = card.announcedToday ? `Announced today${card.eventName ? ` at ${card.eventName}` : ""}.` : `Announced on ${card.announcedOn}.`;
  return (
    <>
      <p className="text-[15px] leading-normal text-muted">
        {where} {more && !all ? `${NUMBER_WORDS[first.length] ?? first.length} of this year's honourees:` : "This year's honourees:"}
      </p>
      <ul>
        {shown.map((h) => (
          <li key={h.slug} className="flex items-center gap-3 py-2">
            <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-white">
              {initials(h.name)}
            </span>
            <span className="flex flex-col">
              <Link href={`/people/${h.slug}`} className="text-[15px] font-bold text-ink hover:underline">
                {h.name}
              </Link>
              <span className="text-[13.5px] text-muted">{h.reason}</span>
            </span>
          </li>
        ))}
      </ul>
      {more && !all ? (
        <button type="button" onClick={() => setAll(true)} className="flex min-h-11 items-center gap-1.5 text-[14.5px] font-bold text-accent hover:underline">
          See every honouree and why
          <ArrowRight aria-hidden className="h-4 w-4" />
        </button>
      ) : null}
    </>
  );
}
