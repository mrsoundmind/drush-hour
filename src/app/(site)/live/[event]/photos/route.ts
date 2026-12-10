// "Add a photo of a slide. For people at the session. Slides only, no photos of people."
// A route rather than a server action, because a photo can be up to 5 MB and actions take 1 MB.
// The type is read from the file's first bytes, never from its name; the file gets a random name under
// storage/uploads and is served by /media/[file].
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { PHOTO_MAX_BYTES } from "@/components/live/constants";
import { saveImage } from "@/lib/admin/uploads";
import { auth } from "@/lib/auth";
import { sessionForWrite, sessionHref } from "@/lib/live";

const fields = z.object({
  sessionId: z.coerce.number().int().positive(),
  alt: z
    .string()
    .trim()
    .min(3, "Describe the slide in a few words. Screen readers read it out.")
    .max(300, "Keep the description under 300 characters."),
});

export async function POST(request: NextRequest, ctx: { params: Promise<{ event: string }> }) {
  const { event: eventSlug } = await ctx.params;
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  let back = `/live/${encodeURIComponent(eventSlug)}`;
  const answer = (status: number, body: { ok?: string; error?: string }) => {
    if (wantsJson) return NextResponse.json(body, { status });
    // Without JavaScript the form posts here directly: go back to the session with the outcome.
    const url = new URL(back, request.url);
    url.searchParams.set("photo", body.ok ? "added" : "failed");
    return NextResponse.redirect(url, 303);
  };

  // Same site only. Browsers always send Origin with a POST.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return answer(403, { error: "That request did not come from Drush Hour." });

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return answer(401, { error: "Sign in to add a photo." });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > PHOTO_MAX_BYTES + 256 * 1024) return answer(413, { error: "The photo is over 5 MB. Choose a smaller one." });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return answer(400, { error: "The photo did not arrive. Try again." });
  }
  const parsed = fields.safeParse({ sessionId: form.get("sessionId"), alt: form.get("alt") ?? "" });
  if (!parsed.success) return answer(400, { error: parsed.error.issues[0].message });
  const target = await sessionForWrite(parsed.data.sessionId);
  if (!target || target.event.slug !== eventSlug) return answer(404, { error: "That session no longer exists." });
  back = sessionHref(target.event.slug, target.session.id);
  if (!target.roomOpen) return answer(409, { error: "The room is not open yet." });
  if (!target.started) return answer(409, { error: "Photos open when the session starts." });

  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return answer(400, { error: "Choose a photo of the slide." });
  if (file.size > PHOTO_MAX_BYTES) return answer(413, { error: "The photo is over 5 MB. Choose a smaller one." });
  const saved = await saveImage(new Uint8Array(await file.arrayBuffer()));
  if ("error" in saved) return answer(400, { error: saved.error });

  await db.insert(schema.slidePhoto).values({
    sessionId: target.session.id,
    userId: session.user.id,
    imageUrl: saved.url,
    imageAlt: parsed.data.alt,
  });
  return answer(201, { ok: "Photo added. Thank you." });
}
