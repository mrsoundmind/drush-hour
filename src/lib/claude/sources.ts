// The sources Claude reads (real-data plan, section 4, tested on 8 Dec 2026). Drush Hour covers anything that
// matters to people who build, run or contribute to Drupal, not only what drupal.org publishes.
//
// handling "auto": may post by itself when every check passes and its kind's switch is on. Only the drupal.org
// release and security feeds. Every other source waits for an editor (decision 2, 8 Dec 2026).
// hosts: where an item's link may point. "*" only for aggregators (Planet); the blocked list applies anyway.
// Sources are switched off in Admin, never deleted, so one an editor turned off does not come back on.
import type { SourceKind } from "@/db/schema";
import type { SourceHandling } from "./claimcheck-core";

export type SourceDef = { name: string; url: string; kind: SourceKind; handling: SourceHandling; hosts: string[]; topic: string };

export const V1_SOURCES: SourceDef[] = [
  { name: "Drupal core releases", url: "https://www.drupal.org/node/3060/release/feed", kind: "release", handling: "auto", hosts: ["www.drupal.org"], topic: "drupal-core" },
  { name: "Core security advisories", url: "https://www.drupal.org/security/rss.xml", kind: "security", handling: "auto", hosts: ["www.drupal.org"], topic: "security" },
  { name: "Contributed project security advisories", url: "https://www.drupal.org/security/contrib/rss.xml", kind: "security", handling: "auto", hosts: ["www.drupal.org"], topic: "security" },
  { name: "AI module releases", url: "https://www.drupal.org/node/3346420/release/feed", kind: "release", handling: "editor", hosts: ["www.drupal.org"], topic: "ai" },
  { name: "Drupal Planet", url: "https://www.drupal.org/planet/rss.xml", kind: "news", handling: "editor", hosts: ["*"], topic: "community" },
  { name: "Dries Buytaert's blog", url: "https://dri.es/rss.xml", kind: "news", handling: "editor", hosts: ["dri.es"], topic: "community" },
  { name: "LocalGov Drupal news", url: "https://localgovdrupal.org/rss.xml", kind: "news", handling: "editor", hosts: ["localgovdrupal.org"], topic: "localgov-drupal" },
  { name: "PHP releases", url: "https://www.php.net/releases/feed.php", kind: "release", handling: "editor", hosts: ["www.php.net"], topic: "php" },
  { name: "PHP news", url: "https://www.php.net/feed.atom", kind: "news", handling: "editor", hosts: ["www.php.net"], topic: "php" },
  { name: "Symfony blog", url: "https://feeds.feedburner.com/symfony/blog", kind: "news", handling: "editor", hosts: ["symfony.com"], topic: "php" },
  { name: "Packagist and Composer blog", url: "https://blog.packagist.com/rss/", kind: "news", handling: "editor", hosts: ["blog.packagist.com"], topic: "developer-tools" },
  { name: "Drush releases", url: "https://github.com/drush-ops/drush/releases.atom", kind: "release", handling: "editor", hosts: ["github.com"], topic: "developer-tools" },
  { name: "DDEV releases", url: "https://github.com/ddev/ddev/releases.atom", kind: "release", handling: "editor", hosts: ["github.com"], topic: "developer-tools" },
  { name: "GitLab blog", url: "https://about.gitlab.com/atom.xml", kind: "news", handling: "editor", hosts: ["about.gitlab.com"], topic: "developer-tools" },
  { name: "W3C news", url: "https://www.w3.org/news/feed/", kind: "news", handling: "editor", hosts: ["www.w3.org"], topic: "accessibility" },
  { name: "W3C WAI news", url: "https://www.w3.org/WAI/feed.xml", kind: "news", handling: "editor", hosts: ["www.w3.org"], topic: "accessibility" },
  { name: "Open Source Initiative", url: "https://opensource.org/feed", kind: "news", handling: "editor", hosts: ["opensource.org"], topic: "open-source" },
  { name: "OpenSSF", url: "https://openssf.org/feed/", kind: "news", handling: "editor", hosts: ["openssf.org"], topic: "open-source" },
  { name: "WordPress news", url: "https://wordpress.org/news/feed/", kind: "news", handling: "editor", hosts: ["wordpress.org"], topic: "open-source" },
];

// drupal.org security advisories and core releases are always written up: they never go through the relevance
// call, so a wrong "skip" can never hide an advisory, and they do not count against the day's cap.
export function alwaysWritten(src: { url: string; kind: SourceKind; handling: SourceHandling }): boolean {
  return src.handling === "auto" && (src.kind === "security" || src.kind === "release");
}
