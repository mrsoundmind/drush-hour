// One-click unsubscribe (RFC 8058). Mail apps POST "List-Unsubscribe=One-Click" here from the List-Unsubscribe
// header. The signed token is the only proof needed, and it turns off only the one choice it names.
// A GET (a person or a link scanner opening the URL) changes nothing and goes to the confirmation page.
import { NextResponse } from "next/server";
import { applyUnsubscribe, verifyUnsubscribeToken } from "@/lib/email";

const text = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const token = verifyUnsubscribeToken(new URL(request.url).searchParams.get("t"));
  if (!token) return text("This unsubscribe link does not work.", 400);
  await applyUnsubscribe(token.userId, token.choice);
  return text("Unsubscribed. Nothing else has changed.");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const to = new URL("/email/unsubscribe", url);
  const t = url.searchParams.get("t");
  if (t) to.searchParams.set("t", t);
  return NextResponse.redirect(to, 303);
}
