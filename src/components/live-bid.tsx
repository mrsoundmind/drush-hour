"use client";
// Bid (SP-01 to SP-05), in the menu column on every screen, and the live sponsored line at the top of Today.
// Everyone, signed in or not, watches tomorrow's auction as it happens: amounts and times, never names.
// The rule: highest bid at 00:00 UTC wins, and its line goes up automatically.
// Signed in, "Place a bid" opens a dialog with the form. Signed out, there is no form and no save button anywhere:
// the panel and the dialog show the auction and one "Sign in to bid" line.
// Updates arrive over Server-Sent Events, on one connection per tab shared by the panel and Today's line. A hidden tab
// closes it and catches up when shown again, so background tabs do not use up the browser's connections to the site.
import { ArrowRight, CircleCheck, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { formatDayMonth, formatLongDate, formatShortDate, formatTime } from "@/lib/dates";
import { formatUsd } from "@/lib/money";
import type { AuctionView, MyBids, PublicAuction, PublicLine } from "@/lib/sponsor";
import { BidForm, SponsoredLine } from "./bid-form";
import { SampleTag, buttonOutline, buttonSolid } from "./ui";
import { useNow } from "./use-now";

type FeedLink = "connecting" | "live" | "reconnecting";

// ---------------------------------------------------------------------------
// One live feed per tab, shared by every component that listens.
// ---------------------------------------------------------------------------

type Subscriber = { auction: (next: PublicAuction) => void; link: (state: FeedLink) => void };
const subscribers = new Set<Subscriber>();
let source: EventSource | null = null;
let linkState: FeedLink = "connecting";

function setLinkState(next: FeedLink) {
  linkState = next;
  for (const s of subscribers) s.link(next);
}

function connect() {
  if (source) return;
  setLinkState("connecting");
  source = new EventSource("/api/auction/stream");
  source.addEventListener("open", () => setLinkState("live"));
  // EventSource reconnects by itself; the first event after it does carries the current state.
  source.addEventListener("error", () => setLinkState("reconnecting"));
  source.addEventListener("auction", (event) => {
    const next = JSON.parse((event as MessageEvent<string>).data) as PublicAuction;
    for (const s of subscribers) s.auction(next);
  });
}

function disconnect() {
  source?.close();
  source = null;
}

function onVisibility() {
  if (document.hidden) disconnect();
  else connect();
}

// Today's slot asks the menu's bid panel to open its dialog with this window event: the panel owns the dialog.
const OPEN_BID_EVENT = "drushhour:open-bid";

function useAuctionFeed(onAuction: (next: PublicAuction) => void, onLink?: (state: FeedLink) => void) {
  const auction = useEffectEvent(onAuction);
  const link = useEffectEvent((state: FeedLink) => onLink?.(state));
  useEffect(() => {
    const sub: Subscriber = { auction: (next) => auction(next), link: (state) => link(state) };
    subscribers.add(sub);
    if (subscribers.size === 1) {
      document.addEventListener("visibilitychange", onVisibility);
      if (!document.hidden) connect();
    } else {
      sub.link(linkState);
    }
    return () => {
      subscribers.delete(sub);
      if (subscribers.size === 0) {
        document.removeEventListener("visibilitychange", onVisibility);
        disconnect();
      }
    };
  }, []);
}

async function fetchView(): Promise<AuctionView | null> {
  try {
    const res = await fetch("/api/auction", { cache: "no-store" });
    return res.ok ? ((await res.json()) as AuctionView) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

// "just now", "4 min ago".
function ago(iso: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatShortDate(iso);
}

// Time left before bidding closes at 00:00 UTC. Minutes and seconds in the last ten minutes.
function timeLeft(closesAt: string, now: number): string {
  const s = Math.floor((Date.parse(closesAt) - now) / 1000);
  if (s <= 0) return "closing now";
  if (s <= 600) return `in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `in ${h} h ${m} min` : `in ${m} min`;
}

const n = (x: number) => x.toLocaleString("en-GB");
const RULE = "Highest bid at 00:00 UTC wins. Its line goes up automatically.";

// ---------------------------------------------------------------------------
// The panel under the menu, and its dialog
// ---------------------------------------------------------------------------

export function LiveBid({
  initial,
  signedIn,
  headlineMax,
  lineMax,
}: {
  initial: AuctionView;
  signedIn: boolean;
  headlineMax: number;
  lineMax: number;
}) {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [auction, setAuction] = useState<PublicAuction>(initial.auction);
  const [mine, setMine] = useState<MyBids | null>(initial.mine);
  const [link, setLink] = useState<FeedLink>("connecting");
  // Server clock minus browser clock, so the countdown is right even when the visitor's clock is not.
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const tick = useNow();
  // Until the browser's clock starts, times are counted from when the server read the auction. The server and the
  // browser then show the same "7 h ago" from the first paint, instead of a clock time that changed to "7 h ago" a
  // moment later (bug found 5 Dec 2026, fixed 8 Dec).
  const now = tick ? tick + offset : Date.parse(auction.at);

  // A server render (after signing in or out, say) brings fresh props: take them if they are newer.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    if (initial.auction.at >= auction.at) setAuction(initial.auction);
    setMine(initial.mine);
  }

  const take = useCallback((next: PublicAuction) => {
    setOffset(Date.parse(next.at) - Date.now());
    // Updates can cross on the wire; keep whichever was read last on the server.
    setAuction((current) => (next.at >= current.at ? next : current));
  }, []);

  const refetch = useCallback(async () => {
    const view = await fetchView();
    if (!view) return;
    take(view.auction);
    setMine(view.mine);
  }, [take]);

  // A new bid, a rejection or a take-down may change this member's own bids or lines, so they fetch theirs again.
  useAuctionFeed((next) => {
    take(next);
    if (signedIn && (mine?.bids.length || mine?.lines.length || next.date !== mine?.date)) void refetch();
  }, setLink);

  // At 00:00 UTC bidding closes and nothing is placed, so nothing is broadcast: ask for the next day's auction.
  useEffect(() => {
    const wait = Date.parse(auction.closesAt) - (Date.now() + offset);
    const timer = setTimeout(() => void refetch(), wait > 0 ? wait + 1000 : 5000);
    return () => clearTimeout(timer);
  }, [auction.closesAt, offset, refetch]);

  // Today's slot asks for the dialog ("Bid for this spot", or the open spot's "Bid for Friday"): open it here.
  useEffect(() => {
    const show = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    window.addEventListener(OPEN_BID_EVENT, show);
    return () => window.removeEventListener(OPEN_BID_EVENT, show);
  }, []);

  // Old /bid links, signing in to bid, and sponsor notifications land on ?bid=open: open the dialog, tidy the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("bid") !== "open") return;
    url.searchParams.delete("bid");
    window.history.replaceState(window.history.state, "", url);
    dialog.current?.showModal();
  }, []);

  const sameDay = mine?.date === auction.date;
  const myBids = sameDay && mine ? mine.bids : [];
  const myLive = myBids.filter((b) => !b.rejected);
  const mineIds = new Set(myBids.map((b) => b.id));
  const leading = auction.leadId !== null && myLive.some((b) => b.id === auction.leadId);
  const outbid = !leading && myLive.length > 0;
  const rejected = !leading && myBids.length > 0 && myLive.length === 0;
  const leadBid = leading ? myBids.find((b) => b.id === auction.leadId) : undefined;
  const lines = mine?.lines ?? [];
  const left = timeLeft(auction.closesAt, now);
  const closes = formatTime(new Date(auction.closesAt));
  const signInHref = `/sign-in?next=${encodeURIComponent(`${path}?bid=open`)}`;
  const open = () => dialog.current?.showModal();
  const formShown = signedIn && !leading;

  const rules = (
    <details open={!formShown} className="rounded-2xl border border-line px-4 py-3 text-sm text-body">
      <summary className="cursor-pointer font-bold text-ink">How bidding works</summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>
          {RULE} It runs at the top of Today for the whole day, from 00:00 to 23:59 UTC.
        </li>
        <li>Bids start at $1 and rise in whole dollars. Bidding closes at 00:00 UTC exactly; a late bid does not move it.</li>
        <li>Editors can reject a bid, or take a running line down, with a reason. The next highest bid then runs in its place.</li>
        <li>You pay your bid only if your line runs. We&apos;ll send an invoice after it runs.</li>
      </ol>
      <p className="mt-2">A bid cannot buy coverage, picks, Top insights, Standing or a place in anyone&apos;s follows.</p>
    </details>
  );

  return (
    <>
      <section aria-labelledby="bid-panel-title" data-tour="bid" className="rounded-2xl border border-line bg-white px-3.5 pt-3 pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="bid-panel-title" className="text-[15px] font-extrabold">
            Bid for the top spot
          </h2>
          <LiveBadge link={link} />
        </div>
        <p className="text-[13px] text-muted">Sponsored line, {formatDayMonth(auction.date)}</p>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <p className="text-[30px] leading-8 font-extrabold tracking-tight tabular-nums">
            {auction.highCents === null ? "$1" : formatUsd(auction.highCents)}
          </p>
          {auction.isSample ? <SampleTag /> : null}
        </div>
        <p className="mt-1 text-[13px] text-body">
          {auction.highCents === null ? "No bids yet. $1 to start." : `Highest of ${auction.count} ${auction.count === 1 ? "bid" : "bids"}`}
        </p>
        <p className="text-[13px] text-body">
          Closes {closes}
          {left ? <span className="tabular-nums">, {left}</span> : null}
        </p>
        <p className="mt-1 text-[12.5px] leading-snug text-muted">{RULE}</p>

        {auction.ladder.length ? (
          <ol aria-label="Highest bids" className="mt-2.5 space-y-1 border-t border-line pt-2.5 text-[13px]">
            {auction.ladder.slice(0, 3).map((b) => (
              <li key={b.id} className="flex items-baseline justify-between gap-2">
                <span className="font-bold tabular-nums">{formatUsd(b.amountCents)}</span>
                <span className="truncate text-muted">
                  {mineIds.has(b.id) ? "Yours, " : ""}
                  {ago(b.createdAt, now)}
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        {signedIn ? (
          <button type="button" onClick={open} className={`${leading ? buttonOutline : buttonSolid} mt-3 w-full`}>
            {leading ? "See your bid" : outbid ? "Raise your bid" : "Place a bid"}
          </button>
        ) : (
          <>
            <button type="button" onClick={open} className={`${buttonOutline} mt-3 w-full`}>
              See all bids
            </button>
            <p className="mt-2 text-[13px]">
              <Link href={signInHref} className="font-bold text-accent hover:underline">
                Sign in to bid
              </Link>
            </p>
          </>
        )}
        {leading ? (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold">
            <CircleCheck aria-hidden className="h-4 w-4 shrink-0 text-tick" />
            You lead
          </p>
        ) : outbid ? (
          <p className="mt-2 text-[13px] font-semibold text-warn">You have been outbid.</p>
        ) : rejected ? (
          <p className="mt-2 text-[13px] font-semibold text-warn">Your bid was rejected.</p>
        ) : null}
      </section>

      <dialog
        ref={dialog}
        aria-labelledby="bid-dialog-title"
        onClick={(e) => {
          // A click on the dimmed backdrop closes the dialog. What was typed stays for next time.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto max-h-[calc(100vh-48px)] w-[880px] max-w-[calc(100vw-48px)] overscroll-contain rounded-2xl border border-line bg-white p-0 text-ink backdrop:bg-ink/40"
      >
        <div className="px-6 pt-5 pb-6">
          <header className="flex items-start justify-between gap-4">
            <div>
              <h2 id="bid-dialog-title" className="text-[22px] leading-7 font-extrabold tracking-tight">
                Bid for the top spot on {formatLongDate(auction.date)}
              </h2>
              <p className="mt-1 text-[15px] text-body">
                One sponsored line at the top of Today for the whole of {formatLongDate(auction.date)}. {RULE} Bids start at $1. Everyone
                can watch the bids; only editors see who placed them.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close"
              title="Close"
              onClick={() => dialog.current?.close()}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink"
            >
              <X aria-hidden className="h-5 w-5" />
            </button>
          </header>

          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6">
            <section aria-label={signedIn ? "Place a bid" : "Sign in to bid"}>
              {leading ? (
                <div className="rounded-2xl border border-line px-5 py-5">
                  <h3 className="text-lg font-extrabold">You lead</h3>
                  <p className="mt-2 text-[15px] text-body">
                    {/* Straight after bidding, the confirmation says it; later visits say the bid stands. */}
                    {notice ?? `Your bid of ${formatUsd(leadBid?.amountCents ?? auction.highCents ?? 0)} stands.`} If nobody bids more before
                    00:00 UTC, your line goes up on Today automatically. There is nothing to do unless someone bids more; the panel in the
                    menu shows it the moment they do.
                  </p>
                </div>
              ) : signedIn ? (
                <>
                  <h3 className="text-lg font-extrabold">{outbid ? "Raise your bid" : "Place a bid"}</h3>
                  <div className="mt-3">
                    <BidForm
                      minNextCents={auction.minNextCents}
                      lastAd={mine?.lastAd ?? null}
                      headlineMax={headlineMax}
                      lineMax={lineMax}
                      onSaved={async (message) => {
                        setNotice(message);
                        await refetch();
                      }}
                    />
                  </div>
                </>
              ) : (
                // Signed out: no form and no save button. One line to sign in, and back here afterwards.
                <p className="rounded-2xl border border-line px-5 py-4 text-[15px] text-body">
                  <Link href={signInHref} className="font-bold text-accent hover:underline">
                    Sign in to bid
                  </Link>
                  . You need an account so we know who to invoice if your line runs.
                </p>
              )}
              {/* Without the form this side is short, so the rules sit here, open, instead of in the narrow column. */}
              {formShown ? null : <div className="mt-4">{rules}</div>}
            </section>

            <div className="space-y-4">
              <section aria-label="Open auction" className="rounded-2xl bg-wash px-4 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold tracking-wide text-muted uppercase">Highest bid</p>
                  <LiveBadge link={link} />
                </div>
                {/* Announced to screen readers only while the dialog is open, not on every page. */}
                <p aria-live="polite" className="mt-1 text-[34px] leading-9 font-extrabold tracking-tight tabular-nums">
                  {auction.highCents === null ? "$1 to start" : formatUsd(auction.highCents)}
                </p>
                <p className="mt-1.5 text-sm text-body">
                  {auction.count} {auction.count === 1 ? "bid" : "bids"} · Closes {closes}
                  {left ? <span className="tabular-nums">, {left}</span> : null}
                </p>
                {leading ? (
                  <p className="mt-2 flex items-center gap-2 text-sm font-semibold">
                    <CircleCheck aria-hidden className="h-4 w-4 shrink-0 text-tick" />
                    You lead. If nobody bids more by 00:00 UTC, your line goes up.
                  </p>
                ) : outbid ? (
                  <p className="mt-2 text-sm font-semibold text-warn">
                    You have been outbid. Bid {formatUsd(auction.minNextCents)} or more to lead.
                  </p>
                ) : rejected ? (
                  <p className="mt-2 text-sm font-semibold text-warn">Your bid was rejected. You can bid again with a different line.</p>
                ) : null}
              </section>

              <section aria-label="Bids so far">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-extrabold">Bids so far</h3>
                  {auction.isSample ? <SampleTag /> : null}
                </div>
                {auction.ladder.length ? (
                  <ol className="mt-1 divide-y divide-line">
                    {auction.ladder.map((b, i) => (
                      <li key={b.id} className="flex items-baseline gap-3 py-2 text-sm">
                        <span className="w-14 font-bold tabular-nums">{formatUsd(b.amountCents)}</span>
                        <span className="text-muted">{ago(b.createdAt, now)}</span>
                        <span className="ml-auto font-semibold">
                          {mineIds.has(b.id) && i === 0 ? "Your bid, leading" : mineIds.has(b.id) ? "Your bid" : i === 0 ? "Leading" : ""}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-1 text-sm text-body">No bids yet. The first bid of $1 or more leads.</p>
                )}
              </section>

              {myBids.length ? (
                <section aria-label="Your bids">
                  <h3 className="text-[15px] font-extrabold">Your bids</h3>
                  <ul className="mt-1 divide-y divide-line">
                    {myBids.map((b) => (
                      <li key={b.id} className="py-2 text-sm">
                        <p className="flex items-baseline gap-3">
                          <span className="w-14 font-bold tabular-nums">{formatUsd(b.amountCents)}</span>
                          <span className={b.rejected ? "font-semibold text-warn" : "text-muted"}>
                            {b.rejected ? "Rejected" : b.id === auction.leadId ? "Leading" : "Outbid"}
                          </span>
                        </p>
                        {b.rejected && b.reviewNote ? <p className="mt-1 text-body">Editors&apos; reason: {b.reviewNote}</p> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {lines.length ? (
                <section aria-label="Your lines">
                  <h3 className="text-[15px] font-extrabold">Your lines on Today</h3>
                  <p className="text-xs text-muted">Counted by Drush Hour, with no cookies or trackers.</p>
                  <ul className="mt-1 divide-y divide-line">
                    {lines.map((l) => (
                      <li key={l.id} className="py-2 text-sm">
                        <p className="flex items-baseline gap-3">
                          <span className="w-14 font-bold tabular-nums">{formatUsd(l.amountCents)}</span>
                          <span className="text-muted">
                            {formatDayMonth(l.date)} · {l.status === "running" ? "Running now" : l.status === "ran" ? "Ran" : "Taken down"}
                          </span>
                        </p>
                        <p className="mt-0.5 text-body">
                          Shown {n(l.impressions)} {l.impressions === 1 ? "time" : "times"} · {n(l.clicks)} {l.clicks === 1 ? "click" : "clicks"}
                        </p>
                        {l.status === "taken_down" && l.reviewNote ? <p className="mt-0.5 text-body">Editors&apos; reason: {l.reviewNote}</p> : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {formShown ? rules : null}
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}

function LiveBadge({ link }: { link: FeedLink }) {
  if (link === "connecting") return <span aria-hidden className="h-4" />;
  const live = link === "live";
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-muted" title={live ? "Updates as bids arrive" : "Reconnecting to live bids"}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-accent" : "bg-faint"}`} />
      {live ? "Live" : "Reconnecting"}
    </span>
  );
}

export function LiveBidSkeleton() {
  return <div aria-hidden className="h-[300px] rounded-2xl border border-line bg-white" />;
}

// ---------------------------------------------------------------------------
// Today's sponsored line, live (SP-04). Rendered by sponsored-slot.tsx, which counts the impression on the server.
// A take-down swaps it for the next line, or removes it, the moment an editor confirms; at 00:00 UTC the new day's
// winner replaces it. No reload needed.
// ---------------------------------------------------------------------------

export function LiveSponsoredSlot({ initial, openDate: initialDate }: { initial: PublicLine | null; openDate: string }) {
  const [line, setLine] = useState<PublicLine | null>(initial);
  const [openDate, setOpenDate] = useState(initialDate);
  const [seen, setSeen] = useState({ initial, initialDate });
  if (seen.initial !== initial || seen.initialDate !== initialDate) {
    setSeen({ initial, initialDate });
    setLine(initial);
    setOpenDate(initialDate);
  }

  useAuctionFeed((next) => {
    setLine(next.running);
    setOpenDate(next.date);
  });

  // At 00:00 UTC the new day's line goes up by itself: fetch it then, and again each following midnight.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      timer = setTimeout(async () => {
        const view = await fetchView();
        if (view) {
          setLine(view.auction.running);
          setOpenDate(view.auction.date);
        }
        schedule();
      }, midnight - now.getTime() + 1500);
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);

  const bid = () => window.dispatchEvent(new Event(OPEN_BID_EVENT));
  if (!line) return <OpenSpot date={openDate} onBid={bid} />;
  return <SponsoredLine ad={line} href={line.href} onBid={bid} />;
}

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

