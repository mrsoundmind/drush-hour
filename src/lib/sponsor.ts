// The daily sponsored slot, sold by auction (SP-01 to SP-05): the highest bid at 00:00 UTC wins and its line goes
// up by itself.
// - Bids start at $1 and rise in whole dollars.
// - Bidding for date D closes at exactly 00:00 UTC on D. At that moment the highest bid that is not rejected wins, and
//   its line runs at the top of Today for the whole of D. Nobody approves it first.
// - Editors can reject any bid, before or during its day. A rejected bid drops out; if it was the running line, it
//   comes down at once and the next highest bid for that day runs in its place.
// - Everyone, signed in or not, watches the open auction live from the panel in the menu. They see amounts and times
//   only; the names behind bids are visible to editors alone.
// - Drush Hour counts impressions and clicks itself (SP-05): no cookies, no third-party trackers.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { io } from "next/cache";
import { after } from "next/server";
import { and, asc, desc, eq, gt, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, bidCloseMoment, formatDayMonth, formatLongDate, formatTime, utcDate } from "@/lib/dates";
import { mediaExists, MEDIA_URL } from "@/lib/admin/uploads";
import { notify, type NewNotification } from "@/lib/notify";
import { formatUsd } from "./money";

const { sponsorDay, sponsorBid, user } = schema;
type BidRow = typeof sponsorBid.$inferSelect;

export const MIN_BID_CENTS = 100;
export const BID_STEP_CENTS = 100;
// Guards against a typo such as an extra zero. Larger bids can be arranged with the sponsor desk.
export const MAX_BID_CENTS = 500_000;
export const HEADLINE_MAX = 60;
export const LINE_MAX = 90;
// SP-02: an optional square logo. The bid form repeats this number (it cannot import a server file).
export const LOGO_MAX_BYTES = 1024 * 1024;

export { formatUsd } from "./money";

// Postgres channel for the live feed. Bids, rejections and take-downs notify it; every open panel hears it.
export const AUCTION_CHANNEL = "auction";

// The date open for bids. Bidding for a day closes as that day starts, so it is always tomorrow (UTC).
export function openAuctionDate(now: Date = new Date()): string {
  return addDays(utcDate(now), 1);
}

// Rejected bids drop out: they neither lead, nor run, nor set the price to beat.
export function liveBids(date: string) {
  return and(eq(sponsorBid.date, date), ne(sponsorBid.review, "rejected"));
}

// Highest first. Live bids on a day cannot tie (each must beat the last by $1 under a lock), but say so anyway.
const topFirst = [desc(sponsorBid.amountCents), asc(sponsorBid.createdAt)] as const;

export function sponsorHref(bidId: number): string {
  return `/go/sponsor/${bidId}`;
}

// The line as the public sees it on Today and over the live feed. No amount, no bidder, no destination address: the
// link goes through /go/sponsor/[id], which counts the click.
export type PublicLine = {
  id: number;
  date: string;
  sponsorName: string;
  headline: string;
  line: string;
  logoUrl: string | null;
  isSample: boolean;
  href: string;
};

// The running line with what the server needs too (the morning email links and labels it).
export type RunningLine = PublicLine & { url: string; amountCents: number };

function toRunning(b: BidRow): RunningLine {
  return {
    id: b.id,
    date: b.date,
    sponsorName: b.sponsorName,
    headline: b.headline,
    line: b.line,
    logoUrl: b.logoUrl,
    isSample: b.isSample,
    href: sponsorHref(b.id),
    url: b.url,
    amountCents: b.amountCents,
  };
}

export function publicLine(r: RunningLine): PublicLine {
  return { id: r.id, date: r.date, sponsorName: r.sponsorName, headline: r.headline, line: r.line, logoUrl: r.logoUrl, isSample: r.isSample, href: r.href };
}

// The line running on a date, whose bidding has closed: the highest bid that is not rejected. No io() here: the live
// feed calls it outside any request.
async function readRunning(date: string): Promise<RunningLine | null> {
  const [row] = await db.select().from(sponsorBid).where(liveBids(date)).orderBy(...topFirst).limit(1);
  return row ? toRunning(row) : null;
}

