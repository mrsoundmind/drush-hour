// How far a member has got through the welcome steps, so a later step cannot be opened by typing its address before
// the earlier ones are done: the progress bar then showed steps as done that were not (bug found 5 Dec 2026, fixed
// 8 Dec). Step 2 saves nothing when a member picks no follows, so the data alone cannot tell whether it was done;
// a cookie set by each step's Continue can. It carries the member's id, so another account on the same browser
// starts at step 1.
import { cookies } from "next/headers";

const NAME = "dh_welcome";

export type Step = 1 | 2 | 3;

export async function reachedStep(userId: string): Promise<Step> {
  const value = (await cookies()).get(NAME)?.value ?? "";
  const cut = value.lastIndexOf(":");
  if (cut < 1 || value.slice(0, cut) !== userId) return 1;
  const n = Number(value.slice(cut + 1));
  return n === 2 || n === 3 ? n : 1;
}

// Only ever moves forward, so Back and then Continue again never loses ground.
export async function markReached(userId: string, step: 2 | 3) {
  if ((await reachedStep(userId)) >= step) return;
  (await cookies()).set(NAME, `${userId}:${step}`, { httpOnly: true, sameSite: "lax", path: "/welcome", maxAge: 60 * 60 * 24 * 30 });
}

export async function clearReached() {
  (await cookies()).delete({ name: NAME, path: "/welcome" });
}
