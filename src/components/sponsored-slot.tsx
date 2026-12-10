// SP-04, SP-05: the sponsored line at the top of Today. A server component: each render of the running line adds one
// impression after the page is sent (after() from next/server), so the page never waits for the count. No cookies,
// no visitor ids, no third-party trackers. The line itself is live (LiveSponsoredSlot): a take-down or the 00:00 UTC
// change reaches an open page without a reload.
// The bid form's preview uses SponsoredLine from bid-form.tsx, the same template, without the count.
import { after } from "next/server";
import { countImpression, publicLine, type RunningLine } from "@/lib/sponsor";
import { LiveSponsoredSlot } from "./live-bid";

// On a day nobody won, the slot shows the open spot instead (board T1, approved 10 Dec 2026), so it is always there.
// The page passes the open date in. This slot does no io() of its own: other parts of Today call after(), and once a
// response closes early (a HEAD request) Next.js refuses any io() later in the render ("used io() inside after()").
export function SponsoredSlot({ ad, openDate }: { ad: RunningLine | null; openDate: string }) {
  if (ad) {
    after(() => countImpression(ad.id).catch((error) => console.error("[sponsor] could not count an impression", error)));
  }
  return <LiveSponsoredSlot initial={ad ? publicLine(ad) : null} openDate={openDate} />;
}
