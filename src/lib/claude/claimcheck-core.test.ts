// Run with: npx tsx --test src/lib/claude/claimcheck-core.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changedSince,
  checkableBlocks,
  feedDate,
  findPassage,
  hostProblem,
  HOST_MESSAGES,
  isBlockedHost,
  joinBlocks,
  maySelfPublish,
  outcomeOf,
  partHashes,
  passageText,
  robotsAllows,
  sameLinkKey,
  splitBlocks,
  type CheckedClaim,
} from "./claimcheck-core";

// Real text: the DDEV blog post the S1 board cites (ddev.com, 7 Dec 2026).
const DDEV =
  "DDEV v1.25.6 was released with PHP 8.6 support and many other improvements. We’re working on a desktop GUI app, which we hope to ship with v1.26.0. DDEV turns ten years old in February, and we’re grateful to everyone who has helped.";

test("findPassage: an exact passage is found, with its offsets", () => {
  const hit = findPassage("DDEV v1.25.6 was released with PHP 8.6 support", DDEV);
  assert.ok(hit);
  assert.equal(DDEV.slice(hit.start, hit.end), "DDEV v1.25.6 was released with PHP 8.6 support");
});

test("findPassage: curly and straight apostrophes match", () => {
  const hit = findPassage("We're working on a desktop GUI app", DDEV);
  assert.ok(hit);
  assert.equal(DDEV.slice(hit.start, hit.end), "We’re working on a desktop GUI app");
});

test("findPassage: a short passage must match word for word", () => {
  assert.ok(findPassage("desktop GUI app", DDEV));
  assert.equal(findPassage("desktop web app", DDEV), null);
});

test("findPassage: one changed word in a long passage still matches; a paraphrase does not", () => {
  assert.ok(findPassage("which we hope to ship with version 1.26.0 of DDEV", "which we hope to ship with v1.26.0 of DDEV".replace("v1", "version 1")));
  assert.ok(findPassage("DDEV v1.25.6 was released with PHP 8.6 support and lots of other improvements", DDEV) === null);
  assert.ok(findPassage("DDEV v1.25.6 was released with PHP 8.6 support and many other fixes", DDEV));
  assert.equal(findPassage("DDEV marks ten years as a project this month with a party", DDEV), null);
});

test("findPassage: words out of order do not match", () => {
  assert.equal(findPassage("support 8.6 PHP with released was v1.25.6 DDEV", DDEV), null);
});

test("findPassage: up to 3 exact pieces joined by ..., in any order", () => {
  const list = "New add-ons: ddev-sql-sync by Ajith brings Drush-style sql-sync. ddev-typo3-deployer-pull pulls from TYPO3 Deployer. ddev-boa runs BOA.";
  const hit = findPassage("ddev-boa runs BOA ... ddev-sql-sync by Ajith", list);
  assert.ok(hit);
  assert.deepEqual(hit.ranges.map(([a, b]) => list.slice(a, b)), ["ddev-sql-sync by Ajith", "ddev-boa runs BOA"]);
  assert.equal(passageText(list, hit.ranges), "ddev-sql-sync by Ajith … ddev-boa runs BOA");
  assert.equal(findPassage("ddev-sql-sync by Ajith ... ddev-drupal-thing does stuff", list), null);
  assert.equal(findPassage("ddev-sql-sync by Ajith ... BOA", list), null);
  assert.equal(findPassage("a b c ... b c d ... c d e ... d e f", "a b c d e f"), null);
});

test("splitBlocks: a subhead is its own block even with its paragraph on the next line", () => {
  assert.deepEqual(splitBlocks("Intro.\n\n## Support windows\nAccording to the notes.\n\n## Over to you\n\nWhat now?"), [
    "Intro.",
    "## Support windows",
    "According to the notes.",
    "## Over to you",
    "What now?",
  ]);
  assert.deepEqual(splitBlocks("Line one\nline two\n## Sub"), ["Line one\nline two", "## Sub"]);
});

test("passageText: cuts the source's own words to the limit", () => {
  const long = Array.from({ length: 50 }, (_, i) => `word${i}`).join(" ");
  const cut = passageText(long, [[0, long.length]], 35);
  assert.equal(cut.split(" ").length, 35);
  assert.ok(cut.endsWith("word34…"));
  assert.equal(passageText(DDEV, [[0, 12]]), "DDEV v1.25.6");
});

test("blocks: split and join at blank lines, subheads kept, Over to you not checked", () => {
  const body = "First para.\n\nSecond para\nwraps.\n\n## A subhead\n\nThird para.\n\n## Over to you\n\nWhat do you think?";
  assert.deepEqual(splitBlocks(body), ["First para.", "Second para\nwraps.", "## A subhead", "Third para.", "## Over to you", "What do you think?"]);
  assert.equal(joinBlocks(splitBlocks(body)), "First para.\n\nSecond para wraps.\n\n## A subhead\n\nThird para.\n\n## Over to you\n\nWhat do you think?");
  assert.deepEqual(
    checkableBlocks(body).map((b) => b.index),
    [0, 1, 3],
  );
});

