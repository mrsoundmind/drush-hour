// SP-02: the sponsor's logo, sent as soon as the bidder picks it, so the preview shows the real file. A route rather
// than part of the bid action, because server actions take 1 MB in all and a logo alone may be 1 MB.
// The type is read from the file's first bytes, never from its name. It returns the /media address and a signature
// tying that address to this member; the bid form sends both back with the bid.
import { json, sameOrigin, tooLarge } from "@/lib/admin/http";
import { saveImage, sniffImage } from "@/lib/admin/uploads";
import { LOGO_MAX_BYTES, signLogo } from "@/lib/sponsor";
import { getViewer } from "@/lib/viewer";

const BIG = "The logo is over 1 MB. Choose a smaller file.";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "That request did not come from Drush Hour." }, 403);
  const viewer = await getViewer();
  if (!viewer) return json({ ok: false, error: "Sign in to add a logo." }, 401);
  if (tooLarge(request, LOGO_MAX_BYTES + 64 * 1024)) return json({ ok: false, error: BIG }, 413);

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("logo");
  } catch {
    return json({ ok: false, error: "The logo did not arrive. Try again." }, 400);
  }
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: "Choose a logo file." }, 400);
  if (file.size > LOGO_MAX_BYTES) return json({ ok: false, error: BIG }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sniffImage(bytes)) return json({ ok: false, error: "Choose a PNG, JPEG or WebP file." }, 415);
  const saved = await saveImage(bytes);
  if ("error" in saved) return json({ ok: false, error: saved.error }, 415);
  return json({ ok: true, url: saved.url, token: signLogo(viewer.id, saved.url) });
}