// What everyone sees, signed in or not, and what the live feed sends: amounts and times, never names or user ids,
// so nobody can tell who they are bidding against. Dates are ISO strings so the same object can go over the wire.
export type PublicAuction = {
  // Server time when this was read. The browser uses it to order updates and to correct its own clock.
  at: string;
  date: string;
  closesAt: string;
  count: number;
  highCents: number | null;
  minNextCents: number;
  // The leading bid's id, so a bidder's browser can tell whether it is theirs without the server naming anyone.
  leadId: number | null;
  ladder: { id: number; amountCents: number; createdAt: string }[];
  isSample: boolean;
  // Today's line, so a take-down or the 00:00 UTC change reaches open pages without a reload.
  running: PublicLine | null;
};

// The signed-in member's own bids for the open date, and the lines of theirs that ran or are running, with counts.
export type MyBid = { id: number; amountCents: number; rejected: boolean; reviewNote: string | null; headline: string; createdAt: string };
export type MyLine = {
  id: number;
  date: string;
  amountCents: number;
  headline: string;
  impressions: number;
  clicks: number;
  status: "running" | "ran" | "taken_down";
  reviewNote: string | null;
};
export type MyBids = {
  date: string;
  bids: MyBid[];
  lines: MyLine[];
  // The member's last line, so raising a bid does not mean typing it again.
  lastAd: { sponsorName: string; headline: string; line: string; url: string; logoUrl: string | null } | null;
};

export type AuctionView = { auction: PublicAuction; mine: MyBids | null };

const LADDER_SIZE = 10;

export async function readPublicAuction(now: Date = new Date()): Promise<PublicAuction> {
  const date = openAuctionDate(now);
  const [bids, running] = await Promise.all([
    db.select().from(sponsorBid).where(liveBids(date)).orderBy(...topFirst),
    readRunning(utcDate(now)),
  ]);
  const high = bids[0] ?? null;
  return {
    at: now.toISOString(),
    date,
    closesAt: bidCloseMoment(date).toISOString(),
    count: bids.length,
    highCents: high?.amountCents ?? null,
    minNextCents: high ? high.amountCents + BID_STEP_CENTS : MIN_BID_CENTS,
    leadId: high?.id ?? null,
    ladder: bids.slice(0, LADDER_SIZE).map((b) => ({ id: b.id, amountCents: b.amountCents, createdAt: b.createdAt.toISOString() })),
    isSample: bids.some((b) => b.isSample),
    running: running ? publicLine(running) : null,
  };
}

// The winner of each date: the highest bid that is not rejected.
async function winnersOf(dates: string[]) {
  if (!dates.length) return new Set<number>();
  const rows = await db
    .selectDistinctOn([sponsorBid.date], { id: sponsorBid.id })
    .from(sponsorBid)
    .where(and(inArray(sponsorBid.date, dates), ne(sponsorBid.review, "rejected")))
    .orderBy(sponsorBid.date, ...topFirst);
  return new Set(rows.map((r) => r.id));
}

export async function readMyBids(viewerId: string, date: string, now: Date = new Date()): Promise<MyBids> {
  const today = utcDate(now);
  const [open, past] = await Promise.all([
    db
      .select()
      .from(sponsorBid)
      .where(and(eq(sponsorBid.date, date), eq(sponsorBid.userId, viewerId)))
      .orderBy(desc(sponsorBid.createdAt)),
    // The last 30 days, for "Your lines" with their counts.
    db
      .select()
      .from(sponsorBid)
      .where(and(eq(sponsorBid.userId, viewerId), gte(sponsorBid.date, addDays(today, -30)), lte(sponsorBid.date, today)))
      .orderBy(desc(sponsorBid.date), ...topFirst),
  ]);
  const won = await winnersOf([...new Set(past.map((b) => b.date))]);
  const lines: MyLine[] = past
    // A line ran if it won its day, or it was running until an editor took it down (it was shown, then rejected).
    .filter((b) => won.has(b.id) || (b.review === "rejected" && b.impressions > 0))
    .slice(0, 5)
    .map((b) => ({
      id: b.id,
      date: b.date,
      amountCents: b.amountCents,
      headline: b.headline,
      impressions: b.impressions,
      clicks: b.clicks,
      status: b.review === "rejected" ? "taken_down" : b.date === today ? "running" : "ran",
      reviewNote: b.review === "rejected" ? b.reviewNote : null,
    }));
  const last = open[0] ?? past[0];
  return {
    date,
    bids: open.map((b) => ({
      id: b.id,
      amountCents: b.amountCents,
      rejected: b.review === "rejected",
      reviewNote: b.reviewNote,
      headline: b.headline,
      createdAt: b.createdAt.toISOString(),
    })),
    lines,
    lastAd: last ? { sponsorName: last.sponsorName, headline: last.headline, line: last.line, url: last.url, logoUrl: last.logoUrl } : null,
  };
}

