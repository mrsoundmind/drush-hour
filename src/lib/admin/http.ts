// For Admin's route handlers (uploads and writing help), which take files over the 1 MB server action limit
// or run for longer than one action should hold the queue. Same checks as an action: an Admin session,
// and a request from this site's own pages.
import "server-only";
import { getAdmin, type Admin } from "./session";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

// The Origin header must name this host. Browsers always send it on a POST from a page.
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function adminFor(request: Request): Promise<{ admin: Admin } | { response: Response }> {
  const admin = await getAdmin();
  if (!admin) return { response: json({ ok: false, error: "Your Admin session has ended. Sign in again.", link: "/admin/sign-in" }, 401) };
  if (!sameOrigin(request)) return { response: json({ ok: false, error: "That request did not come from Admin." }, 403) };
  return { admin };
}

// Refuses a body larger than `max` before reading it.
export function tooLarge(request: Request, max: number): boolean {
  const n = Number(request.headers.get("content-length"));
  return Number.isFinite(n) && n > max;
}
