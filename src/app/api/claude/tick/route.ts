// The 15-minute schedule (src/instrumentation.ts) calls this on the same computer. It starts a run
// when the pipeline is on. The call carries a secret made from BETTER_AUTH_SECRET.
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { claudeVia } from "@/lib/claude";
import { executeRun, getPipelineSettings, startRun } from "@/lib/claude/pipeline";
import { triageQueue } from "@/lib/claude/triage";
import { tickSecret } from "@/lib/claude/tick-secret";

export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("x-tick") ?? "");
  const want = Buffer.from(tickSecret());
  if (!process.env.BETTER_AUTH_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Not allowed", { status: 403 });
  }
  // AI triage of the moderation queue rides on the same switch as the pipeline.
  if (!(await getPipelineSettings()).paused && claudeVia() !== "off") {
    after(() => triageQueue().catch((error) => console.error("[claude] triage failed", error)));
  }
  const started = await startRun({ userId: null });
  if (started.id === null) return Response.json({ started: false, reason: started.reason });
  const id = started.id;
  after(() => executeRun(id));
  return Response.json({ started: true, id });
}
