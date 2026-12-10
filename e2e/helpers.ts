import { createHash, randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

// Signs in through the real email-link flow: request a link, then open it from the dev mailbox.
export async function signIn(page: Page, email: string, next = "/") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your email for a link")).toBeVisible();
  await page.goto("/dev/mail");
  await page.getByRole("link", { name: `Sign in as ${email}` }).first().click();
  await page.waitForURL((url) => url.pathname === next);
}

// Opens Admin as an editor without the password and code steps, by writing an Admin session straight into the test
// database (the same rows a real sign-in writes). Only for tests that are not about signing in.
export async function signInAdmin(page: Page, email: string, next = "/admin") {
  const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/drush_hour_test", { max: 1 });
  try {
    const [u] = await sql<{ id: string }[]>`select id from "user" where email = ${email} and role = 'editor'`;
    if (!u) throw new Error(`${email} is not an editor in the test database.`);
    await sql`insert into admin_credential (user_id, password_hash, totp_secret) values (${u.id}, 'test-only', 'test-only') on conflict (user_id) do nothing`;
    const token = randomBytes(32).toString("base64url");
    const id = createHash("sha256").update(token).digest("base64url");
    await sql`insert into admin_session (id, user_id, expires_at) values (${id}, ${u.id}, now() + interval '30 minutes')`;
    await page.context().addCookies([{ name: "dh_admin", value: token, domain: "localhost", path: "/", httpOnly: true, sameSite: "Strict" }]);
  } finally {
    await sql.end();
  }
  await page.goto(next);
  await page.waitForURL((url) => url.pathname === next.split("?")[0]);
}
