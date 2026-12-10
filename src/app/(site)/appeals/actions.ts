"use server";
// Appeals (MO-03): a member asks another editor to look again at a removal or a declined role check.
// Members only; the server checks the item is the member's own and was decided against them.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAppeal } from "@/lib/moderation";
import { getViewer } from "@/lib/viewer";

export type AppealState = { error?: string; at?: number };

const schema = z.object({
  t: z.enum(["reply", "ask", "answer", "role"], { error: "Something went wrong. Open the link in your notice again." }),
  id: z.coerce.number().int().positive({ error: "Something went wrong. Open the link in your notice again." }),
  text: z
    .string()
    .trim()
    .min(20, "Say a little more: at least 20 characters.")
    .max(2000, "Keep it under 2,000 characters."),
});

export async function sendAppeal(_prev: AppealState, formData: FormData): Promise<AppealState> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in to appeal.", at: Date.now() };
  const parsed = schema.safeParse({ t: formData.get("t"), id: formData.get("id"), text: formData.get("text") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message, at: Date.now() };
  const res = await createAppeal(viewer.id, { t: parsed.data.t, id: parsed.data.id }, parsed.data.text);
  if (!res.ok) return { error: res.error, at: Date.now() };
  refresh();
  redirect(`/appeals?sent=${res.id}#appeal-${res.id}`);
}
