import { crc32, deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { signIn, signInAdmin } from "./helpers";

// The rule: the highest bid at 00:00 UTC wins and its line goes up automatically. No approval step;
// editors can reject a bid or take the running line down, and the next highest runs in its place, live.
// The seed has today's line won by Harbour Labs for $42 (Brightfield Digital $35 next), and an open auction led by
// Brightfield Digital at $14 with four bids. scripts/seed/sponsor.ts, when it runs, adds only past days and a rejected
// bid, so these numbers hold either way.
// The tests run in order and share the database: later ones build on earlier ones.

const panel = (page: Page) => page.getByRole("region", { name: "Bid for the top spot", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: /^Bid for the top spot on / });
const slot = (page: Page) => page.getByRole("complementary", { name: "Sponsored" });

async function openDialog(page: Page) {
  await panel(page).getByRole("button", { name: /Place a bid|Raise your bid|See your bid|See all bids/ }).click();
  await expect(dialog(page)).toBeVisible();
  return dialog(page);
}

// A real 64 by 64 PNG, made here so the test needs no file on disk.
function squarePng(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(64, 0);
  ihdr.writeUInt32BE(64, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 64 }, () => [79, 70, 229]).flat())]);
  const raw = Buffer.concat(Array.from({ length: 64 }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("Today shows one sponsored line, labelled Sponsored, linking through Drush Hour's own click counter (SP-04, SP-05)", async ({ page }) => {
  await page.goto("/");
  await expect(slot(page)).toHaveCount(1);
  await expect(slot(page).getByText("Today is presented by Harbour Labs")).toBeVisible();
  const link = slot(page).getByRole("link", { name: /Drupal 11 upgrade audits in ten days/ });
  await expect(link).toHaveAttribute("rel", "sponsored noopener noreferrer");
  await expect(link).toHaveAttribute("href", /^\/go\/sponsor\/\d+$/);
  // No logo: the sponsor's initials stand in.
  await expect(slot(page).getByText("HL", { exact: true })).toBeVisible();
  const slotBox = await slot(page).boundingBox();
  const leadBox = await page.getByText("Lead article", { exact: true }).first().boundingBox();
  expect(slotBox!.y).toBeLessThan(leadBox!.y);
});

test("the click counter redirects only for the running line, and sets no cookie (SP-05)", async ({ page, request }) => {
  await page.goto("/");
  const href = await slot(page).getByRole("link").getAttribute("href");
  const res = await request.get(href!, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()["location"]).toBe("https://example.com/harbour-labs");
  expect(res.headers()["set-cookie"]).toBeUndefined();
  // A bid in the open auction has not run: 404.
  expect((await request.get("/go/sponsor/999999", { maxRedirects: 0 })).status()).toBe(404);
  expect((await request.get("/go/sponsor/not-a-number", { maxRedirects: 0 })).status()).toBe(404);
});

test("signed out: the auction is visible on every screen, but there is no form or save button, only Sign in to bid", async ({ page }) => {
  await page.goto("/");
  await expect(panel(page).getByText("$14", { exact: true }).first()).toBeVisible();
  await expect(panel(page).getByText("Highest of 4 bids")).toBeVisible();
  await expect(panel(page).getByText(/Closes 00:00 UTC/)).toBeVisible();
  await expect(panel(page).getByText("Highest bid at 00:00 UTC wins. Its line goes up automatically.")).toBeVisible();
  await expect(panel(page).getByText("Live", { exact: true })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: "Sign in to bid" })).toHaveAttribute("href", /^\/sign-in\?next=/);
  await expect(panel(page).getByRole("button", { name: "Place a bid" })).toHaveCount(0);

  await page.goto("/sign-in");
  await expect(panel(page).getByText("Highest of 4 bids")).toBeVisible();
  const d = await openDialog(page);
  await expect(d.getByRole("region", { name: "Bids so far" }).getByRole("listitem")).toHaveCount(4);
  await expect(d.getByRole("link", { name: "Sign in to bid" })).toBeVisible();
  // Nothing that saves: no fields, no submit button.
  await expect(d.getByRole("textbox")).toHaveCount(0);
  await expect(d.getByRole("spinbutton")).toHaveCount(0);
  await expect(d.getByRole("button", { name: /Place bid/ })).toHaveCount(0);
  // Brightfield Digital leads the open auction; its name must not appear in the auction panel or the dialog. (Not the
  // whole page: in development /sign-in lists the demo accounts, and one works at Brightfield.)
  await expect(panel(page).getByText("Brightfield Digital")).toHaveCount(0);
  await expect(d.getByText("Brightfield Digital")).toHaveCount(0);
});

