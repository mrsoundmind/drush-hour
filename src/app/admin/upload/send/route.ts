// Upload as a draft. A route handler, not a server action: a Word file can pass the 1 MB action limit,
// and Claude's headline can take a minute.
import { adminFor, json, tooLarge } from "@/lib/admin/http";
import { draftFromUpload, FILE_MAX_BYTES } from "@/lib/admin/upload-draft";

export async function POST(request: Request) {
  const who = await adminFor(request);
  if ("response" in who) return who.response;
  if (tooLarge(request, FILE_MAX_BYTES + 64 * 1024)) return json({ ok: false, error: "The file is over 2 MB. Choose a smaller one.", field: "file" }, 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: "The upload did not arrive. Try again." }, 400);
  }
  const f = form.get("file");
  const file = f instanceof File && f.size > 0 && f.name ? f : null;
  const link = String(form.get("link") ?? "").trim().slice(0, 2000);
  const claude = form.get("claude") === "on";
  const result = await draftFromUpload(who.admin, { file, link, claude }, request.signal);
  if (!result.ok) return json(result, 400);
  return json({ ok: true, href: `/admin/articles/${result.id}/edit?from=${result.byClaude ? "upload-claude" : "upload"}` });
}
