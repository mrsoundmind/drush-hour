// Sponsored slot on the Desk (SP-03, SP-05). There is no approval step: the highest bid at 00:00 UTC runs by itself.
// Editors see the running line with its counts and can take it down, with a reason; the next highest bid then runs
// at once. Below that, the open auction's bids, each with Reject and a reason. Behind the Admin sign-in; both forms
// post to reviewBid, which checks the Admin session again.
import Image from "next/image";
import { CircleCheck } from "lucide-react";
import { BidDecisionForm } from "@/components/bid-form";
import { formatLongDate, formatTime } from "@/lib/dates";
import { formatUsd, getSponsorReview } from "@/lib/sponsor";
import { Card, SampleTag, initials } from "../ui";

export type SponsorSlots = Awaited<ReturnType<typeof getSponsorReview>>;
type Entry = SponsorSlots["open"]["bids"][number];

// The Sponsor tab's count. Nothing waits for an editor any more: the highest bid runs by itself, and editors step in
// only to reject. Kept so the Desk's tab counts stay the same shape.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the Desk page passes the slots; nothing in them waits.
export function pendingBids(slots: SponsorSlots): number {
  return 0;
}

const n = (x: number) => x.toLocaleString("en-GB");

function host(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function Logo({ name, url }: { name: string; url: string | null }) {
  return url ? (
    <Image src={url} alt={`${name} logo`} width={40} height={40} unoptimized className="h-10 w-10 shrink-0 rounded-lg border border-line bg-white object-contain" />
  ) : (
    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-wash text-xs font-extrabold">
      {initials(name)}
    </span>
  );
}

function BidLines({ entry }: { entry: Entry }) {
  const { bid, bidder } = entry;
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[15px] font-bold break-words">{bid.headline}</p>
      <p className="text-sm break-words text-body">{bid.line}</p>
      <p className="mt-0.5 text-sm break-words text-muted">
        {bid.sponsorName} · bid by {bidder} ·{" "}
        <a href={bid.url} target="_blank" rel="noopener noreferrer nofollow" className="underline hover:text-ink">
          {host(bid.url)}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}

export function SponsorReview({ slots }: { slots: SponsorSlots }) {
  const { running, next, takenDown, open, today, now } = slots;
  const ctr = running && running.bid.impressions ? ((running.bid.clicks / running.bid.impressions) * 100).toFixed(1) : null;
  const hoursLeft = Math.max(0, Math.round((open.closesAt.getTime() - now.getTime()) / 3_600_000));

  return (
    <>
      <Card className="px-5 py-5" label={`Sponsored line running on ${formatLongDate(today)}`}>
        <h2 className="text-xl font-extrabold">Sponsored line · running now</h2>
        <p className="mt-1 text-sm text-body">
          {formatLongDate(today)}, until 23:59 UTC. It went up by itself at 00:00 UTC as the highest bid. Take it down if it breaks the rules;
          the next highest bid runs in its place at once.
        </p>
        {running ? (
          <div className="mt-3">
            <div className="flex items-start gap-3">
              <Logo name={running.bid.sponsorName} url={running.bid.logoUrl} />
              <BidLines entry={running} />
              {running.bid.isSample ? <SampleTag /> : null}
              <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
                <CircleCheck aria-hidden className="h-4 w-4 text-tick" />
                Running · {formatUsd(running.bid.amountCents)}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-3 rounded-xl bg-wash px-4 py-3 text-sm">
              <div>
                <dt className="text-muted">Impressions</dt>
                <dd className="text-lg font-extrabold tabular-nums">{n(running.bid.impressions)}</dd>
              </div>
              <div>
                <dt className="text-muted">Clicks</dt>
                <dd className="text-lg font-extrabold tabular-nums">{n(running.bid.clicks)}</dd>
              </div>
              <div>
                <dt className="text-muted">Click rate</dt>
                <dd className="text-lg font-extrabold tabular-nums">{ctr === null ? "None yet" : `${ctr}%`}</dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-body">
              {next
                ? `If you take it down, ${next.bid.sponsorName}'s line (${formatUsd(next.bid.amountCents)}, bid by ${next.bidder}) runs in its place.`
                : "If you take it down, no other bid is left, so Today shows no sponsored line for the rest of the day."}
            </p>
            {/* Keyed by place, not by bid, so the outcome message stays when the next line takes over. */}
            <BidDecisionForm key="take-down" bidId={running.bid.id} takeDown label={`the running line from ${running.bid.sponsorName}`} />
          </div>
        ) : (
          <p className="mt-3 text-[15px] text-body">No sponsored line is running today.</p>
        )}
        {takenDown.length ? (
          <div className="mt-4 border-t border-line pt-3">
            <h3 className="text-sm font-bold">Taken down or rejected today</h3>
            <ul className="mt-1 space-y-1 text-sm text-body">
              {takenDown.map(({ bid, bidder }) => (
                <li key={bid.id}>
                  {formatUsd(bid.amountCents)} · {bid.sponsorName} ({bidder}) at {bid.reviewedAt ? formatTime(bid.reviewedAt) : "[time]"}
                  {bid.impressions ? `, after ${n(bid.impressions)} impressions and ${n(bid.clicks)} clicks` : ""}. Reason: {bid.reviewNote ?? "[none given]"}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      <Card className="px-5 py-5" label={`Open auction for ${formatLongDate(open.date)}`}>
        <h2 className="text-xl font-extrabold">Open auction · {formatLongDate(open.date)}</h2>
        <p className="mt-1 text-sm text-body">
          Bidding closes at 00:00 UTC{hoursLeft ? `, in about ${hoursLeft} h` : ""}. The highest bid then goes up on Today by itself. Check the
          leading lines first: the link, and that the line does not read as an article. Reject any that break the rules.
          {open.hidden ? ` Showing each bidder's highest bid; ${open.hidden} earlier ${open.hidden === 1 ? "bid is" : "bids are"} hidden.` : ""}
        </p>
        {open.bids.length ? (
          <ul className="mt-3 divide-y divide-line">
            {open.bids.map((entry) => {
              const { bid } = entry;
              const isRejected = bid.review === "rejected";
              return (
                <li key={bid.id} className="py-3" aria-label={`Bid of ${formatUsd(bid.amountCents)} from ${bid.sponsorName}`}>
                  <div className="flex items-start gap-3">
                    <span className="w-14 shrink-0 text-[15px] font-bold tabular-nums">{formatUsd(bid.amountCents)}</span>
                    <Logo name={bid.sponsorName} url={bid.logoUrl} />
                    <BidLines entry={entry} />
                    {bid.isSample ? <SampleTag /> : null}
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold">
                      {isRejected ? (
                        <span className="text-warn">Rejected</span>
                      ) : bid.id === open.leaderId ? (
                        <>
                          <CircleCheck aria-hidden className="h-4 w-4 text-tick" />
                          Leading
                        </>
                      ) : (
                        <span className="text-muted">Outbid</span>
                      )}
                    </span>
                  </div>
                  {isRejected ? (
                    <p className="mt-1 pl-[124px] text-sm text-muted">
                      Reason: {bid.reviewNote ?? "[none given]"}
                      {bid.reviewedAt ? ` · ${formatTime(bid.reviewedAt)}` : ""}
                    </p>
                  ) : (
                    <div className="pl-[124px]">
                      <BidDecisionForm bidId={bid.id} takeDown={false} label={`the bid of ${formatUsd(bid.amountCents)} from ${bid.sponsorName}`} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-[15px] text-body">No bids yet.</p>
        )}
        <p className="mt-3 text-sm text-muted">Sponsors hear the decision and the reason, and nothing else. They never see editorial plans.</p>
      </Card>
    </>
  );
}
