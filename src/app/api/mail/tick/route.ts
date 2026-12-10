// The email schedule. src/instrumentation.ts calls this every 15 minutes on the same computer, with the
// same secret as the Claude tick. Every tick alerts the followers of security articles that have gone live without
// an alert yet, such as scheduled ones (MD-03). The morning edition goes out in the 07:00 UTC hour and the weekly
// digest in the 08:00 UTC hour on Saturdays. Every sender keeps a record per member, so a repeat call sends nothing.
import { timingSafeEqual } from "node:crypto";
import { tickSecret } from "@/lib/claude/tick-secret";
import { sendMorningEditions, sendWeeklyDigests } from "@/lib/email";
import { alertDueSecurityArticles } from "@/lib/security-alerts";

export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("x-tick") ?? "");
  const want = Buffer.from(tickSecret());
  if (!process.env.BETTER_AUTH_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Not allowed", { status: 403 });
  }
  const now = new Date();
  const hour = now.getUTCHours();
  const result: Record<string, unknown> = {};
  // Each job runs on its own: one failing never stops the others.
  const run = async (name: string, job: () => Promise<unknown>) => {
    try {
      result[name] = await job();
    } catch (error) {
      console.error(`[mail] ${name} failed`, error);
      result[name] = { error: error instanceof Error ? error.message : String(error) };
    }
  };
  await run("security", () => alertDueSecurityArticles(now));
  if (hour === 7) await run("morning", () => sendMorningEditions(now));
  if (now.getUTCDay() === 6 && hour === 8) await run("weekly", () => sendWeeklyDigests(now));
  return Response.json(result);
}
