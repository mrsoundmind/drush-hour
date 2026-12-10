// The 15-minute schedule (src/instrumentation.ts) calls this on the same computer: after the 06:30 UTC lock it puts
// today's edition together if no editor published one. The call carries the same secret as the other ticks.
import { timingSafeEqual } from "node:crypto";
import { tickSecret } from "@/lib/claude/tick-secret";
import { autoPickEdition } from "@/lib/edition-auto";

export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("x-tick") ?? "");
  const want = Buffer.from(tickSecret());
  if (!process.env.BETTER_AUTH_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Not allowed", { status: 403 });
  }
  return Response.json(await autoPickEdition());
}