test("hashes: an edited block is marked, a moved block is not", () => {
  const a = { title: "T", summary: "S", body: "One.\n\nTwo.\n\nThree." };
  const before = partHashes(a);
  const edited = partHashes({ ...a, body: "One.\n\nTwo, edited.\n\nThree." });
  assert.deepEqual(changedSince(before, edited).blocks, [false, true, false]);
  const moved = partHashes({ ...a, body: "Three.\n\nOne.\n\nTwo." });
  assert.deepEqual(changedSince(before, moved).blocks, [false, false, false]);
  assert.equal(changedSince(before, partHashes({ ...a, title: "T2" })).headline, true);
});

test("host rule: own site, allowed hosts, any host, blocked publishers", () => {
  const blocked = ["blocked.example"];
  const drupal = { url: "https://www.drupal.org/security/rss.xml", hosts: [] };
  assert.equal(hostProblem("https://www.drupal.org/sa-contrib-2026-384", drupal, blocked), null);
  assert.equal(hostProblem("https://drupal.org/sa-contrib-2026-384", drupal, blocked), null);
  assert.equal(hostProblem("https://example.com/x", drupal, blocked), HOST_MESSAGES.notOwnSite);
  assert.equal(hostProblem("http://www.drupal.org/x", drupal, blocked), HOST_MESSAGES.notHttps);
  assert.equal(hostProblem("not a link", drupal, blocked), HOST_MESSAGES.noLink);
  const planet = { url: "https://www.drupal.org/planet/rss.xml", hosts: ["*"] };
  assert.equal(hostProblem("https://ddev.com/blog/ddev-november-december-2026-newsletter", planet, blocked), null);
  assert.equal(
    hostProblem("https://www.blocked.example/interview/74411/x?utm_source=Drupal Planet", planet, blocked),
    HOST_MESSAGES.blocked,
  );
  const github = { url: "https://github.com/ddev/ddev/releases.atom", hosts: ["github.com"] };
  assert.equal(hostProblem("https://github.com/ddev/ddev/releases/tag/v1.25.6", github, blocked), null);
  assert.equal(isBlockedHost("news.blocked.example", blocked), true);
  assert.equal(isBlockedHost("notblocked.example", blocked), false);
});

test("same link: tracking parameters, www and trailing slash do not matter", () => {
  assert.equal(
    sameLinkKey("https://mglaman.dev/blog/define-simple-oauth-consumers-code?utm_source=Drupal+Planet&utm_medium=feed"),
    sameLinkKey("https://www.mglaman.dev/blog/define-simple-oauth-consumers-code/"),
  );
  assert.notEqual(sameLinkKey("https://dri.es/a?page=2"), sameLinkKey("https://dri.es/a"));
});

test("publish rule: every condition must hold", () => {
  const ok = { handling: "auto" as const, kindSwitchOn: true, problem: null, outcome: "passed" as const, forecast: false };
  assert.equal(maySelfPublish(ok), true);
  assert.equal(maySelfPublish({ ...ok, handling: "editor" }), false);
  assert.equal(maySelfPublish({ ...ok, kindSwitchOn: false }), false);
  assert.equal(maySelfPublish({ ...ok, problem: "The draft uses an em dash." }), false);
  assert.equal(maySelfPublish({ ...ok, outcome: "held" }), false);
  assert.equal(maySelfPublish({ ...ok, outcome: null }), false);
  assert.equal(maySelfPublish({ ...ok, forecast: true }), false);
});

test("outcome: passed only with claims, every one backed and found", () => {
  const c = (over: Partial<CheckedClaim>): CheckedClaim => ({ part: "body", block: 0, claim: "x", verdict: "supported", source: 1, passage: "x", why: "", found: true, start: 0, end: 1, ...over });
  assert.equal(outcomeOf([]), "held");
  assert.equal(outcomeOf([c({}), c({})]), "passed");
  assert.equal(outcomeOf([c({}), c({ verdict: "missing", found: false })]), "held");
  assert.equal(outcomeOf([c({ found: false })]), "held");
});

test("feed dates: unreadable is unknown", () => {
  assert.equal(feedDate(""), null);
  assert.equal(feedDate("not a date"), null);
  assert.equal(feedDate("Mon, 07 Dec 2026 10:00:00 +0000")?.toISOString(), "2026-12-07T10:00:00.000Z");
});

test("robots.txt: our group, the star group, longest rule, Allow wins a tie", () => {
  const robots = "User-agent: *\nDisallow: /admin/\nDisallow: /search\nAllow: /search/help\n\nUser-agent: BadBot\nDisallow: /";
  assert.equal(robotsAllows(robots, "/blog/post"), true);
  assert.equal(robotsAllows(robots, "/admin/x"), false);
  assert.equal(robotsAllows(robots, "/search?q=1"), false);
  assert.equal(robotsAllows(robots, "/search/help"), true);
  assert.equal(robotsAllows("User-agent: DrushHour\nDisallow: /\n\nUser-agent: *\nDisallow:", "/x"), false);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf"), false);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /*.pdf$", "/a.pdf.html"), true);
  assert.equal(robotsAllows("", "/x"), true);
});
