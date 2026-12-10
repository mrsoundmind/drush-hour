// The picture for an article, sent as soon as the editor picks it. Returns its /media address; the
// article form carries that address and saves it with the article.
import { adminFor, json, tooLarge } from "@/lib/admin/http";
import { IMAGE_MAX_BYTES, saveImage } from "@/lib/admin/uploads";

const BIG = "The picture is over 5 MB. Choose a smaller one.";

export async function POST(request: Request) {
  const who = await adminFor(request);
  if ("response" in who) return who.response;
  if (tooLarge(request, IMAGE_MAX_BYTES + 64 * 1024)) return json({ ok: false, error: BIG }, 413);
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("image");
  } catch {
    return json({ ok: false, error: "The picture did not arrive. Try again." }, 400);
  }
  if (!(file instanceof File) || file.size === 0) return json({ ok: false, error: "Choose a picture." }, 400);
  if (file.size > IMAGE_MAX_BYTES) return json({ ok: false, error: BIG }, 413);
  const saved = await saveImage(new Uint8Array(await file.arrayBuffer()));
  if ("error" in saved) return json({ ok: false, error: saved.error }, 415);
  return json({ ok: true, url: saved.url });
}