export async function getAuctionView(viewerId: string | null): Promise<AuctionView> {
  await io();
  const now = new Date();
  // Every page shows the panel, so any visit after 00:00 UTC tells the winner and sends yesterday's counts.
  scheduleSettle(now);
  const auction = await readPublicAuction(now);
  return { auction, mine: viewerId ? await readMyBids(viewerId, auction.date, now) : null };
}

// The date open for bids, read at request time, for the open spot on Today when nobody won (board T1).
export async function getOpenAuctionDate(): Promise<string> {
  await io();
  return openAuctionDate();
}

// The line running on a date (today unless given). Nothing runs before the date's bidding closes at 00:00 UTC.
export async function getRunningSponsor(date?: string): Promise<RunningLine | null> {
  await io();
  const now = new Date();
  const day = date ?? utcDate(now);
  if (now < bidCloseMoment(day)) return null;
  return readRunning(day);
}

// ---------------------------------------------------------------------------
// SP-05 counts. Plain counters on the bid row: no cookies, no visitor ids, no third parties.
// ---------------------------------------------------------------------------

export async function countImpression(bidId: number) {
  await db
    .update(sponsorBid)
    .set({ impressions: sql`${sponsorBid.impressions} + 1` })
    .where(eq(sponsorBid.id, bidId));
}

// Adds a click and returns the sponsor's address, but only for a line that ran or is running: the winner of a day
// whose bidding has closed, and not rejected. Anything else (an open bid, a line that was taken down) gets null.
export async function recordClick(bidId: number, now: Date = new Date()): Promise<string | null> {
  const today = utcDate(now);
  const rows = await db.execute<{ url: string }>(sql`
    update ${sponsorBid} b set clicks = b.clicks + 1
    where b.id = ${bidId} and b.review <> 'rejected' and b.date <= ${today}
      and not exists (
        select 1 from ${sponsorBid} o
        where o.date = b.date and o.review <> 'rejected'
          and (o.amount_cents > b.amount_cents or (o.amount_cents = b.amount_cents and o.created_at < b.created_at))
      )
    returning b.url`);
  return rows[0]?.url ?? null;
}

// ---------------------------------------------------------------------------
// SP-02 logo. Members upload it to /api/auction/logo first; the bid form then carries its address and a signature,
// so a bid can only use a logo its bidder uploaded (or used before), never someone else's picture.
// ---------------------------------------------------------------------------

function logoSignature(userId: string, url: string): string {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
    .update(`sponsor-logo:${userId}:${url}`)
    .digest("base64url");
}

export function signLogo(userId: string, url: string): string {
  return logoSignature(userId, url);
}

export async function logoAllowed(userId: string, url: string, token: string): Promise<boolean> {
  if (!MEDIA_URL.test(url)) return false;
  const want = Buffer.from(logoSignature(userId, url));
  const got = Buffer.from(token);
  let ok = got.length === want.length && timingSafeEqual(got, want);
  if (!ok) {
    const [used] = await db
      .select({ id: sponsorBid.id })
      .from(sponsorBid)
      .where(and(eq(sponsorBid.userId, userId), eq(sponsorBid.logoUrl, url)))
      .limit(1);
    ok = Boolean(used);
  }
  return ok && (await mediaExists(url));
}

// ---------------------------------------------------------------------------
// Placing a bid. Called by the placeBid action once it has checked the member and the form.
// ---------------------------------------------------------------------------

export type BidAd = { sponsorName: string; headline: string; line: string; url: string; logoUrl: string | null };
export type BidResult = { error?: string; saved?: string };

