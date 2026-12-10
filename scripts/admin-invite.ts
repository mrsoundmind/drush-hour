// Makes a one-time link for a staff member to set up their Admin sign-in (password plus authenticator).
//   npm run admin:invite -- editor@example.com "[Editor name]"
// The person must not already be a member with a different role unless you mean to make them staff:
// finishing the setup makes the account an editor. The link works once and expires in 24 hours.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { newToken, newTotpSecret, sha256 } from "@/lib/admin/crypto";

async function main() {
  const [email, ...nameParts] = process.argv.slice(2);
  if (!email || !email.includes("@")) {
    console.error('Usage: npm run admin:invite -- someone@example.com "Their name"');
    process.exit(1);
  }
  const address = email.trim().toLowerCase();
  const name = nameParts.join(" ").trim() || address.split("@")[0];

  const [found] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, address));
  const userId = found?.id ?? randomUUID();
  if (!found) await db.insert(schema.user).values({ id: userId, name, email: address, role: "member", emailVerified: false });

  const token = newToken();
  await db.insert(schema.adminInvite).values({
    id: sha256(token),
    userId,
    totpSecret: newTotpSecret(),
    expiresAt: new Date(Date.now() + 24 * 3_600_000),
  });

  const base = process.env.BETTER_AUTH_URL || "http://localhost:3071";
  const url = `${base}/admin/setup?token=${token}`;
  if (process.env.NODE_ENV !== "production") {
    await db.insert(schema.devOutbox).values({ to: address, subject: "Set up your Drush Hour Admin sign-in", url });
  }
  console.log(`\nAdmin setup link for ${address} (works once, for 24 hours):\n${url}\n`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
