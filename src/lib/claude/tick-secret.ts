// The secret the 15-minute schedule sends to /api/claude/tick, made from BETTER_AUTH_SECRET.
// No "server-only" here: src/instrumentation.ts imports it outside the React server graph.
import { createHmac } from "node:crypto";

export function tickSecret(): string {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update("claude-tick").digest("base64url");
}