export async function submitBid(userId: string, cents: number, ad: BidAd, now: Date = new Date()): Promise<BidResult> {
  const date = openAuctionDate(now);
  const closesAt = bidCloseMoment(date);
  const outcome = await db.transaction(async (tx) => {
    await tx.insert(sponsorDay).values({ date, closesAt }).onConflictDoNothing();
    // Lock the day so bids are taken one at a time: no two people can both beat the same high bid.
    await tx.select({ date: sponsorDay.date }).from(sponsorDay).where(eq(sponsorDay.date, date)).for("update");
    // The day turned while this bid waited for the lock: that auction has closed.
    if (new Date() >= closesAt) return { error: "Bidding for that day closed at 00:00 UTC. Bid again for the next day." };

    const [high] = await tx
      .select({ id: sponsorBid.id, amountCents: sponsorBid.amountCents, userId: sponsorBid.userId })
      .from(sponsorBid)
      .where(liveBids(date))
      .orderBy(...topFirst)
      .limit(1);
    if (high?.userId === userId) return { error: "You already lead. Your bid stands unless someone bids more." };
    const min = high ? high.amountCents + BID_STEP_CENTS : MIN_BID_CENTS;
    if (cents < min) return { error: `Bid at least ${formatUsd(min)}. Bids rise in whole dollars.` };

    await tx.insert(sponsorBid).values({ date, userId, amountCents: cents, ...ad });
    // Postgres holds the notice until the bid commits, so the live panels never show a bid that did not happen.
    await tx.execute(sql`select pg_notify(${AUCTION_CHANNEL}, ${date})`);
    return { outbid: high && high.userId !== userId ? high : null };
  });
  if ("error" in outcome) return { error: outcome.error };

  // The member who led a moment ago hears about it once per bid of theirs that is beaten.
  if (outcome.outbid) {
    await notify({
      userId: outcome.outbid.userId,
      kind: "sponsor",
      key: `sponsor:outbid:${outcome.outbid.id}`,
      title: `You have been outbid for the top spot on ${formatDayMonth(date)}`,
      body: `The highest bid is now ${formatUsd(cents)}. Bid ${formatUsd(cents + BID_STEP_CENTS)} or more before 00:00 UTC to lead again.`,
      href: "/?bid=open",
    });
  }
  return {
    saved: `You lead with ${formatUsd(cents)} for ${formatLongDate(date)}. If yours is still the highest bid at 00:00 UTC, your line goes up on Today automatically.`,
  };
}

// ---------------------------------------------------------------------------
// Editors: reject a bid, or take down the running line (SP-03). Both need a reason, which the bidder is told.
// ---------------------------------------------------------------------------

export type RejectResult = { error: string } | { ok: string };

export async function rejectBid(bidId: number, editorId: string, reason: string, now: Date = new Date()): Promise<RejectResult> {
  const today = utcDate(now);
  const [first] = await db.select({ date: sponsorBid.date }).from(sponsorBid).where(eq(sponsorBid.id, bidId)).limit(1);
  if (!first) return { error: "That bid no longer exists." };
  if (first.date < today) return { error: "That day has ended. Its line is part of the record and is not changed." };

  type Done = { bid: BidRow; wasRunning: boolean; next: BidRow | null; dropped: number };
  const outcome = await db.transaction(async (tx): Promise<Done | { error: string }> => {
    // The same lock as a new bid, so a bid and a rejection on the same day are taken one at a time.
    await tx.select({ date: sponsorDay.date }).from(sponsorDay).where(eq(sponsorDay.date, first.date)).for("update");
    const [bid] = await tx.select().from(sponsorBid).where(eq(sponsorBid.id, bidId)).limit(1);
    if (!bid) return { error: "That bid no longer exists." };
    if (bid.review === "rejected") return { error: "That bid was already rejected." };
    const [top] = await tx.select({ id: sponsorBid.id }).from(sponsorBid).where(liveBids(bid.date)).orderBy(...topFirst).limit(1);
    const wasRunning = bid.date === today && top?.id === bid.id;
    // The bidder drops out of that day: all their bids for it, so a lower bid with the same line cannot take its place.
    const dropped = await tx
      .update(sponsorBid)
      .set({ review: "rejected", reviewNote: reason, reviewedBy: editorId, reviewedAt: now })
      .where(and(eq(sponsorBid.date, bid.date), eq(sponsorBid.userId, bid.userId), ne(sponsorBid.review, "rejected")))
      .returning({ id: sponsorBid.id });
    const [next] = await tx.select().from(sponsorBid).where(liveBids(bid.date)).orderBy(...topFirst).limit(1);
    // Every open panel, and Today's line, hear it the moment this commits.
    await tx.execute(sql`select pg_notify(${AUCTION_CHANNEL}, ${bid.date})`);
    return { bid, wasRunning, next: next ?? null, dropped: dropped.length };
  });
  if ("error" in outcome) return { error: outcome.error };
  const { bid, wasRunning, next, dropped } = outcome;
  const said = /[.!?]$/.test(reason) ? reason : `${reason}.`;

  await notify(
    wasRunning
      ? {
          userId: bid.userId,
          kind: "sponsor",
          key: `sponsor:down:${bid.id}`,
          title: "Your sponsored line was taken down",
          body: `An editor took down your line for ${formatLongDate(bid.date)} at ${formatTime(now)}. Reason: ${said} You will not be invoiced for it.`,
          href: "/?bid=open",
          data: { bidId: bid.id, reason },
        }
      : {
          userId: bid.userId,
          kind: "sponsor",
          key: `sponsor:rejected:${bid.id}`,
          title: `Your bid for ${formatDayMonth(bid.date)} was rejected`,
          body:
            bid.date === today
              ? `Reason: ${said} It no longer counts for ${formatLongDate(bid.date)}.`
              : `Reason: ${said} It no longer counts. You can bid again with a different line before 00:00 UTC.`,
          href: "/?bid=open",
          data: { bidId: bid.id, reason },
        },
  );
  // The line that now runs in its place hears straight away.
  if (wasRunning) await settleSponsor(now);

  const who = bid.sponsorName;
  if (wasRunning) {
    return {
      ok: next
        ? `Taken down. ${next.sponsorName}'s line (${formatUsd(next.amountCents)}) runs in its place now. ${who} has been told why.`
        : `Taken down. No other bid is left, so Today shows no sponsored line for the rest of the day. ${who} has been told why.`,
    };
  }
  return {
    ok: `Rejected. ${dropped === 1 ? "The bid no longer counts" : `${dropped} bids from ${who} no longer count`}. ${who} has been told why.`,
  };
}