test("a member bids with a logo, and someone watching sees it at once without reloading (SP-01, SP-02)", async ({ page, browser }) => {
  const watcherContext = await browser.newContext();
  const watcher = await watcherContext.newPage();
  await watcher.goto("/");
  await expect(panel(watcher).getByText("Live", { exact: true })).toBeVisible();
  await expect(panel(watcher).getByText("Highest of 4 bids")).toBeVisible();

  // Not Leah: she is the brand-new demo member, so Today sends her to the welcome steps. Sam is in no other test.
  await signIn(page, "sam.whitfield@example.com", "/");
  const d = await openDialog(page);
  await expect(d.getByText("Highest bid at 00:00 UTC wins. Its line goes up automatically.").first()).toBeVisible();
  const form = d.getByRole("region", { name: "Place a bid" });
  const amount = form.getByLabel("Your bid, in US dollars");
  await expect(amount).toHaveAttribute("min", "15");
  await expect(amount).toHaveValue("15");
  await form.getByLabel("Sponsor name").fill("[Sam's agency]");
  await form.getByLabel(/Headline/).fill("Drupal site builds for charities");
  await form.getByLabel(/^Line/).fill("Fixed-price Drupal CMS sites for small charities.");
  await form.getByLabel("Link").fill("https://example.com/sam");

  // A file that is not a picture is refused; a square PNG is added and shows in the preview.
  await form.getByLabel(/^Logo/).setInputFiles({ name: "logo.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(form.getByText("Choose a PNG, JPEG or WebP file.")).toBeVisible();
  await form.getByLabel(/^Logo/).setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: squarePng() });
  await expect(form.getByText("Logo added.", { exact: true })).toBeVisible();
  const preview = form.getByRole("complementary", { name: "Sponsored" });
  await expect(preview.getByText("Drupal site builds for charities")).toBeVisible();
  await expect(preview.getByRole("img", { name: "[Sam's agency] logo" })).toBeVisible();

  await form.getByRole("checkbox", { name: /My bid is binding/ }).check();
  await form.getByRole("button", { name: "Place bid of $15" }).click();

  // The bidder: leading, and not offered a bid against themselves (the server refuses one too).
  await expect(d.getByRole("heading", { name: "You lead" })).toBeVisible();
  await expect(d.getByRole("region", { name: "Open auction" }).getByText("You lead. If nobody bids more by 00:00 UTC, your line goes up.")).toBeVisible();
  await expect(d.getByRole("region", { name: "Your bids" }).getByText("Leading", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Place bid/ })).toHaveCount(0);
  await d.getByRole("button", { name: "Close" }).click();
  await expect(panel(page).getByText("You lead")).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "See your bid" })).toBeVisible();

  // The watcher: the new high bid arrives live, with no name attached.
  await expect(panel(watcher).getByText("Highest of 5 bids")).toBeVisible();
  await expect(panel(watcher).getByText("$15", { exact: true }).first()).toBeVisible();
  await expect(watcher.getByText("[Sam's agency]")).toHaveCount(0);
  await watcherContext.close();
});

test("the member who was outbid is told", async ({ page }) => {
  await signIn(page, "brightfield@example.com", "/");
  await expect(panel(page).getByText("You have been outbid.")).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(/You have been outbid for the top spot on/)).toBeVisible();
});

