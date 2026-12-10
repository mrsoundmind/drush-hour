// Extra sample bids for the sponsored slot (SP-01 to SP-05), beside the main seed's (today's line and the open
// auction, in scripts/seed.ts). These add the two days before today, with the counts each line collected, so the
// morning-after notice and "Your lines on Today" have something to show, and one rejected bid in the open auction
// with its reason, so the Desk shows a rejection. The open auction's leader and count do not change.
//   npx tsx --env-file=.env.local scripts/seed/run.ts sponsor
// Safe to run twice: it first deletes its own rows (sample bids on past days, which the main seed never writes, and
// the sample rejected bid in the open auction).
import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { addDays, bidCloseMoment, utcDate } from "@/lib/dates";

const { sponsorDay, sponsorBid } = schema;

// The main seed's sample ads (scripts/seed.ts). Links go to example.com so no sample points at a real business.
const ads = {
  harbour: {
    userId: "seed-harbour",
    sponsorName: "Harbour Labs",
    headline: "Drupal 11 upgrade audits in ten days",
    line: "A fixed-price review of your modules, theme and hosting, with a written upgrade plan.",
    url: "https://example.com/harbour-labs",
  },
  brightfield: {
    userId: "seed-brightfield",
    sponsorName: "Brightfield Digital",
    headline: "Hosting for LocalGov Drupal councils",
    line: "Managed hosting, with security updates applied on the day they are released.",
    url: "https://example.com/brightfield-digital",
  },
  northgate: {
    userId: "seed-northgate",
    sponsorName: "Northgate Digital",
    headline: "WCAG 2.2 audits for Drupal sites",
    line: "A manual audit against WCAG 2.2 AA, with each fix written up as a Drupal issue.",
    url: "https://example.com/northgate-digital",
  },
};

const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00Z`);

export default async function seed() {
  const today = utcDate();
  const yesterday = addDays(today, -1);
  const before = addDays(today, -2);
  const open = addDays(today, 1);

  await db.delete(sponsorBid).where(and(eq(sponsorBid.isSample, true), lt(sponsorBid.date, today)));
  await db.delete(sponsorBid).where(and(eq(sponsorBid.isSample, true), eq(sponsorBid.date, open), eq(sponsorBid.review, "rejected")));

  // Placed in the last two hours, but never before today began (bids for the open date start today).
  const placed = new Date(Math.max(at(today, "00:00").getTime(), Date.now() - 2 * 3_600_000));
  const reviewed = new Date(Math.min(placed.getTime() + 20 * 60_000, Date.now()));

  for (const date of [before, yesterday, open]) {
    await db.insert(sponsorDay).values({ date, closesAt: bidCloseMoment(date) }).onConflictDoNothing();
  }

  await db.insert(sponsorBid).values([
    // Two days ago: Northgate won at $31 and its line ran all day.
    { date: before, ...ads.harbour, amountCents: 1800, isSample: true, createdAt: at(addDays(before, -1), "10:12") },
    { date: before, ...ads.northgate, amountCents: 3100, impressions: 962, clicks: 22, isSample: true, createdAt: at(addDays(before, -1), "21:40") },
    // Yesterday: Brightfield won at $28.
    { date: yesterday, ...ads.northgate, amountCents: 1900, isSample: true, createdAt: at(addDays(yesterday, -1), "08:05") },
    { date: yesterday, ...ads.brightfield, amountCents: 2800, impressions: 1184, clicks: 39, isSample: true, createdAt: at(addDays(yesterday, -1), "19:33") },
    // The open auction: an early Harbour Labs bid an editor rejected. It does not count, so the leader stays the same.
    {
      date: open,
      ...ads.harbour,
      url: "https://example.com/harbour-labs-old-offer",
      amountCents: 200,
      review: "rejected" as const,
      reviewNote: "The link goes to an offer that has ended.",
      reviewedBy: "seed-editor",
      reviewedAt: reviewed,
      isSample: true,
      createdAt: placed,
    },
  ]);
}
