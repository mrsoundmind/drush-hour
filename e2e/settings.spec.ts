import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the gear on the name card opens Settings and Sign out, with words", async ({ page }) => {
  await signIn(page, "priya@example.com", "/");
  const gear = page.getByRole("button", { name: "Settings and sign out" });
  await gear.click();
  await expect(gear).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  // Escape closes it and puts focus back on the gear.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0);
  await expect(gear).toBeFocused();

  await gear.click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Settings and sign out" })).toHaveCount(0);
});

test("Settings shows the account and signs out on other browsers too", async ({ page, browser }) => {
  // The same member signed in on a second browser.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await signIn(other, "priya@example.com", "/");

  await signIn(page, "priya@example.com", "/");
  await page.getByRole("button", { name: "Settings and sign out" }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  const accountCard = page.getByRole("region", { name: "Account" });
  await expect(accountCard.getByText("priya@example.com", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Follows" }).getByText(/You follow 6 /)).toBeVisible();

  await page.getByRole("button", { name: "Sign out on other browsers" }).click();
  await expect(page.getByText(/^Signed out on \d+ other browsers?\.$/)).toBeVisible();
  await other.reload();
  await expect(other.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await otherContext.close();

  // This browser stays signed in, and can sign out from Settings.
  await page.getByRole("region", { name: "Sign out" }).getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
});

test("Settings asks you to sign in first", async ({ page }) => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
});

test("Settings: your private RSS feed link, and a new link stops the old one (DS-03)", async ({ page, request }) => {
  await signIn(page, "priya@example.com", "/settings");
  const card = page.getByRole("region", { name: "Your RSS feed" });
  const make = card.getByRole("button", { name: "Make my feed link" });
  if (await make.isVisible()) await make.click();
  const field = card.getByRole("textbox", { name: "Your feed link" });
  await expect(field).toHaveValue(/\/feeds\/follows\/[A-Za-z0-9_-]{43}$/);
  const first = new URL(await field.inputValue()).pathname;
  const feed = await request.get(first);
  expect(feed.status()).toBe(200);
  expect(feed.headers()["content-type"]).toContain("application/rss+xml");
  expect(feed.headers()["x-robots-tag"]).toContain("noindex");

  await card.getByRole("button", { name: "Make a new link" }).click();
  await expect(card.getByText("Made a new link. The old one has stopped working.")).toBeVisible();
  await expect(field).not.toHaveValue(new RegExp(`${first}$`));
  expect((await request.get(first)).status()).toBe(404);
});

test("public feeds, llms.txt, sitemap and robots (DS-02, DS-03)", async ({ request }) => {
  const rss = await request.get("/rss.xml");
  expect(rss.headers()["content-type"]).toContain("application/rss+xml");
  expect(await rss.text()).toContain("<guid isPermaLink=\"true\">http://localhost:3072/articles/");
  const json = await (await request.get("/feed.json")).json();
  expect(json.version).toBe("https://jsonfeed.org/version/1.1");
  expect(json.items[0]._drush_hour.sources.length).toBeGreaterThan(0);
  expect((await request.get("/topics/security/rss.xml")).status()).toBe(200);
  expect((await request.get("/topics/no-such-topic/rss.xml")).status()).toBe(404);
  expect(await (await request.get("/llms.txt")).text()).toContain("# Drush Hour");
  const robots = await (await request.get("/robots.txt")).text();
  for (const path of ["/admin", "/dev", "/feeds/"]) expect(robots).toContain(`Disallow: ${path}`);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/articles/");
  // Unclaimed profiles stay out (PR-02).
  expect(sitemap).not.toContain("/people/hannah-price");
});

test("Settings: download your data, then delete the account (AC-04)", async ({ page }) => {
  // A throwaway member, never a seeded one.
  const email = `delete-test-${Date.now()}@example.com`;
  // A brand-new account starts on the welcome steps, not where it asked to go; this test goes straight on to Settings.
  await signIn(page, email, "/welcome");
  await page.goto("/settings");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download your data" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^drush-hour-data-\d{4}-\d{2}-\d{2}\.json$/);

  await page.getByRole("button", { name: "Delete your account…" }).click();
  const confirm = page.getByLabel(/Type your email, .*, to confirm/);
  const remove = page.getByRole("button", { name: "Delete my account" });
  await confirm.fill("someone-else@example.com");
  await expect(remove).toBeDisabled();
  // The server checks the email too: force the button on and send the wrong one. Nothing is deleted.
  await remove.evaluate((b) => ((b as HTMLButtonElement).disabled = false));
  await remove.click();
  await expect(page.getByText(`That is not this account's email. Type ${email} exactly.`)).toBeVisible();
  await expect(page).toHaveURL(/\/settings/);
  await confirm.fill(email);
  await remove.click();
  await expect(page).toHaveURL(/\/settings\/deleted$/);
  await expect(page.getByText("Your Drush Hour account and everything personal in it are gone")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  // Signed out: Settings asks for sign-in again, with no form to submit.
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings$/);
});
