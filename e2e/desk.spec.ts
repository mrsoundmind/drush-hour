import { expect, test } from "@playwright/test";
import { signIn, signInAdmin } from "./helpers";

test("the Desk is behind the Admin sign-in, not the member sign-in", async ({ page }) => {
  await signIn(page, "priya@example.com");
  await expect(page.getByRole("link", { name: "Desk" })).toHaveCount(0);
  // Old links still lead there, and a member session does not open it.
  await page.goto("/desk");
  await expect(page).toHaveURL(/\/admin\/sign-in\?next=%2Fadmin%2Fdesk/);
  await page.context().clearCookies();

  // An editor's member session does not open it either, and the member menu has no Desk link.
  await signIn(page, "editor@example.com");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Desk" })).toHaveCount(0);
  await page.goto("/admin/desk");
  await expect(page).toHaveURL(/\/admin\/sign-in/);
});

test("an editor builds and publishes tomorrow's edition (MD-02, screen 13)", async ({ page }) => {
  await signInAdmin(page, "editor@example.com", "/admin/desk");
  await expect(page.getByText("Pick tomorrow's lead")).toBeVisible();
  const form = page.getByRole("region", { name: "Tomorrow's edition" });

  // Publishing without a lead is refused.
  await form.getByRole("button", { name: "Publish for 07:00 UTC" }).click();
  await expect(form.getByText("Pick the lead before publishing.")).toBeVisible();

  await form.getByLabel("Edition title").fill("Drupal 10 support ends");
  await form.getByRole("group", { name: "Lead article" }).getByRole("radio", { name: /Drupal 10 reaches end of life next Wednesday/ }).check();
  await form.getByRole("group", { name: "Picks, in order" }).getByRole("checkbox", { name: /LocalGov Drupal FOI module/ }).check();
  await form.getByRole("button", { name: "Publish for 07:00 UTC" }).click();
  await expect(form.getByText("Published. It goes out at 07:00 UTC.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tomorrow is published" })).toBeVisible();

  // Its articles are not public before the edition's day. Editors preview them with their member sign-in.
  await signIn(page, "editor@example.com", "/articles/drupal-10-end-of-life");
  const res = await page.reload();
  await expect(page.getByText(/Not public yet/)).toBeVisible(); // editors can preview
  expect(res?.status()).toBe(200);
});

test("an editor writes an article; it needs a source before it can be ready", async ({ page }) => {
  await signInAdmin(page, "editor@example.com", "/admin/desk");
  const card = page.getByRole("region", { name: "Write an article" });
  await card.getByText("Write an article").click();
  await card.getByLabel("Headline").fill("Gin 5 beta adds a drag-free reorder control");
  await card.getByLabel("Two-line summary").fill("The Gin admin theme beta adds buttons to reorder items without dragging.");
  // The field's label carries its hint ("Paragraphs separated by a blank line…"), so match the start of the name.
  await card.getByRole("textbox", { name: /^Article\b/ }).fill("The Gin admin theme [version to confirm] adds buttons to move items up and down, so nothing needs dragging.");
  await card.getByRole("checkbox", { name: "Accessibility" }).check();
  await card.getByRole("button", { name: "Mark ready" }).click();
  await expect(card.getByText(/Add at least one source/)).toBeVisible();

  await card.getByLabel("Sources").fill("Gin Admin Theme, drupal.org | https://www.drupal.org/project/gin");
  await card.getByRole("button", { name: "Mark ready" }).click();
  await expect(card.getByText("Saved as ready. It can now be picked for an edition.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Not yet published" }).getByRole("link", { name: "Gin 5 beta adds a drag-free reorder control" })).toBeVisible();
});

