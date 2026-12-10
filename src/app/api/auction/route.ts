// The open auction plus, when signed in, the member's own bids. The bid panel calls this after a bid,
// when the close passes, and when the live feed reports a change that may affect the member's bids.
import { getAuctionView } from "@/lib/sponsor";
import { getViewer } from "@/lib/viewer";

export async function GET() {
  const viewer = await getViewer();
  return Response.json(await getAuctionView(viewer?.id ?? null), { headers: { "Cache-Control": "no-store" } });
}
