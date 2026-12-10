// Writing help from Claude for the Write and Edit screens. A route handler, not a server action: a Claude
// answer can take a minute, and actions run one at a time, so Save would wait behind it.
// It changes nothing and saves nothing: it returns suggestions for the editor to use or dismiss.
import { z } from "zod";
import { adminFor, json, tooLarge } from "@/lib/admin/http";
import { decodeText, FetchRefused, safeFetch } from "@/lib/admin/safe-fetch";
import { htmlToBody, plainToBody } from "@/lib/admin/text-from";
import { claudeProblem, HELP_KINDS, writeHelp } from "@/lib/admin/write-help";

const input = z.object({
  kind: z.enum(HELP_KINDS),
  title: z.string().max(500),
  summary: z.string().max(1000),
  body: z.string().max(100_000),
  sourceUrl: z.string().max(2000),
  instruction: z.string().max(600).optional(),
});

// One answer at a time per editor, so a double press does not spend the Claude plan twice.
const globalForHelp = globalThis as unknown as { adminHelpBusy?: Set<string> };
const busy = (globalForHelp.adminHelpBusy ??= new Set<string>());

export async function POST(request: Request) {
  const who = await adminFor(request);
  if ("response" in who) return who.response;
  if (tooLarge(request, 300_000)) return json({ ok: false, error: "The draft is too long to send to Claude." }, 413);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: "Something went wrong with that request. Reload the page and try again." }, 400);
  const d = parsed.data;

  const hasText = (d.title + d.summary + d.body).trim().length > 0;
  if (!hasText) return json({ ok: false, error: "Write some of the article first. Claude works from your text." }, 400);
  if ((d.kind === "summary" || d.kind === "style") && !d.body.trim()) {
    return json({ ok: false, error: "Write some of the article text first. Claude works from your text." }, 400);
  }
  if (d.kind === "ask" && !d.instruction?.trim()) return json({ ok: false, error: "Say what you want Claude to do." }, 400);
  if (d.kind === "check" && !d.sourceUrl.trim()) return json({ ok: false, error: "Add a source link first. Claude checks the draft against it." }, 400);

  if (busy.has(who.admin.id)) return json({ ok: false, error: "Claude is already writing for you. Wait for it to finish, or stop it." }, 429);
  busy.add(who.admin.id);
  try {
    let source: { url: string; text: string } | undefined;
    if (d.kind === "check") {
      try {
        const page = await safeFetch(d.sourceUrl.trim());
        const type = page.contentType.toLowerCase();
        const raw = decodeText(page.body, page.contentType);
        const text = /html|xml/.test(type) ? htmlToBody(raw) : /^text\//.test(type) || !type ? plainToBody(raw) : "";
        if (!text.trim()) return json({ ok: false, error: "Could not find any text on the source page." }, 400);
        source = { url: page.url, text };
      } catch (e) {
        const why = e instanceof FetchRefused ? e.message : "Check the link and try again.";
        return json({ ok: false, error: `Could not read the source. ${why}` }, 400);
      }
    }
    const result = await writeHelp(d.kind, { title: d.title, summary: d.summary, body: d.body, instruction: d.instruction, source }, request.signal);
    return json({ ok: true, result });
  } catch (e) {
    const p = claudeProblem(e);
    if (p.code === "failed") console.warn("[admin] writing help failed:", (e as Error)?.message?.slice(0, 300));
    return json({ ok: false, error: p.error, link: p.link }, p.code === "off" || p.code === "signin" ? 503 : 502);
  } finally {
    busy.delete(who.admin.id);
  }
}
