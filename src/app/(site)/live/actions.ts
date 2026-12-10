"use server";
// /live: "Running an event? Send the programme to the editors". Signed-in members send it; it goes to every
// editor by email (Resend when configured, /dev/mail in development), with the member as Reply-To.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { sendMail } from "@/lib/mail-transport";
import { requireViewer } from "@/lib/viewer";

export type ProgrammeState = { error?: string; done?: string; at?: number };

const form = z.object({
  eventName: z.string().trim().min(2, "Give the event's name.").max(120, "Keep the event's name under 120 characters."),
  programmeUrl: z
    .url({ protocol: /^https?$/, error: "Give the address of the published programme, starting https://" })
    .max(500, "That address is too long."),
  dates: z.string().trim().max(80, "Keep the dates short, for example 3 to 5 June 2027.").optional(),
  note: z.string().trim().max(1000, "Keep the note under 1,000 characters.").optional(),
});

export async function sendProgramme(_prev: ProgrammeState, formData: FormData): Promise<ProgrammeState> {
  const at = Date.now();
  // A field people never see: forms that fill it are not people.
  if (String(formData.get("website") ?? "")) return { done: "Sent. The editors will reply by email.", at };
  const parsed = form.safeParse({
    eventName: formData.get("eventName") ?? "",
    programmeUrl: String(formData.get("programmeUrl") ?? "").trim(),
    dates: formData.get("dates") || undefined,
    note: formData.get("note") || undefined,
  });
  const viewer = await requireViewer("/live#run-an-event");
  if (!parsed.success) return { error: parsed.error.issues[0].message, at };
  const email = viewer.email;

  const editors = await db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.role, "editor"));
  if (editors.length === 0) return { error: "The programme could not be sent just now. Please try again later.", at };

  const d = parsed.data;
  const site = (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
  const domain = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
  const text = [
    `${viewer.name} (${email}) sent a programme for a live room.`,
    "",
    `Event: ${d.eventName}`,
    `Programme: ${d.programmeUrl}`,
    d.dates ? `Dates: ${d.dates}` : null,
    d.note ? `\nNote:\n${d.note}` : null,
    "",
    `Reply to this email to answer them. Rooms are opened from the published programme on the Desk: ${site}/admin`,
  ]
    .filter((x) => x !== null)
    .join("\n");
  try {
    for (const editor of editors) {
      await sendMail({
        to: editor.email,
        from: `Drush Hour <rooms@${domain}>`,
        subject: `Programme for a live room: ${d.eventName}`,
        text,
        headers: { "Reply-To": email },
        devUrl: `${site}/live`,
      });
    }
  } catch (error) {
    console.error("[live] could not send a programme", error);
    return { error: "The programme could not be sent just now. Please try again in a few minutes.", at };
  }
  return { done: `Sent. The editors will check the programme and reply to ${email}.`, at };
}
