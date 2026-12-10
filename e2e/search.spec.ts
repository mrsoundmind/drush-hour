import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Search, formerly Ask the archive. The tests run without an AI model, so covered answers are quoted from articles.

async function search(page: import("@playwright/test").Page, q: string) {
  await page.getByLabel("Search Drush Hour", { exact: true }).fill(q);
  await page.getByRole("button", { name: "Search", exact: true }).click();
}

test("old Archive links redirect to Search, keeping the query", async ({ page }) => {
  await signIn(page, "priya@example.com", "/search");
  await page.goto("/archive?q=999");
  await expect(page).toHaveURL(/\/search\?q=999$/);
  await expect(page.getByText("That search is not in your history.")).toBeVisible();
});

test("a covered search gets an answer with numbered sources (AA-01)", async ({ page }) => {
  await signIn(page, "priya@example.com", "/search");
  // The sample searches run with one click.
  await page.getByRole("button", { name: "Why do new Drupal CMS sites fail to install after core 11.4.13?" }).click();
  // Without a model only articles about as relevant as the best one are quoted. The forecast about new sites
  // starting from Drupal CMS shares only everyday words with the question ("new", "site", "install"), so it is left out.
  await expect(page.getByText(/Quoted from Drush Hour articles · 1 source$/i)).toBeVisible();
  await expect(page.locator("#source-2")).toHaveCount(0);
  await expect(page.getByText(/nothing here is written by AI/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Source 1" })).toBeVisible();
  const source = page.locator("#source-1");
  await expect(source.getByRole("link", { name: "Drupal CMS 2.2.10 fixes installer failure after core 11.4.13" })).toBeVisible();
  await expect(source.getByText(/Drush Hour article · \d+ \w+ \d{4}/)).toBeVisible();
});

test("an uncovered search says No answer yet, and lists the near stories (AA-02)", async ({ page }) => {
  await signIn(page, "priya@example.com", "/search");
  await search(page, "Which agencies have built LocalGov Drupal sites for Scottish councils?");
  await expect(page.getByText("No answer yet", { exact: true })).toBeVisible();
  await expect(page.getByText("Drush Hour has not published anything that answers this yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "LocalGov Drupal seeks funding for a shared FOI disclosure module" })).toBeVisible();
});

test("old sources are flagged (AA-03) and searches stay private (AA-04)", async ({ page, browser }) => {
  await signIn(page, "priya@example.com", "/search");
  await search(page, "When did Drupal 7 support end?");
  await expect(page.getByText("Over two years old: details may have changed").first()).toBeVisible();
  await expect(page.getByRole("complementary").getByRole("link", { name: "When did Drupal 7 support end?" })).toBeVisible();
  const url = page.url();

  // Another member cannot open Priya's search.
  const other = await browser.newPage();
  await signIn(other, "leah@example.com", "/search");
  await other.goto(url);
  await expect(other.getByText("That search is not in your history.")).toBeVisible();
  await expect(other.getByText("When did Drupal 7 support end?")).toHaveCount(0);
  await other.close();
});

test("a search under three characters is refused with a reason", async ({ page }) => {
  await signIn(page, "priya@example.com", "/search");
  await search(page, "D7");
  await expect(page.getByText("Type at least three characters.")).toBeVisible();
});
