"use server";
// Unsubscribe from one email without signing in. The signed token in the link is the only proof needed, and it
// can only turn off the one choice it names (HMAC with BETTER_AUTH_SECRET, see src/lib/email.ts).
import { z } from "zod";
import { applyUnsubscribe, describeChoice, verifyUnsubscribeToken } from "@/lib/email";

export type UnsubscribeState = { ok?: string; error?: string };

const BROKEN = "This link does not work. It may have been copied only in part. You can change every email in Settings after signing in.";

export async function unsubscribe(_prev: UnsubscribeState, formData: FormData): Promise<UnsubscribeState> {
  const parsed = z.string().min(10).max(400).safeParse(formData.get("t"));
  const token = parsed.success ? verifyUnsubscribeToken(parsed.data) : null;
  if (!token) return { error: BROKEN };
  const info = await describeChoice(token.userId, token.choice);
  if (!info) return { error: "There is nothing to turn off. The account or the project may no longer exist." };
  const changed = await applyUnsubscribe(token.userId, token.choice);
  // No refresh(): it would re-render the page as "already off" and drop this confirmation. Nothing else on the
  // page depends on the choice.
  return { ok: changed ? `Done. ${info.done}. Nothing else has changed.` : `${info.already}. Nothing has changed.` };
}
