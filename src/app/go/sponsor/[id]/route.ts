// SP-05 clicks. The sponsored line on Today links here; this adds one click and sends the reader on to the sponsor's
// address with a 302. Only for a line that ran or is running (the winner of a day whose bidding has closed, and not
// taken down): anything else is a 404. No cookies, no visitor ids, and no referrer passed on.
import { io } from "next/cache";
import { recordClick } from "@/lib/sponsor";

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

export async function GET(_request: Request, ctx: RouteContext<"/go/sponsor/[id]">) {
  await io();
  const { id } = await ctx.params;
  if (!/^[1-9]\d{0,8}$/.test(id)) return notFound();
  const url = await recordClick(Number(id));
  if (!url) return notFound();
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
