"use server";
// Report anything (MO-01): the Report button on every post, and the /report page form. Members only: signed out,
// the pages show "Sign in to report" instead. Ids from the client are looked up first.
import { refresh } from "next/cache";
import { z } from "zod";
import { REPORT_REASONS, NOTE_MAX } from "@/components/report/reasons";
import { fileReport } from "@/lib/reports";
import { getViewer } from "@/lib/viewer";

export type ReportState = { ok?: string; error?: string; at?: number };

const reasonValues = REPORT_REASONS.map((r) => r.value) as [(typeof REPORT_REASONS)[number]["value"], ...(typeof REPORT_REASONS)[number]["value"][]];

const urlField = z
  .string()
  .trim()
  .min(1, "Add the link to the page.")
  .max(2000, "That link is too long.")
  .refine((u) => u.startsWith("/") || /^https?:\/\/[^\s]+\.[^\s]+/i.test(u), "Paste the full link, starting with https://, or a page on this site, starting with /.");

const schema = z
  .object({
    kind: z.enum(["reply", "ask", "answer", "profile", "company", "url"], { error: "Something went wrong. Reload the page and try again." }),
    id: z.coerce.number().int().positive().optional(),
    url: z.string().optional(),
    reason: z.enum(reasonValues, { error: "Choose a reason." }),
    note: z.string().trim().max(NOTE_MAX, `Keep the note under ${NOTE_MAX} characters.`).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "url") {
      const r = urlField.safeParse(d.url ?? "");
      if (!r.success) ctx.addIssue({ code: "custom", message: r.error.issues[0].message, path: ["url"] });
    } else if (!d.id) ctx.addIssue({ code: "custom", message: "Something went wrong. Reload the page and try again.", path: ["id"] });
  });

const field = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v !== "" ? v : undefined;
};

export async function sendReport(_prev: ReportState, formData: FormData): Promise<ReportState> {
  const parsed = schema.safeParse({
    kind: field(formData, "kind"),
    id: field(formData, "id"),
    url: field(formData, "url"),
    reason: field(formData, "reason"),
    note: field(formData, "note"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message, at: Date.now() };
  const d = parsed.data;

  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in to report. It is free, and there is no password.", at: Date.now() };

  const res = await fileReport({
    target: { kind: d.kind, id: d.id, url: d.kind === "url" ? d.url!.trim() : undefined },
    reason: d.reason,
    note: d.note ?? null,
    reporter: { id: viewer.id },
  });
  if ("error" in res) return { error: res.error, at: Date.now() };
  refresh();
  return { ok: res.ok, at: Date.now() };
}
