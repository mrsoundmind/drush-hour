import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// A later welcome step cannot be opened by typing its address before the earlier ones are done: the progress bar then
// showed steps as done that were not (bug found 5 Dec 2026, fixed 8 Dec). Going back to an earlier step still works.
test("welcome steps cannot be skipped by address", async ({ page }) => {
  // A brand-new member, in no other test.
  await signIn(page, "skip-ahead@example.com", "/welcome");

  await page.goto("/welcome?step=3");
  await expect(page).toHaveURL(/\/welcome\?step=1$/);
  await page.goto("/welcome?step=2");
  await expect(page).toHaveURL(/\/welcome\?step=1$/);

  await page.getByLabel("Your name").fill("Sam Skipper");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/welcome\?step=2$/);

  await page.goto("/welcome?step=3");
  await expect(page).toHaveURL(/\/welcome\?step=2$/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/welcome\?step=3$/);

  await page.goto("/welcome?step=1");
  await expect(page).toHaveURL(/\/welcome\?step=1$/);
  await page.goto("/welcome?step=3");
  await expect(page).toHaveURL(/\/welcome\?step=3$/);
});
