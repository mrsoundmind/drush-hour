// "Sign in to join Drush Hour" on a Standing card: remembers whose card it was (so they earn 5 Standing, once,
// if the newcomer takes part), then goes to sign-in. A link, not a form: signed-out visitors see no submit buttons.
import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/db";
import { REFERRAL_COOKIE } from "@/lib/profiles";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeURIComponent((await params).slug).toLowerCase();
  const valid = /^[a-z0-9-]{1,80}$/.test(slug);
  const [s] = valid
    ? await db
        .select({ id: schema.subject.id, userId: schema.subject.userId })
        .from(schema.subject)
        .where(and(eq(schema.subject.slug, slug), eq(schema.subject.kind, "person")))
        .limit(1)
    : [];
  const next = s?.userId ? `/people/${slug}/card` : "/";
  const res = NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(next)}`, request.url), 303);
  if (s?.userId) res.cookies.set(REFERRAL_COOKIE, slug, { httpOnly: true, sameSite: "lax", maxAge: 30 * 24 * 60 * 60, path: "/" });
  return res;
}
