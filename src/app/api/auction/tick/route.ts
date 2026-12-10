// The sponsored slot's schedule: tells the day's winner its line went up at 00:00 UTC, and sends each sponsor the
// morning-after counts (SP-05). Page views do this too, so it happens even without the schedule; this covers quiet
// hours. Same secret as the Claude and mail ticks. Safe to call often: every notice has its own key.
import { timingSafeEqual } from "node:crypto";
import { tickSecret } from "@/lib/claude/tick-secret";
import { settleSponsor } from "@/lib/sponsor";

export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("x-tick") ?? "");
  const want = Buffer.from(tickSecret());
  if (!process.env.BETTER_AUTH_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Not allowed", { status: 403 });
  }
  await settleSponsor(new Date());
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
