// How Admin names an article's state. The database keeps draft, review, ready and published;
// a published article whose publishedAt is still ahead is Scheduled.
import type { StoryStatus } from "@/db/schema";

export type AdminStatus = "live" | "scheduled" | "draft" | "ready" | "review";

export const STATUS_LABEL: Record<AdminStatus, string> = {
  live: "Live",
  scheduled: "Scheduled",
  draft: "Draft",
  // Marked ready on the Desk: it can be picked for an edition.
  ready: "Ready",
  review: "Waiting for an editor",
};

export function adminStatus(s: { status: StoryStatus; publishedAt: Date | null }, now: Date): AdminStatus {
  if (s.status === "published") return s.publishedAt && s.publishedAt > now ? "scheduled" : "live";
  return s.status;
}

// The topics an editor picks on the Write form. Each maps to a subject row of kind "topic" with the same name.
export const TOPICS = [
  { name: "Drupal CMS", slug: "drupal-cms", short: "CMS" },
  { name: "Drupal core", slug: "drupal-core", short: "CORE" },
  { name: "Security", slug: "security", short: "SA" },
  { name: "Drupal Association", slug: "drupal-association", short: "DA" },
  { name: "Community", slug: "community", short: "COM" },
  { name: "Events", slug: "events", short: "EVT" },
] as const;

export type TopicName = (typeof TOPICS)[number]["name"];
export const TOPIC_NAMES = TOPICS.map((t) => t.name) as [TopicName, ...TopicName[]];

export function topicShort(name: string | null | undefined): string {
  if (!name) return "NEW";
  const known = TOPICS.find((t) => t.name === name);
  if (known) return known.short;
  const letters = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  return (letters.length > 1 ? letters.map((w) => w[0]).join("") : (letters[0] ?? "NEW")).slice(0, 4).toUpperCase();
}

// Writing rules that the server checks before anything goes live. Shared so the list and the form say the same thing.
export const MESSAGES = {
  headline: "Add a headline.",
  alt: "Describe the picture.",
  source: "Add a source link to publish. You can save a draft without one.",
  summary: "Write the summary to publish. You can save a draft without one.",
  body: "Write the article to publish. You can save a draft without one.",
} as const;