// Board T1 (approved 10 Dec 2026): on a day nobody won, the spot stays, the same size as a line, so nothing moves when
// one goes up at 00:00 UTC. Dashed, and labelled "Open spot", not "Sponsored": nobody paid for it.
function OpenSpot({ date, onBid }: { date: string; onBid: () => void }) {
  const at = new Date(`${date}T12:00:00Z`);
  return (
    <aside aria-label="Sponsor spot" className="flex gap-3.5 rounded-[20px] border border-dashed border-[#cbd5e1] bg-white px-5 pt-4 pb-2.5">
      <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-[#cbd5e1] bg-wash text-muted">
        <Plus className="h-[18px] w-[18px]" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex items-center gap-2 text-sm text-muted">
          <span className="min-w-0 truncate">No sponsor today</span>
          <span className="ml-auto shrink-0 rounded-md border border-line-strong px-[7px] py-0.5 text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
            Open spot
          </span>
        </div>
        <span className="text-[15.5px] font-bold break-words">Your line could run here on {longDay.format(at).replace(",", "")}</span>
        <span className="text-[14.5px] leading-snug break-words text-muted">
          Bids start at $1. The highest bid at 00:00 UTC goes up here by itself and runs all day.
        </span>
        <button type="button" onClick={onBid} className="flex min-h-11 w-fit items-center gap-1.5 text-sm font-bold text-accent hover:underline">
          Bid for {weekday.format(at)}
          <ArrowRight aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