// ---------------------------------------------------------------------------
// Settling: the winner's notice once its day starts, and the counts the morning after (SP-05). Safe to run often:
// each notice has its own key, so a repeat sends nothing. Runs after any page view (throttled), after a take-down,
// and from POST /api/auction/tick.
// ---------------------------------------------------------------------------

type SettleMemo = { at: number; day: string; sent: Set<string> };
const memo = ((globalThis as { __dhSponsorSettle?: SettleMemo }).__dhSponsorSettle ??= { at: 0, day: "", sent: new Set() });

export async function settleSponsor(now: Date = new Date()) {
  const today = utcDate(now);
  const notes: NewNotification[] = [];

  // Today's line went up at 00:00 UTC by itself; its bidder hears that it won.
  const running = await readRunning(today);
  if (running) {
    const [winner] = await db.select({ userId: sponsorBid.userId }).from(sponsorBid).where(eq(sponsorBid.id, running.id));
    // A line that took the place of one an editor took down today says so.
    const [replaced] = await db
      .select({ id: sponsorBid.id })
      .from(sponsorBid)
      .where(
        and(
          eq(sponsorBid.date, today),
          eq(sponsorBid.review, "rejected"),
          gte(sponsorBid.reviewedAt, bidCloseMoment(today)),
          gt(sponsorBid.amountCents, running.amountCents),
        ),
      )
      .limit(1);
    if (winner)
      notes.push({
        userId: winner.userId,
        kind: "sponsor",
        key: `sponsor:won:${running.id}`,
        title: replaced ? "Your line is now at the top of Today" : `You won the top spot for ${formatDayMonth(today)}`,
        body: replaced
          ? `The line above yours was taken down, so yours runs for the rest of ${formatLongDate(today)}, until 23:59 UTC. We'll send an invoice after it runs.`
          : `Yours was the highest bid at 00:00 UTC, so your line went up on Today automatically and runs until 23:59 UTC. We'll send an invoice for ${formatUsd(running.amountCents)} after it runs.`,
        href: "/",
        data: { bidId: running.id },
      });
  }

  // The morning after: how often each line was shown and clicked. The last week, in case the server was off.
  const from = addDays(today, -7);
  const to = addDays(today, -1);
  const ranRows = await db
    .selectDistinctOn([sponsorBid.date])
    .from(sponsorBid)
    .where(and(gte(sponsorBid.date, from), lte(sponsorBid.date, to), ne(sponsorBid.review, "rejected")))
    .orderBy(sponsorBid.date, ...topFirst);
  const downRows = await db
    .select()
    .from(sponsorBid)
    .where(and(gte(sponsorBid.date, from), lte(sponsorBid.date, to), eq(sponsorBid.review, "rejected"), gt(sponsorBid.impressions, 0)));
  const counts = (b: BidRow) =>
    `shown ${b.impressions.toLocaleString("en-GB")} ${b.impressions === 1 ? "time" : "times"}, ${b.clicks.toLocaleString("en-GB")} ${b.clicks === 1 ? "click" : "clicks"}`;
  for (const b of ranRows)
    notes.push({
      userId: b.userId,
      kind: "sponsor",
      key: `sponsor:report:${b.id}`,
      title: `Your line on ${formatDayMonth(b.date)}: ${counts(b)}`,
      body: `Drush Hour counted these itself, with no cookies or trackers. We'll send an invoice for ${formatUsd(b.amountCents)}.`,
      href: "/?bid=open",
      data: { bidId: b.id, impressions: b.impressions, clicks: b.clicks },
    });
  for (const b of downRows)
    notes.push({
      userId: b.userId,
      kind: "sponsor",
      key: `sponsor:report:${b.id}`,
      title: `Your line on ${formatDayMonth(b.date)}: ${counts(b)} before it was taken down`,
      body: "Drush Hour counted these itself, with no cookies or trackers. There is no invoice for a line that was taken down.",
      href: "/?bid=open",
      data: { bidId: b.id, impressions: b.impressions, clicks: b.clicks },
    });

  const fresh = notes.filter((n) => !memo.sent.has(`${n.userId}:${n.key}`));
  if (!fresh.length) return;
  await notify(fresh);
  for (const n of fresh) memo.sent.add(`${n.userId}:${n.key}`);
}

