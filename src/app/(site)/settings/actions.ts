"use server";
// Settings: edit profile, your name and sign-in email, your private RSS link, and deleting your account (AC-04).
// Every action works only on the signed-in member's own account.
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { EMAIL_CHANGE_PROBLEM, applyEmailChange, changeName, checkEmailChange, deleteAccount, emailChangeToken, emailInUse } from "@/lib/account";
import { auth } from "@/lib/auth";
import { absUrl, feedTokenFor, makeFeedToken } from "@/lib/feeds";
import { sendMail } from "@/lib/mail-transport";
import { ensureProfile } from "@/lib/profiles";
import { requireViewer } from "@/lib/viewer";

export type ProfileFormState = { error?: string; field?: "headline" | "bio"; saved?: string; n?: number };

const profileSchema = z.object({
  headline: z.string().trim().max(80, "Keep your headline under 80 characters."),
  bio: z.string().trim().max(600, "Keep your bio under 600 characters."),
});

export async function saveProfile(prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const viewer = await requireViewer("/settings#profile");
  const n = (prev.n ?? 0) + 1;
  const parsed = profileSchema.safeParse({ headline: formData.get("headline") ?? "", bio: formData.get("bio") ?? "" });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue.message, field: issue.path[0] === "bio" ? "bio" : "headline", n };
  }
  await db
    .update(schema.user)
    .set({ headline: parsed.data.headline || null, bio: parsed.data.bio || null, updatedAt: new Date() })
    .where(eq(schema.user.id, viewer.id));
  await ensureProfile(viewer.id);
  refresh();
  return { saved: "Saved. Your profile shows the new headline and bio.", n };
}

// ---------------------------------------------------------------------------
// Name and sign-in email
// ---------------------------------------------------------------------------

export type FormState = { error?: string; done?: string; n?: number };

const nameSchema = z
  .string()
  .trim()
  .min(1, "Write the name people should see.")
  .max(80, "Keep your name under 80 characters.")
  .refine((s) => !/[<>]/.test(s), "Leave out < and >.");

export async function saveName(prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings#account");
  const n = (prev.n ?? 0) + 1;
  const parsed = nameSchema.safeParse(formData.get("name") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, n };
  const name = parsed.data.replace(/\s+/g, " ");
  if (name === viewer.name) return { done: "That is already your name.", n };
  await changeName(viewer.id, name);
  refresh();
  return { done: `Saved. You show as ${name} everywhere on Drush Hour.`, n };
}

const emailSchema = z.string().trim().toLowerCase().max(200, "That email is too long.").pipe(z.email("Write a whole email address, like name@example.com."));

export async function requestEmailChange(prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings#account");
  const n = (prev.n ?? 0) + 1;
  const parsed = emailSchema.safeParse(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, n };
  const to = parsed.data;
  if (to === viewer.email.toLowerCase()) return { error: "That is already your sign-in email.", n };
  if (await emailInUse(to)) return { error: "Another account uses that email. Sign in with it, or choose another.", n };
  const link = absUrl(`/settings/email?t=${encodeURIComponent(emailChangeToken(viewer.id, viewer.email, to))}`);
  const domain = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
  try {
    await sendMail({
      to,
      from: `Drush Hour <sign-in@${domain}>`,
      subject: "Confirm your new Drush Hour sign-in email",
      text: `Someone signed in to Drush Hour as ${viewer.name} asked to sign in with this address from now on.\n\nIf it was you, open this link while signed in, within an hour, and press Use this email:\n\n${link}\n\nIf it was not you, ignore this email. Nothing changes.`,
      devUrl: link,
    });
  } catch (error) {
    console.error("[settings] could not send the email-change link", error);
    return { error: "We could not send the email just now. Try again in a few minutes.", n };
  }
  return { done: `We sent a link to ${to}. Open it within an hour, signed in here, to switch. Until then you sign in with ${viewer.email}.`, n };
}

export async function confirmEmailChange(prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("t") ?? "");
  const viewer = await requireViewer(`/settings/email?t=${encodeURIComponent(token)}`);
  const n = (prev.n ?? 0) + 1;
  const check = await checkEmailChange(token, viewer.id);
  if (!check.ok) return { error: EMAIL_CHANGE_PROBLEM[check.why], n };
  let changed = false;
  try {
    changed = await applyEmailChange(viewer.id, viewer.email, check.to);
  } catch {
    // Unique address: someone took it between the check and the change.
    return { error: EMAIL_CHANGE_PROBLEM.taken, n };
  }
  if (!changed) return { error: EMAIL_CHANGE_PROBLEM.used, n };
  // Tell the old address, so a change nobody asked for is noticed.
  const domain = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
  await sendMail({
    to: viewer.email,
    from: `Drush Hour <sign-in@${domain}>`,
    subject: "Your Drush Hour sign-in email changed",
    text: `The sign-in email for ${viewer.name} on Drush Hour is now ${check.to}. Sign-in links go there from now on.\n\nIf you did not do this, tell Drush Hour at once at [support address].`,
    devUrl: absUrl("/settings"),
  }).catch((error) => console.error("[settings] could not tell the old address", error));
  refresh();
  redirect("/settings?email=changed#account");
}

// ---------------------------------------------------------------------------
// Your RSS feed (DS-03): a private link to the articles about what you follow
// ---------------------------------------------------------------------------

export async function makeFeedLink(prev: FormState): Promise<FormState> {
  const viewer = await requireViewer("/settings#feeds");
  const n = (prev.n ?? 0) + 1;
  const had = await feedTokenFor(viewer.id);
  await makeFeedToken(viewer.id);
  refresh();
  return { done: had ? "Made a new link. The old one has stopped working." : "Your feed link is ready. Copy it into your feed reader.", n };
}

// ---------------------------------------------------------------------------
// Delete your account (AC-04)
// ---------------------------------------------------------------------------

export async function deleteMyAccount(prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireViewer("/settings#delete");
  const n = (prev.n ?? 0) + 1;
  const typed = String(formData.get("confirmEmail") ?? "")
    .trim()
    .toLowerCase();
  if (!typed) return { error: "Type your email to confirm.", n };
  if (typed !== viewer.email.toLowerCase()) return { error: `That is not this account's email. Type ${viewer.email} exactly.`, n };
  let done;
  try {
    done = await deleteAccount(viewer.id);
  } catch (error) {
    console.error("[settings] account deletion failed", error);
    return { error: "Your account could not be deleted just now, and nothing was changed. Try again in a few minutes.", n };
  }
  if (!done) return { error: "This account cannot be deleted here.", n };
  // Every session went with the account; this also clears this browser's cookie.
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
  redirect("/settings/deleted");
}