test("an editor rejects a bid on the Desk with a reason; watchers see it drop out live (SP-03)", async ({ page, browser }) => {
  const watcherContext = await browser.newContext();
  const watcher = await watcherContext.newPage();
  await watcher.goto("/");
  await expect(panel(watcher).getByText("Highest of 5 bids")).toBeVisible();

  await signInAdmin(page, "editor@example.com", "/admin/desk?tab=sponsor");
  const auction = page.getByRole("region", { name: /^Open auction for / });
  // Editors see who bid, and there is no Approve step.
  await expect(auction.getByText(/bid by \[Brightfield Digital contact\]/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  const samBid = auction.getByRole("listitem", { name: "Bid of $15 from [Sam's agency]" });
  await expect(samBid.getByRole("img", { name: "[Sam's agency] logo" })).toBeVisible();
  await samBid.getByPlaceholder("Reason, shown to the bidder").fill("The link does not go to the advertised offer.");
  await samBid.getByRole("button", { name: "Reject" }).click();
  await expect(samBid.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(samBid.getByText(/Reason: The link does not go to the advertised offer\./)).toBeVisible();
  // Sam's rejected $15 drops out: the watcher sees Brightfield's $14 lead again, live.
  await expect(panel(watcher).getByText("Highest of 4 bids")).toBeVisible();
  await watcherContext.close();

  // Each bidder's highest bid is shown once, so Northgate's $1 is not listed beside its $8.
  await expect(auction.getByRole("listitem", { name: "Bid of $1 from Northgate Digital" })).toHaveCount(0);
  await expect(auction.getByRole("listitem", { name: "Bid of $14 from Brightfield Digital" }).getByText("Leading")).toBeVisible();
});

test("a rejected bidder sees why, from the panel and in Notifications", async ({ page }) => {
  await signIn(page, "sam.whitfield@example.com", "/");
  await expect(panel(page).getByText("Your bid was rejected.")).toBeVisible();
  const d = await openDialog(page);
  await expect(d.getByRole("region", { name: "Your bids" }).getByText("Editors' reason: The link does not go to the advertised offer.")).toBeVisible();
  // They can bid again with a different line.
  await expect(d.getByRole("region", { name: "Place a bid" }).getByRole("button", { name: /Place bid/ })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(/Your bid for .+ was rejected/)).toBeVisible();
});

test("an editor takes down the running line; Today swaps to the next highest without a reload (SP-03)", async ({ page, browser }) => {
  const readerContext = await browser.newContext();
  const reader = await readerContext.newPage();
  await reader.goto("/");
  await expect(slot(reader).getByText("Today is presented by Harbour Labs")).toBeVisible();
  await expect(panel(reader).getByText("Live", { exact: true })).toBeVisible();
  const oldHref = await slot(reader).getByRole("link").getAttribute("href");

  await signInAdmin(page, "editor@example.com", "/admin/desk?tab=sponsor");
  const running = page.getByRole("region", { name: /^Sponsored line running on / });
  await expect(running.getByText("Harbour Labs", { exact: false }).first()).toBeVisible();
  await expect(running.getByText("Impressions")).toBeVisible();
  await expect(running.getByText(/^If you take it down, Brightfield Digital's line \(\$35, /)).toBeVisible();
  // A reason is required.
  await running.getByRole("button", { name: "Take down" }).click();
  await expect(running.getByPlaceholder("Reason, shown to the bidder")).toBeFocused();
  await running.getByPlaceholder("Reason, shown to the bidder").fill("The offer page is offline.");
  await running.getByRole("button", { name: "Take down" }).click();
  await expect(running.getByText(/Taken down\. Brightfield Digital's line \(\$35\) runs in its place now\./)).toBeVisible();

  // The reader's Today changes by itself.
  await expect(slot(reader).getByText("Today is presented by Brightfield Digital")).toBeVisible();
  // The old line's link no longer goes anywhere.
  expect((await reader.request.get(oldHref!, { maxRedirects: 0 })).status()).toBe(404);
  await readerContext.close();
});

test("the sponsor whose line came down is told why", async ({ page }) => {
  await signIn(page, "harbour@example.com", "/");
  await page.goto("/notifications");
  await expect(page.getByText("Your sponsored line was taken down")).toBeVisible();
  await expect(page.getByText(/Reason: The offer page is offline\./)).toBeVisible();
});

test("old /bid links open the bid dialog", async ({ page }) => {
  await page.goto("/bid");
  await expect(dialog(page)).toBeVisible();
  // The address is tidied, so reloading does not reopen it.
  await expect(page).toHaveURL(/\/$/);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
});