test("the Desk lists searches with no answer, without the searcher's name (AA-05)", async ({ page }) => {
  await signIn(page, "priya@example.com", "/search");
  await page.getByLabel("Search Drush Hour", { exact: true }).fill("Who maintains the Drupal Slack bridge?");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("No answer yet", { exact: true })).toBeVisible();
  await page.context().clearCookies();

  await signInAdmin(page, "editor@example.com", "/admin/desk");
  const list = page.getByRole("complementary");
  await expect(list.getByText("Who maintains the Drupal Slack bridge?")).toBeVisible();
  await expect(list.getByText("Priya Nair")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// Moderation (MO-01 reports, MO-02 AI triage, MO-03 appeals). Uses the thread seed: Marco Bellini's reply on the
// Drupal Association article has two open reports, one with a sample AI suggestion to remove it.
// ---------------------------------------------------------------------------

test("a member reports a reply; the editor sees the AI suggestion, removes it; the author appeals and it is overturned", async ({ page }) => {
  await signIn(page, "priya@example.com", "/articles/drupal-association-plans-one-website");
  const marco = page.getByRole("article", { name: "Reply from Marco Bellini" });
  await marco.getByRole("button", { name: "More options for this reply, including Report" }).click();
  await page.getByRole("menuitem", { name: "Report this reply" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this reply" });
  await dialog.getByRole("radio", { name: "A personal attack" }).check();
  await dialog.getByLabel("Anything the editor should know?").fill("It names no one, but it is aimed at the plan's authors.");
  await dialog.getByRole("button", { name: "Send report" }).click();
  await expect(dialog.getByText("Sent to the editors.")).toBeVisible();
  await page.context().clearCookies();

  await signInAdmin(page, "editor@example.com", "/admin/desk?tab=reports");
  const card = page.getByRole("article", { name: "Report on a reply" }).filter({ hasText: "Pure incompetence." });
  await expect(card.getByText("AI suggestion: Remove")).toBeVisible();
  await expect(card.getByText("An editor decides")).toBeVisible();
  await expect(card.getByText("It names no one, but it is aimed at the plan's authors.")).toBeVisible();
  await card.getByRole("button", { name: "Remove under rule 2" }).click();
  // Once decided, the card shows only the decision, without the reply, so find it again by what it says now.
  const decided = page.getByRole("article", { name: "Report on a reply" }).filter({ hasText: "Marco Bellini was told the rule and can appeal." });
  await expect(decided.getByText("Removed under rule 2.")).toBeVisible();
  await page.context().clearCookies();

  // The author's notice links to the appeal form with the item.
  await signIn(page, "marco.bellini@example.com", "/notifications");
  await page.getByRole("link", { name: "Appeal this decision" }).first().click();
  await expect(page).toHaveURL(/\/appeals\/new\?reply=\d+/);
  await page.getByLabel("Why should it be looked at again?").fill("I was criticising the plan, not anyone in person. I will reword it.");
  await page.getByRole("button", { name: "Send the appeal" }).click();
  await expect(page.getByText("Your appeal is sent.")).toBeVisible();
  await expect(page.getByText("Waiting for an editor")).toBeVisible();
  await page.context().clearCookies();

  await signInAdmin(page, "editor@example.com", "/admin/desk?tab=appeals");
  const appeal = page.getByRole("article", { name: "Appeal from Marco Bellini" });
  await expect(appeal.getByText(/Decided first by/)).toBeVisible();
  await appeal.getByRole("button", { name: "Overturn: put it back" }).click();
  // The note is required: the browser stops the empty submit and puts the cursor in the note (as for the bid take-down).
  await expect(appeal.getByLabel("Note to Marco Bellini")).toBeFocused();
  await appeal.getByLabel("Note to Marco Bellini").fill("Read again: it criticises the plan.");
  await appeal.getByRole("button", { name: "Overturn: put it back" }).click();
  await expect(appeal.getByText("Overturned.")).toBeVisible();
});

test("signed out, nothing that saves is shown: one line to sign in instead", async ({ page }) => {
  await page.goto("/articles/drupal-cms-2-2-10-fixes-installer-failure");
  await expect(page.locator("form")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Post reply" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in to reply" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to propose a correction" })).toBeVisible();
  // The reply menu offers a sign-in link, not the report form.
  await page.getByRole("button", { name: "More options for this reply, including Report" }).first().click();
  await expect(page.getByRole("menuitem", { name: "Sign in to report" })).toHaveAttribute("href", /\/sign-in\?next=/);

  for (const path of ["/report", "/appeals", "/appeals/new?reply=1"]) {
    await page.goto(path);
    await expect(page.locator("main form")).toHaveCount(0);
    // The page's own link, not the one in the left column's auction panel.
    await expect(page.locator("main").getByRole("link", { name: /^Sign in to/ }).first()).toBeVisible();
  }
});

test("the community rules and how replies are checked are written pages", async ({ page }) => {
  await page.goto("/community-rules");
  await expect(page.getByText("Draft rules, to be confirmed by the owner.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Be hard on ideas and easy on people/ })).toBeVisible();
  await page.goto("/how-replies-are-checked");
  await expect(page.getByRole("heading", { name: "AI only suggests" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Appeals" })).toBeVisible();
});
