"use server";
// The Admin sign-in steps. Every message is the same whether the email exists or not.
import { and, eq, gt, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/admin/activity";
import { checkTotp, hashPassword, sha256, verifyNothing, verifyPassword } from "@/lib/admin/crypto";
import { clearStep, countFailure, endAdminSession, isLocked, readStep, setStep, startAdminSession } from "@/lib/admin/session";
import { ensureTestEditor, isLoopbackHost, testEditorEnabled } from "@/lib/admin/test-editor";

const { adminCredential, adminInvite, user } = schema;

export type SignInState = { error?: string; locked?: boolean } | null;

function safeNext(v: FormDataEntryValue | null) {
  return typeof v === "string" && v.startsWith("/admin") && !v.startsWith("//") ? v : "/admin";
}

const NO_MATCH = "That email and password do not match a staff account.";

export async function adminPassword(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = safeNext(form.get("next"));
  if (!email.includes("@") || !password) return { error: "Enter your staff email and password." };
  const [row] = await db
    .select({ id: user.id, role: user.role, hash: adminCredential.passwordHash })
    .from(user)
    .innerJoin(adminCredential, eq(adminCredential.userId, user.id))
    .where(eq(user.email, email))
    .limit(1);
  if (!row || row.role !== "editor") {
    await verifyNothing(password);
    return { error: NO_MATCH };
  }
  if (await isLocked(row.id)) return { locked: true };
  if (!(await verifyPassword(password, row.hash))) {
    const { locked } = await countFailure(row.id);
    return locked ? { locked: true } : { error: NO_MATCH };
  }
  await setStep(row.id);
  redirect(`/admin/sign-in?step=code&next=${encodeURIComponent(next)}`);
}

export async function adminCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const next = safeNext(form.get("next"));
  const userId = await readStep();
  if (!userId) return { error: "That took too long. Start again with your email and password." };
  if (await isLocked(userId)) {
    await clearStep();
    return { locked: true };
  }
  const [cred] = await db.select().from(adminCredential).where(eq(adminCredential.userId, userId));
  const step = cred ? checkTotp(cred.totpSecret, String(form.get("code") ?? ""), cred.totpLastStep) : null;
  if (!cred || step === null) {
    const { locked } = await countFailure(userId);
    if (locked) {
      await clearStep();
      return { locked: true };
    }
    return { error: "That code did not work. Check the time on your phone and try the newest code." };
  }
  await db.update(adminCredential).set({ totpLastStep: step, failedTries: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(adminCredential.userId, userId));
  await startAdminSession(userId);
  await logActivity({ userId, what: "signed in to Admin." });
  redirect(next);
}

// "Use a test account" (board 0a): the Test editor, without the password and the code. Development only, and only
// when the page was opened on this machine; Next.js already refuses a server action posted from another site.
export async function adminTestSignIn(form: FormData) {
  const next = safeNext(form.get("next"));
  const host = (await headers()).get("host") ?? "";
  if (!testEditorEnabled() || !isLoopbackHost(host)) redirect("/admin/sign-in");
  const userId = await ensureTestEditor();
  await startAdminSession(userId);
  await logActivity({ userId, what: "signed in to Admin with the test account." });
  redirect(next);
}

export async function adminRestart() {
  await clearStep();
  redirect("/admin/sign-in");
}

export async function adminSignOut() {
  await endAdminSession();
  redirect("/admin/sign-in?out=1");
}

const SetupInput = z.object({
  token: z.string().min(20),
  password: z.string().min(12, "Use at least 12 characters.").max(200),
  confirm: z.string(),
  code: z.string(),
});

export type SetupState = { error?: string } | null;

// First sign-in from an invite link: choose a password and add the authenticator.
export async function adminSetup(_prev: SetupState, form: FormData): Promise<SetupState> {
  const parsed = SetupInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { token, password, confirm, code } = parsed.data;
  if (password !== confirm) return { error: "The two passwords are not the same." };
  const [invite] = await db
    .select()
    .from(adminInvite)
    .where(and(eq(adminInvite.id, sha256(token)), isNull(adminInvite.usedAt), gt(adminInvite.expiresAt, new Date())));
  if (!invite) return { error: "This link has expired or was used. Ask another admin for a new one." };
  const step = checkTotp(invite.totpSecret, code, 0);
  if (step === null) return { error: "That code did not work. Check the time on your phone and try the newest code." };
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(adminInvite).set({ usedAt: new Date() }).where(eq(adminInvite.id, invite.id));
    await tx
      .insert(adminCredential)
      .values({ userId: invite.userId, passwordHash, totpSecret: invite.totpSecret, totpLastStep: step })
      .onConflictDoUpdate({
        target: adminCredential.userId,
        set: { passwordHash, totpSecret: invite.totpSecret, totpLastStep: step, failedTries: 0, lockedUntil: null, updatedAt: new Date() },
      });
    await tx.update(user).set({ role: "editor", updatedAt: new Date() }).where(eq(user.id, invite.userId));
  });
  await startAdminSession(invite.userId);
  await logActivity({ userId: invite.userId, what: "set up their Admin sign-in." });
  redirect("/admin");
}
