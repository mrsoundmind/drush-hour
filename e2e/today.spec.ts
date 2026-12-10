import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("signed out: Today shows the edition and ends with You're caught up (MD-02)", async ({ page }) => {
  await page.goto("/");
  // The edition is the selected view. (Checked on the tab, not a page title: the header above the tabs is still being
  // designed.)
  await expect(page.getByRole("tab", { name: "Today's edition", selected: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Drupal CMS 2.2.10 fixes installer failure after core 11.4.13" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "You're caught up" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit follows" })).toHaveCount(0);
  await expect(page.getByText("Sample data").first()).toBeVisible();
});

test("signed out: Search and Follows ask you to sign in (AC-01)", async ({ page }) => {
  await page.goto("/search");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsearch/);
  await page.goto("/follows");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Ffollows/);
});

test("member with follows: picks they follow move up and follows add stories (MD-01, MD-02)", async ({ page }) => {
  await signIn(page, "priya@example.com");
  await expect(page.getByRole("heading", { name: "From your follows" })).toBeVisible();
  await expect(page.getByRole("link", { name: /WCAG 2\.2 session/ })).toBeVisible();
  await expect(page.getByText("Moved up because you follow this.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You're caught up" })).toBeVisible();
});

test("new member: following a topic adds its stories to Today (MD-01)", async ({ page }) => {
  // A member who has finished joining and follows nothing. Not Leah: she has not finished joining, so Today sends her to
  // the welcome steps. Joana is in no other test.
  await signIn(page, "joana.pires@example.com");
  await expect(page.getByRole("heading", { name: "Make the edition yours" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "From your follows" })).toHaveCount(0);

  await page.getByRole("link", { name: "Choose what to follow" }).click();
  await page.getByRole("button", { name: "Follow Accessibility", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following Accessibility", exact: true })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "From your follows" })).toBeVisible();
  await expect(page.getByRole("link", { name: /WCAG 2\.2 session/ })).toBeVisible();
});

test("article page shows sources and the corrections log", async ({ page }) => {
  await page.goto("/articles/drupal-cms-2-2-10-fixes-installer-failure");
  await expect(page.getByRole("heading", { level: 1, name: /Drupal CMS 2\.2\.10/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Drupal CMS releases, drupal\.org/ })).toHaveAttribute("href", "https://www.drupal.org/project/drupal_cms/releases");
  await expect(page.getByRole("heading", { name: "Corrections" })).toBeVisible();
  // In the log itself: the article also carries a "Corrected" note with the same words, on purpose.
  await expect(page.getByRole("region", { name: "Corrections", exact: true }).getByText("An earlier version gave the wrong release number for the fix.")).toBeVisible();
});

test("unpublished stories are not public", async ({ page }) => {
  // Pages stream, so Next.js sends 200 with a noindex tag for a not-found page (see next/dist/docs, notFound).
  await page.goto("/articles/drupalcon-day-2-decided");
  await expect(page.getByRole("heading", { name: "This page is not here" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached();
});

test("signed out: the forecasts track record lists every forecast with its outcome", async ({ page }) => {
  await page.goto("/forecasts");
  await expect(page.getByRole("heading", { level: 1, name: "Forecasts" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^3 checked: 1 right, 1 partly, 1 wrong\./ })).toBeVisible();
  await expect(page.getByText("Waiting", { exact: true })).toBeVisible();
  await expect(page.getByText("Right", { exact: true }).first()).toBeVisible();
});

test("Today links a Forecast card to /forecasts, and Rising to its full list (LV-04, Rising)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "See the forecast track record" }).first().click();
  await expect(page).toHaveURL(/\/forecasts$/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "From yesterday's room" })).toBeVisible();
  await page.getByRole("link", { name: /^Show the full list/ }).click();
  await expect(page).toHaveURL(/\/rising\?topic=/);
  await expect(page.getByRole("heading", { level: 1, name: /^Rising in / })).toBeVisible();
  await expect(page.getByText(/^This week only:/)).toBeVisible();
});

test("signed out: write controls are replaced by sign-in lines", async ({ page }) => {
  await page.goto("/live");
  await expect(page.getByRole("link", { name: "Sign in to send a programme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send the programme" })).toHaveCount(0);
  await page.goto("/companies/harbour-labs");
  await expect(page.getByRole("link", { name: "Sign in to follow" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Follow/ })).toHaveCount(0);
});

test("saying thank you notifies the member (PR-04)", async ({ page }) => {
  await signIn(page, "leah@example.com", "/people/priya-nair");
  await page.getByRole("tab", { name: "Thank-you notes" }).click();
  await page.getByRole("button", { name: "Say thank you" }).click();
  await page.getByLabel("Your note to Priya").fill("Your answer on focus order saved me a day of testing.");
  await page.getByRole("button", { name: "Send thank you" }).click();
  await expect(page.getByText("Thank you sent. It shows on their profile.")).toBeVisible();
});
