// One-click sign-in as a test account (development only). A plain form POST, so the browser makes a full page load
// through the real sign-in link: Better Auth writes the link to the dev mailbox, this takes it from there and sends
// the browser to it, and the session is made exactly as a member's would be. The account is made here the first
// time; "New member (test)" is deleted with everything it did and made again on every sign-in, and so is
// "Full demo (test)", which comes back already filled in.
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { auth } from "@/lib/auth";
import { remakeFullDemo } from "@/lib/demo-fill";
import { demoLoginsEnabled, TEST_ACCOUNTS } from "@/lib/demo-logins";

// This machine only: localhost, 127.0.0.1 or [::1], on any port. A public link to the dev server (a tunnel) is
// another host, so it is refused.
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

const input = z.object({
  email: z.enum(TEST_ACCOUNTS.map((m) => m.email) as [string, ...string[]]),
  next: z
    .string()
    .regex(/^\/(?!\/)/)
    .default("/"),
});

export async function POST(req: NextRequest) {
  if (!demoLoginsEnabled())
    return new NextResponse("Not found", { status: 404 });
  // Only from this site's own sign-in page, opened on this machine. The check is against the address the browser
  // used (the Host header), not the dev server's own idea of its address, which is always localhost: at
  // http://127.0.0.1:3071 the old check refused every sign-in (bug found 5 Dec 2026, fixed 8 Dec).
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  if (!LOOPBACK.test(host) || (origin && hostOf(origin) !== host))
    return new NextResponse("Forbidden", { status: 403 });
  const self = new URL(req.url);
  self.host = host;
  const back = (q: string) =>
    NextResponse.redirect(new URL(`/sign-in${q}`, self), 303);
  const form = await req.formData();
  const parsed = input.safeParse({
    email: form.get("email"),
    next: form.get("next") || undefined,
  });
  if (!parsed.success) return back("?demo=failed");
  const { email, next } = parsed.data;
  const account = TEST_ACCOUNTS.find((m) => m.email === email)!;
  if (account.kind === "filled") {
    // Full demo is deleted, made again and filled in one step (lib/demo-fill.ts).
    try {
      await remakeFullDemo(account);
    } catch (error) {
      console.error("[demo-sign-in] could not make Full demo", error);
      return back("?demo=failed");
    }
  } else {
    if (account.kind === "fresh") {
      // Everything the account did goes with it; its profile is a person subject, which would otherwise stay behind.
      const [old] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email));
      if (old) {
        await db.delete(schema.subject).where(and(eq(schema.subject.userId, old.id), eq(schema.subject.kind, "person")));
        await db.delete(schema.user).where(eq(schema.user.id, old.id));
      }
    }
    // An ordinary member has been through the welcome screens and the tour; the new one has not.
    const done = account.kind === "fresh" ? null : new Date();
    await db
      .insert(schema.user)
      .values({
        id: randomUUID(),
        name: account.name,
        email,
        emailVerified: true,
        onboardedAt: done,
        tourDoneAt: done,
      })
      .onConflictDoNothing({ target: schema.user.email });
  }

  // Only a link written after this moment counts, so an old one is never reused.
  const [{ last }] = await db
    .select({
      last: sql<number>`coalesce(max(${schema.devOutbox.id}), 0)::int`,
    })
    .from(schema.devOutbox);
  await auth.api.signInMagicLink({
    body: { email, callbackURL: next },
    headers: req.headers,
  });
  const [mail] = await db
    .select({ url: schema.devOutbox.url })
    .from(schema.devOutbox)
    .where(and(eq(schema.devOutbox.to, email), gt(schema.devOutbox.id, last)))
    .orderBy(desc(schema.devOutbox.id))
    .limit(1);
  if (!mail) return back("?demo=failed");
  // The link is written for BETTER_AUTH_URL (localhost), and signing in finishes there: started at 127.0.0.1, the
  // member arrives signed in at localhost, the app's own address.
  return NextResponse.redirect(mail.url, 303);
}
