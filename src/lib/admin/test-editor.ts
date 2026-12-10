// The Test editor (canvas board 0a, approved 10 Dec 2026): "Use a test account" below the Admin sign-in opens Admin
// in one click, without the password and the code. Development only, on the same terms as the member test accounts
// (lib/demo-logins.ts): never in production, never while email is sent for real, and only from this machine.
import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { demoLoginsEnabled } from "@/lib/demo-logins";
import { hashPassword, newToken, newTotpSecret } from "./crypto";

const { adminCredential, user } = schema;

// .test is a reserved domain: no real inbox can have this address. scripts/remove-samples.ts ignores .test
// editors, so this account never counts as the real staff sign-in that script waits for.
export const TEST_EDITOR = {
  email: "test.editor@drushhour.test",
  name: "Test editor",
  initials: "TE",
  what: "Staff: articles, writing, uploads, Claude and the bin.",
} as const;

export function testEditorEnabled(): boolean {
  return demoLoginsEnabled();
}

// This machine only: localhost, 127.0.0.1 or [::1], on any port. A tunnel to the dev server is another host.
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK.test(host);
}

// Made the first time. Its password and authenticator key are random and never shown, so the password form cannot
// open it: only the test button can.
export async function ensureTestEditor(): Promise<string> {
  const [found] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, TEST_EDITOR.email));
  const id = found?.id ?? randomUUID();
  if (!found) {
    await db.insert(user).values({ id, name: TEST_EDITOR.name, email: TEST_EDITOR.email, role: "editor", emailVerified: true });
  } else if (found.role !== "editor") {
    await db.update(user).set({ role: "editor", updatedAt: new Date() }).where(eq(user.id, id));
  }
  await db
    .insert(adminCredential)
    .values({ userId: id, passwordHash: await hashPassword(newToken()), totpSecret: newTotpSecret() })
    .onConflictDoNothing({ target: adminCredential.userId });
  return id;
}