// At most once a minute per server process, and at once when the UTC date changes. Never makes a page wait.
export function scheduleSettle(now: Date = new Date()) {
  const day = utcDate(now);
  if (memo.day === day && now.getTime() - memo.at < 60_000) return;
  memo.day = day;
  memo.at = now.getTime();
  const run = () => settleSponsor(now).catch((error) => console.error("[sponsor] could not settle the slot", error));
  try {
    after(run);
  } catch {
    // Outside a request (a script): run it now.
    void run();
  }
}

// ---------------------------------------------------------------------------
// Desk (SP-03): the running line with its counts, and the open auction's bids, with the bidder's name for editors.
// ---------------------------------------------------------------------------

async function bidsWithBidder(date: string) {
  return db
    .select({ bid: sponsorBid, bidder: user.name })
    .from(sponsorBid)
    .innerJoin(user, eq(user.id, sponsorBid.userId))
    .where(eq(sponsorBid.date, date))
    .orderBy(...topFirst);
}

export async function getSponsorReview() {
  await io();
  const now = new Date();
  const today = utcDate(now);
  const openDate = openAuctionDate(now);
  const [todays, opens] = await Promise.all([bidsWithBidder(today), bidsWithBidder(openDate)]);

  const todayLive = todays.filter((b) => b.bid.review !== "rejected");
  const running = todayLive[0] ?? null;
  // Taking the line down drops all its bidder's bids, so the next line is another bidder's.
  const next = todayLive.find((b) => b.bid.userId !== running?.bid.userId) ?? null;
  // Bids for today that editors turned down after the day started: lines taken down, and bids below them.
  const dayStart = bidCloseMoment(today);
  const takenDown = todays.filter((b) => b.bid.review === "rejected" && b.bid.reviewedAt !== null && b.bid.reviewedAt >= dayStart);

  // Only each bidder's highest bid can win, so earlier, lower ones are not listed.
  const seen = new Set<string>();
  const top = opens.filter((b) => !seen.has(b.bid.userId) && Boolean(seen.add(b.bid.userId)));
  const live = top.filter((b) => b.bid.review !== "rejected");
  return {
    now,
    today,
    running,
    next,
    takenDown,
    open: {
      date: openDate,
      closesAt: bidCloseMoment(openDate),
      bids: [...live, ...top.filter((b) => b.bid.review === "rejected")],
      leaderId: live[0]?.bid.id ?? null,
      hidden: opens.length - top.length,
    },
  };
}
