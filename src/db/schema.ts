// Database schema. Each table names the BRD requirement it serves.
import { sql } from "drizzle-orm";
import type { CheckedClaim, ClaimRewrite, PartHashes, SourceHandling } from "@/lib/claude/claimcheck-core";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// ---------------------------------------------------------------------------
// Accounts (AC-01). Tables Better Auth expects, plus a staff role.
// ---------------------------------------------------------------------------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  // "member" or "editor". Only editors can open the Desk.
  role: text("role").notNull().default("member"),
  // Onboarding-0 to -3: set on "Go to today's edition". Null sends a signed-in member to /welcome.
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  // Onboarding-Today: set on Finish, Skip tour or Escape. Null starts the tour on Today.
  tourDoneAt: timestamp("tour_done_at", { withTimezone: true }),
  // Email choices (Onboarding-3, Notifications, Email). All opt-in.
  emailMorning: boolean("email_morning").notNull().default(false),
  emailWeekly: boolean("email_weekly").notNull().default(false),
  emailReplies: boolean("email_replies").notNull().default(false),
  // Weekly digest skips members who visited that week. Touched at most once an hour.
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  // Profile (App-Profile, App-Company).
  headline: text("headline"),
  bio: text("bio"),
  githubLogin: text("github_login"),
  // Employer shows only once a work email is confirmed. Null shows "Independent".
  companyId: integer("company_id").references((): AnyPgColumn => company.id, { onDelete: "set null" }),
  workEmail: text("work_email"),
  workEmailVerifiedAt: timestamp("work_email_verified_at", { withTimezone: true }),
  // "Joined through your Standing card and took part" (+5, once per person).
  referredBy: text("referred_by").references((): AnyPgColumn => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Development only: sign-in links are written here instead of being emailed,
// and shown at /dev/mail. Never read in production.
export const devOutbox = pgTable("dev_outbox", {
  id: serial("id").primaryKey(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  url: text("url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Follows (MD-01): modules, Drupal versions, topics, companies, people, events.
// ---------------------------------------------------------------------------

export const FOLLOW_KINDS = ["module", "version", "topic", "company", "person", "event"] as const;
export type FollowKind = (typeof FOLLOW_KINDS)[number];

export const subject = pgTable("subject", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  kind: text("kind").$type<FollowKind>().notNull(),
  description: text("description"),
  // A person subject is also a profile (/people/[slug]). Null userId: an unclaimed profile built from
  // mentions, hidden from search engines, with no Standing.
  userId: text("user_id")
    .unique()
    .references(() => user.id, { onDelete: "set null" }),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
});

export const follow = pgTable(
  "follow",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subject.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.subjectId] })],
);

// ---------------------------------------------------------------------------
// Stories: the archive that Today and Ask the archive draw on (MD-02, AA-01).
// ---------------------------------------------------------------------------

// "review": written by Claude and waiting for an editor (Admin shows "Waiting for an editor").
// A published article with a future published_at is scheduled: it stays hidden until then.
export const STORY_STATUS = ["draft", "review", "ready", "published"] as const;
export type StoryStatus = (typeof STORY_STATUS)[number];

export const story = pgTable(
  "story",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    // Two-line summary (MD-06), reused as the share text.
    summary: text("summary").notNull(),
    body: text("body").notNull(),
    kind: text("kind").notNull().default("Report"),
    author: text("author").notNull(),
    status: text("status").$type<StoryStatus>().notNull().default("draft"),
    readMinutes: integer("read_minutes").notNull().default(3),
    isSample: boolean("is_sample").notNull().default(false),
    // The article image (Admin, Write): 1200 x 628, also the share preview. Alt text is required with it.
    imageUrl: text("image_url"),
    imageAlt: text("image_alt"),
    // Drafted by Claude in a pipeline run; shown as AI-drafted.
    byClaude: boolean("by_claude").notNull().default(false),
    claudeRunId: integer("claude_run_id"),
    // The pipeline check this draft failed (headline, plain words, link, repeat), or null when it passed them all.
    // Shown on Admin, Claude, In the pipeline.
    claudeProblem: text("claude_problem"),
    // In the Bin: hidden everywhere, restorable for 30 days, then deleted for good.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: text("deleted_by").references(() => user.id, { onDelete: "set null" }),
    // "From the rooms": an article that came from a live session.
    sessionId: integer("session_id").references((): AnyPgColumn => eventSession.id, { onDelete: "set null" }),
    // An editor checked an AI-drafted post: it then reads "AI-drafted, checked by an editor".
    checkedBy: text("checked_by").references(() => user.id, { onDelete: "set null" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    // Forecasts (kind "Forecast"): how sure, when it should be known, and later, publicly, whether it was right.
    forecastConfidence: text("forecast_confidence").$type<"low" | "medium" | "high">(),
    forecastDue: date("forecast_due", { mode: "string" }),
    forecastOutcome: text("forecast_outcome").$type<"right" | "wrong" | "partly">(),
    forecastOutcomeNote: text("forecast_outcome_note"),
    forecastCheckedAt: timestamp("forecast_checked_at", { withTimezone: true }),
    // Tributes (kind "Tribute", PL-02): editors only, with the consent of family or close colleagues, named here.
    consentNote: text("consent_note"),
    // When followers were alerted (security articles), so an article that goes live later is alerted once.
    alertedAt: timestamp("alerted_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    search: tsvector("search").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(summary, '')), 'B') || setweight(to_tsvector('english', coalesce(body, '')), 'C')`,
    ),
  },
  (t) => [
    index("story_search_idx").using("gin", t.search),
    index("story_published_idx").on(t.status, t.publishedAt),
  ],
);

export const storySubject = pgTable(
  "story_subject",
  {
    storyId: integer("story_id")
      .notNull()
      .references(() => story.id, { onDelete: "cascade" }),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subject.id, { onDelete: "cascade" }),
    // The subject shown as the story's kicker.
    primary: boolean("primary").notNull().default(false),
    // People named in an article: a short role ("Quoted in this article") and a line for "In the news".
    role: text("role"),
    note: text("note"),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.subjectId] })],
);

export const storySource = pgTable("story_source", {
  id: serial("id").primaryKey(),
  storyId: integer("story_id")
    .notNull()
    .references(() => story.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  url: text("url").notNull(),
  position: integer("position").notNull().default(0),
  // What the article was checked against (the claim check, src/lib/claude/claimcheck.ts): the source page's own
  // article text, or the feed's text when the page could not or should not be read. Kept only as long as the
  // article, and only ever shown as short passages.
  title: text("title"),
  site: text("site"),
  sourceDate: timestamp("source_date", { withTimezone: true }),
  text: text("text"),
  textKind: text("text_kind").$type<"page" | "feed">(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
});

// One claim check of an article against its sources (real-data plan, 8 Dec 2026). The newest row is the article's
// check; older rows stay as the record. A paragraph whose hash no longer matches shows "Not checked since the edit".
export const claimCheck = pgTable(
  "claim_check",
  {
    id: serial("id").primaryKey(),
    storyId: integer("story_id")
      .notNull()
      .references(() => story.id, { onDelete: "cascade" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    // "pipeline": Claude's own draft. "editor": an editor pressed Check again. "recheck": a one-off re-check.
    trigger: text("trigger").$type<"pipeline" | "editor" | "recheck">().notNull(),
    checkedBy: text("checked_by").references(() => user.id, { onDelete: "set null" }),
    outcome: text("outcome").$type<"passed" | "held">().notNull(),
    // Why it was held, in plain words.
    reason: text("reason"),
    hashes: jsonb("hashes").$type<PartHashes>().notNull(),
    claims: jsonb("claims").$type<CheckedClaim[]>().notNull(),
    rewrites: jsonb("rewrites").$type<ClaimRewrite[]>().notNull().default([]),
    calls: integer("calls").notNull().default(0),
    // An editor who published with a claim still failing gives a reason, recorded here.
    overrideReason: text("override_reason"),
    overrideBy: text("override_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("claim_check_story_idx").on(t.storyId, t.checkedAt)],
);

// Corrections are logged on the story, never silently edited away.
export const correction = pgTable("correction", {
  id: serial("id").primaryKey(),
  storyId: integer("story_id")
    .notNull()
    .references(() => story.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  proposedBy: text("proposed_by"),
  // Members propose, editors decide. Existing rows are accepted corrections.
  status: text("status").$type<"proposed" | "accepted" | "declined">().notNull().default("accepted"),
  proposedByUserId: text("proposed_by_user_id").references(() => user.id, { onDelete: "set null" }),
  proposedTitle: text("proposed_title"),
  sourceLabel: text("source_label"),
  sourceUrl: text("source_url"),
  decisionNote: text("decision_note"),
  decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// The daily edition (MD-02), built on the Desk (screen 13).
// ---------------------------------------------------------------------------

export const edition = pgTable(
  "edition",
  {
    id: serial("id").primaryKey(),
    // UTC date the edition is for.
    date: date("date", { mode: "string" }).notNull(),
    title: text("title").notNull().default(""),
    intro: text("intro").notNull().default(""),
    status: text("status").$type<"draft" | "published">().notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    // No editor published it by the 06:30 UTC lock, so Drush Hour put it together itself, and says so on Today.
    autoPicked: boolean("auto_picked").notNull().default(false),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("edition_date_idx").on(t.date)],
);

export const EDITION_SLOTS = ["lead", "pick", "from_rooms", "this_day"] as const;
export type EditionSlot = (typeof EDITION_SLOTS)[number];

export const editionItem = pgTable(
  "edition_item",
  {
    editionId: integer("edition_id")
      .notNull()
      .references(() => edition.id, { onDelete: "cascade" }),
    storyId: integer("story_id")
      .notNull()
      .references(() => story.id, { onDelete: "cascade" }),
    slot: text("slot").$type<EditionSlot>().notNull(),
    position: integer("position").notNull().default(0),
    // "Picked by [Editor name]".
    pickedBy: text("picked_by").references(() => user.id, { onDelete: "set null" }),
    pickedAt: timestamp("picked_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.editionId, t.storyId] })],
);

// ---------------------------------------------------------------------------
// Ask the archive (AA-01 to AA-05).
// ---------------------------------------------------------------------------

export type ArchiveCitation = {
  storyId: number;
  slug: string;
  title: string;
  publishedAt: string;
  quote: string;
};

export type ArchiveAnswer = {
  // Each part is a run of answer text and the sources that back it.
  parts: { text: string; cites: number[] }[];
  sources: ArchiveCitation[];
  method: "model" | "extract" | "none";
};

export const archiveQuestion = pgTable(
  "archive_question",
  {
    id: serial("id").primaryKey(),
    // Private to the asker (AA-04). Editors see unanswered questions without this (AA-05).
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    // "Ask a follow-up".
    parentId: integer("parent_id").references((): AnyPgColumn => archiveQuestion.id, { onDelete: "cascade" }),
    covered: boolean("covered").notNull(),
    answer: jsonb("answer").$type<ArchiveAnswer | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("archive_question_user_idx").on(t.userId, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Daily sponsored slot, sold by auction (SP-01 to SP-04; SP-01 pricing changed from a fixed $10 to bids from $1).
// One slot a day at the top of Today, labelled Sponsored. It runs for the UTC date, 00:00 to 23:59.
// ---------------------------------------------------------------------------

// One auction per UTC date. closesAt starts at 18:00 UTC the day before and moves later only under the soft close.
export const sponsorDay = pgTable("sponsor_day", {
  date: date("date", { mode: "string" }).primaryKey(),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const BID_REVIEW = ["pending", "approved", "rejected"] as const;
export type BidReview = (typeof BID_REVIEW)[number];

// Every bid carries its own ad (SP-02), so editors can review ads while bidding is open (SP-03).
export const sponsorBid = pgTable(
  "sponsor_bid",
  {
    id: serial("id").primaryKey(),
    date: date("date", { mode: "string" })
      .notNull()
      .references(() => sponsorDay.date, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Whole dollars, stored in cents.
    amountCents: integer("amount_cents").notNull(),
    sponsorName: text("sponsor_name").notNull(),
    headline: text("headline").notNull(),
    line: text("line").notNull(),
    url: text("url").notNull(),
    // The sponsor's logo (SP-02), square, shown beside the line. Served from /media.
    logoUrl: text("logo_url"),
    // Drush Hour's own counts while the line runs (SP-05): no third-party trackers.
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
    review: text("review").$type<BidReview>().notNull().default("pending"),
    reviewNote: text("review_note"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    isSample: boolean("is_sample").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Bids on a day are placed one at a time under a lock on its sponsor_day row, so they cannot tie.
  (t) => [index("sponsor_bid_date_amount_idx").on(t.date, t.amountCents)],
);

// ---------------------------------------------------------------------------
// Admin: a sign-in of its own, apart from members' (Admin-SignIn board).
// Password plus an authenticator code; its own cookie and sessions, never a member session.
// ---------------------------------------------------------------------------

export const adminCredential = pgTable("admin_credential", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  // scrypt, as "scrypt$N$r$p$salt$hash" in base64url.
  passwordHash: text("password_hash").notNull(),
  // Base32 secret for the authenticator app (RFC 6238, 30-second steps, 6 digits).
  totpSecret: text("totp_secret").notNull(),
  // The last time step accepted, so a code cannot be used twice.
  totpLastStep: integer("totp_last_step").notNull().default(0),
  // Five wrong passwords or codes in a row lock the account for 15 minutes.
  failedTries: integer("failed_tries").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminSession = pgTable(
  "admin_session",
  {
    // SHA-256 of the cookie's token; the token itself is never stored.
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_session_user_idx").on(t.userId)],
);

// A one-time link to set up an admin password and authenticator (npm run admin:invite).
export const adminInvite = pgTable("admin_invite", {
  // SHA-256 of the link's token.
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  totpSecret: text("totp_secret").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Admin, Activity: everything done in Admin, by a person or by Claude.
export const adminActivity = pgTable(
  "admin_activity",
  {
    id: serial("id").primaryKey(),
    // Null when Claude did it.
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    byClaude: boolean("by_claude").notNull().default(false),
    what: text("what").notNull(),
    storyId: integer("story_id").references(() => story.id, { onDelete: "set null" }),
    runId: integer("run_id"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("admin_activity_at_idx").on(t.at)],
);

// ---------------------------------------------------------------------------
// Admin, Claude: the pipeline that reads sources and writes drafts.
// Claude can only read sources and write drafts. It cannot publish, delete or send email:
// the code decides what posts by itself, by the rules an editor sets.
// ---------------------------------------------------------------------------

export const CLAUDE_RUN_RESULT = ["running", "none", "posted", "editor", "failed"] as const;
export type ClaudeRunResult = (typeof CLAUDE_RUN_RESULT)[number];

export const claudeRun = pgTable("claude_run", {
  id: serial("id").primaryKey(),
  // Null when the schedule started it.
  startedBy: text("started_by").references(() => user.id, { onDelete: "set null" }),
  result: text("result").$type<ClaudeRunResult>().notNull().default("running"),
  summary: text("summary").notNull().default(""),
  sourcesRead: integer("sources_read").notNull().default(0),
  drafted: integer("drafted").notNull().default(0),
  posted: integer("posted").notNull().default(0),
  // Claude calls the run made (relevance, drafts, checks, rewrites), capped for each run.
  calls: integer("calls").notNull().default(0),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const SOURCE_KINDS = ["release", "security", "news", "event"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const claudeSource = pgTable("claude_source", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  // An RSS or Atom feed.
  url: text("url").notNull().unique(),
  kind: text("kind").$type<SourceKind>().notNull(),
  active: boolean("active").notNull().default(true),
  // "auto": may post by itself, only the drupal.org release and security feeds. "editor": every draft waits.
  handling: text("handling").$type<SourceHandling>().notNull().default("editor"),
  // The hosts an item's link may be on. Empty: the feed's own host. "*": any host (aggregators such as Planet).
  // The blocked publishers in the pipeline settings apply whatever this says.
  hosts: text("hosts").array().notNull().default(sql`'{}'::text[]`),
  // The topic its articles get (a subject slug). Null: the kind decides.
  topic: text("topic"),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Items already read, so a run never drafts the same thing twice.
export const claudeSeen = pgTable(
  "claude_seen",
  {
    sourceId: integer("source_id")
      .notNull()
      .references(() => claudeSource.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
    // From 9 Dec 2026 each item is judged once for relevance (src/lib/claude/relevance.ts) and drafted later.
    // Rows from before have no state.
    title: text("title"),
    link: text("link"),
    sourceDate: timestamp("source_date", { withTimezone: true }),
    // The feed's own text, kept until the item is drafted, so a waiting item does not depend on the feed.
    text: text("text"),
    mark: text("mark").$type<"article" | "skip">(),
    reason: text("reason"),
    state: text("state").$type<SeenState>(),
    attempts: integer("attempts").notNull().default(0),
    storyId: integer("story_id").references(() => story.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.sourceId, t.itemKey] }), index("claude_seen_state_idx").on(t.state, t.sourceDate)],
);

export const SEEN_STATES = ["waiting", "drafted", "skipped", "failed"] as const;
export type SeenState = (typeof SEEN_STATES)[number];

// Pipeline switches: paused, and which kinds post by themselves.
// blocked: publishers whose items are never drafted or cited, checked against every item's own link. None unless
// CLAUDE_BLOCKED_SOURCES or a saved setting names them (src/lib/claude/pipeline.ts).
export type PipelineSettings = { paused: boolean; posts: { release: boolean; security: boolean; event: boolean }; blocked: string[] };

export const claudeSetting = pgTable("claude_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ===========================================================================
// Member features (spec from the canvas boards, 5 Dec 2026).
// ===========================================================================
// ---------------------------------------------------------------------------
// Replies: the thread under every article, and each live session's thread
// (App-Thread, App-Welcome, App-Live, Today's Top insight and reply counts, Profile Replies tab, Desk First reply).
// ---------------------------------------------------------------------------

export const REPLY_STATUS = ["held", "published", "sent_back", "removed"] as const;
export type ReplyStatus = (typeof REPLY_STATUS)[number];

export const reply = pgTable(
  "reply",
  {
    id: serial("id").primaryKey(),
    // Exactly one of storyId and sessionId.
    storyId: integer("story_id").references(() => story.id, { onDelete: "cascade" }),
    sessionId: integer("session_id").references(() => eventSession.id, { onDelete: "cascade" }),
    // One level of nesting on the boards ("Reply" under a reply).
    parentId: integer("parent_id").references((): AnyPgColumn => reply.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    // A new member's first three replies start as "held" and wait for the Desk ("New member, 1 of 3 held for review").
    status: text("status").$type<ReplyStatus>().notNull().default("published"),
    // Desk: "Send back with a note", "Remove under rule 2". The poster is told the rule and can appeal.
    reviewNote: text("review_note"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    // Top insight, "Pinned by the editor". One per article.
    pinnedBy: text("pinned_by").references(() => user.id, { onDelete: "set null" }),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    // "On the record": an editor's pick, worth a fixed 15 Standing.
    onRecordBy: text("on_record_by").references(() => user.id, { onDelete: "set null" }),
    onRecordAt: timestamp("on_record_at", { withTimezone: true }),
    // AI triage for a held reply (MO-02): Claude's suggestion and reason. An editor still makes the call.
    triage: text("triage").$type<Triage>(),
    triageReason: text("triage_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("reply_one_thread", sql`num_nonnulls(${t.storyId}, ${t.sessionId}) = 1`),
    index("reply_story_idx").on(t.storyId, t.createdAt),
    index("reply_session_idx").on(t.sessionId, t.createdAt),
    index("reply_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("reply_top_insight_idx").on(t.storyId).where(sql`${t.pinnedAt} is not null`),
  ],
);

// The four rubric tags: "Helped me", "Backed up", "New to me", "Changed my view".
// The boards let a member press any of the four on the same reply; the key allows that.
// If the builder goes back to one tag per member per reply, make (replyId, userId) the key.
export const REPLY_TAGS = ["helped", "backed", "new", "changed"] as const;
export type ReplyTag = (typeof REPLY_TAGS)[number];

export const replyTag = pgTable(
  "reply_tag",
  {
    replyId: integer("reply_id")
      .notNull()
      .references(() => reply.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tag: text("tag").$type<ReplyTag>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.replyId, t.userId, t.tag] })],
);

// ---------------------------------------------------------------------------
// Asks (App-Asks; Today's "Open Asks"; the tour's step 4).
// ---------------------------------------------------------------------------

export const ask = pgTable(
  "ask",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    // "Details (optional)".
    body: text("body").notNull().default(""),
    // A topic subject. The composer's nine topics must each exist as a subject of kind "topic",
    // because the solution earns Standing in it ("earns 20 Standing in {topic}").
    topicId: integer("topic_id")
      .notNull()
      .references(() => subject.id),
    // Set by the asker only, once. Moves the question to Closed.
    solutionAnswerId: integer("solution_answer_id").references((): AnyPgColumn => askAnswer.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ask_created_idx").on(t.createdAt), index("ask_user_idx").on(t.userId)],
);

export const askAnswer = pgTable(
  "ask_answer",
  {
    id: serial("id").primaryKey(),
    askId: integer("ask_id")
      .notNull()
      .references(() => ask.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ask_answer_ask_idx").on(t.askId)],
);

// Upvote and Downvote: +1 or -1. Pressing the same arrow again deletes the row.
export const askVote = pgTable(
  "ask_vote",
  {
    askId: integer("ask_id")
      .notNull()
      .references(() => ask.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.askId, t.userId] }), check("ask_vote_value", sql`${t.value} in (-1, 1)`)],
);

export const answerVote = pgTable(
  "answer_vote",
  {
    answerId: integer("answer_id")
      .notNull()
      .references(() => askAnswer.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.answerId, t.userId] }), check("answer_vote_value", sql`${t.value} in (-1, 1)`)],
);

// "Save" / "Saved". Optional: no board lists saved questions yet.
export const askSave = pgTable(
  "ask_save",
  {
    askId: integer("ask_id")
      .notNull()
      .references(() => ask.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.askId, t.userId] })],
);

// ---------------------------------------------------------------------------
// Standing: every point has a receipt (App-Profile, Today's recap and Rising, Notifications, App-Share, weekly digest).
// No overall score: Standing is the sum per topic. Levels are computed from the sum (thresholds to decide).
// ---------------------------------------------------------------------------

export const RECEIPT_KINDS = ["tags", "on_the_record", "correction", "solution", "newcomer", "cited"] as const;
export type ReceiptKind = (typeof RECEIPT_KINDS)[number];

export const standingReceipt = pgTable(
  "standing_receipt",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    topicId: integer("topic_id")
      .notNull()
      .references(() => subject.id),
    kind: text("kind").$type<ReceiptKind>().notNull(),
    // Fixed: on_the_record 15, correction 20, solution 20, newcomer 5. Tags: weighted, rounded to whole points.
    points: integer("points").notNull(),
    // What earned it; one is set, by kind.
    replyId: integer("reply_id").references(() => reply.id, { onDelete: "set null" }),
    askId: integer("ask_id").references(() => ask.id, { onDelete: "set null" }),
    correctionId: integer("correction_id").references(() => correction.id, { onDelete: "set null" }),
    storyId: integer("story_id").references(() => story.id, { onDelete: "set null" }),
    newcomerId: text("newcomer_id").references(() => user.id, { onDelete: "set null" }),
    // Tag counts for "tags" receipts, e.g. { helped: 6, backed: 4, changed: 1 }.
    detail: jsonb("detail").$type<Partial<Record<ReplyTag, number>>>(),
    // "Why this counted." Written when the receipt is made, so it never changes later.
    why: text("why").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("standing_receipt_user_idx").on(t.userId, t.createdAt),
    // Rising in {topic}: points per member in a topic this week.
    index("standing_receipt_topic_idx").on(t.topicId, t.createdAt),
  ],
);

// App-Profile "Thank-you notes" tab and the "Thank-you notes 5" mark. No board shows where a note is written.
export const thankYouNote = pgTable(
  "thank_you_note",
  {
    id: serial("id").primaryKey(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    // Context line, e.g. "For the solution to her question in Asks".
    askId: integer("ask_id").references(() => ask.id, { onDelete: "set null" }),
    storyId: integer("story_id").references(() => story.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("thank_you_note_to_idx").on(t.toUserId, t.createdAt)],
);

// Today's top slot "Community Honours 2026" and the Honours badge on Profile.
export const honour = pgTable("honour", {
  id: serial("id").primaryKey(),
  year: integer("year").notNull(),
  // A person subject, so honourees who have not joined can still be named.
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subject.id, { onDelete: "cascade" }),
  // "Honoured for Accessibility".
  reason: text("reason").notNull(),
  announcedAt: timestamp("announced_at", { withTimezone: true }).notNull(),
});

// Today's top-slot card: "Close this card" and "Undo". Keys like "recap:2026-11", "recap:2026", "honours:2026".
export const dismissal = pgTable(
  "dismissal",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

// ---------------------------------------------------------------------------
// Checked roles: the green tick (every screen) and the Desk "Role check" queue.
// Tick title: "Role checked by an editor: {role}, against {checkedAgainst} on {decidedAt}".
// ---------------------------------------------------------------------------

export const roleCheck = pgTable(
  "role_check",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // "Maintainer, Drupal CMS".
    role: text("role").notNull(),
    // "the project's page on drupal.org".
    checkedAgainst: text("checked_against").notNull(),
    evidenceUrl: text("evidence_url"),
    status: text("status").$type<"pending" | "confirmed" | "declined">().notNull().default("pending"),
    // "Lukas Berger was told what would prove it."
    note: text("note"),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("role_check_user_idx").on(t.userId, t.status)],
);

// ---------------------------------------------------------------------------
// Notifications (App-Notifications; menu badge; the tour's step 5).
// Tabs: Security = "security"; Standing = "standing" and "recap"; Replies = "reply"; the rest show under All only.
// ---------------------------------------------------------------------------

export const NOTIFICATION_KINDS = ["security", "standing", "recap", "reply", "answer", "report_outcome", "thanks", "sponsor", "appeal"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const notification = pgTable(
  "notification",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<NotificationKind>().notNull(),
    // "+17 in Accessibility: 11 members tagged your reply".
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href"),
    // Extra parts some rows show: tag counts, the replier's name and role, a quoted reply.
    data: jsonb("data"),
    // One row per event per member, e.g. "sa:SA-CONTRIB-2026-041", "receipt:812".
    key: text("key").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notification_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("notification_key_idx").on(t.userId, t.key),
  ],
);

// ---------------------------------------------------------------------------
// Reports (Report this reply / insight / profile, Report a mistake, Report a problem with this answer,
// illegal-content reports from anyone; Desk "Reports" queue; "A reply you reported was removed").
// Reporters stay anonymous to the poster.
// ---------------------------------------------------------------------------

export const report = pgTable(
  "report",
  {
    id: serial("id").primaryKey(),
    // Null for a signed-out reporter ("with or without an account").
    reporterId: text("reporter_id").references(() => user.id, { onDelete: "set null" }),
    reporterEmail: text("reporter_email"),
    // What was reported; one is set.
    replyId: integer("reply_id").references(() => reply.id, { onDelete: "cascade" }),
    askId: integer("ask_id").references(() => ask.id, { onDelete: "cascade" }),
    askAnswerId: integer("ask_answer_id").references(() => askAnswer.id, { onDelete: "cascade" }),
    // A profile (person) or a company page.
    subjectId: integer("subject_id").references(() => subject.id, { onDelete: "cascade" }),
    archiveQuestionId: integer("archive_question_id").references(() => archiveQuestion.id, { onDelete: "cascade" }),
    // Anything else, such as a page reported as illegal content.
    url: text("url"),
    // "a personal attack".
    reason: text("reason").notNull(),
    status: text("status").$type<"open" | "removed" | "kept" | "fixed">().notNull().default("open"),
    // "Remove under rule 2".
    rule: integer("rule"),
    decisionNote: text("decision_note"),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // AI triage (MO-02): Claude's suggestion and reason, shown on the Desk. People make every decision.
    triage: text("triage").$type<Triage>(),
    triageReason: text("triage_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("report_open_idx").on(t.status, t.createdAt)],
);

export type Triage = "remove" | "keep" | "unsure";

// Appeals (MO-03): a member asks for a removal or a Standing decision to be looked at again by another editor.
export const appeal = pgTable(
  "appeal",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"removal" | "standing">().notNull(),
    // What is appealed; one is set.
    replyId: integer("reply_id").references(() => reply.id, { onDelete: "cascade" }),
    askId: integer("ask_id").references(() => ask.id, { onDelete: "cascade" }),
    askAnswerId: integer("ask_answer_id").references(() => askAnswer.id, { onDelete: "cascade" }),
    receiptId: integer("receipt_id").references(() => standingReceipt.id, { onDelete: "cascade" }),
    roleCheckId: integer("role_check_id").references(() => roleCheck.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    status: text("status").$type<"open" | "upheld" | "overturned">().notNull().default("open"),
    decisionNote: text("decision_note"),
    decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("appeal_open_idx").on(t.status, t.createdAt), index("appeal_user_idx").on(t.userId)],
);

// A private address for a member's own RSS feed of their follows (DS-03). Anyone with the link can read it,
// so it is long and random, and the member can make a new one, which stops the old.
export const feedToken = pgTable("feed_token", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Companies (App-Company, /companies/[slug]). One row per company subject.
// Verified (paid) adds About, links and Hiring; it never buys Standing, ranking or coverage.
// ---------------------------------------------------------------------------

export const company = pgTable("company", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id")
    .notNull()
    .unique()
    .references(() => subject.id, { onDelete: "cascade" }),
  // A confirmed work email on this domain puts a member in "People here".
  domain: text("domain"),
  city: text("city"),
  website: text("website"),
  // Verified only: "Written by Harbour Labs".
  about: text("about"),
  // Verified only: "Hiring: see open roles" opens the company's own careers page.
  careersUrl: text("careers_url"),
  // Null = Basic. "An editor checked the company's domain and registration on [date]."
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: text("verified_by").references(() => user.id, { onDelete: "set null" }),
});

// App-Profile unclaimed: "Is this you? Claim this profile", "Ask for it to be removed".
export const profileRequest = pgTable("profile_request", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subject.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"claim" | "remove">().notNull(),
  // A claim needs a signed-in member; a removal request may come from anyone.
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  email: text("email"),
  // "A check against your public accounts, done once."
  evidence: text("evidence"),
  status: text("status").$type<"open" | "done" | "declined">().notNull().default("open"),
  decidedBy: text("decided_by").references(() => user.id, { onDelete: "set null" }),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Live events (App-Live, Today's Live events tab, Email "From the rooms").
// Each event day gets a room; days come from startsOn..endsOn, so there is no day table.
// ---------------------------------------------------------------------------

export const event = pgTable("event", {
  id: serial("id").primaryKey(),
  // The event's follow target ("Follow [Drupal camp name]").
  subjectId: integer("subject_id")
    .notNull()
    .unique()
    .references(() => subject.id, { onDelete: "cascade" }),
  city: text("city"),
  online: boolean("online").notNull().default(false),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  endsOn: date("ends_on", { mode: "string" }).notNull(),
  // "Times are local." IANA zone, e.g. "Europe/Vienna".
  timeZone: text("time_zone").notNull(),
  // "Hosted by Aisha Rahman, Organiser, [DrupalCon name] · Run with the organisers' agreement".
  hostSubjectId: integer("host_subject_id").references(() => subject.id, { onDelete: "set null" }),
  hostRole: text("host_role"),
  // Roles in the room are checked "against the event's published programme".
  programmeUrl: text("programme_url"),
  // Set by an editor from the published programme. Null: "The room opens on the first morning, once the programme is published."
  roomsOpenedAt: timestamp("rooms_opened_at", { withTimezone: true }),
  roomsOpenedBy: text("rooms_opened_by").references(() => user.id, { onDelete: "set null" }),
});

export const eventSession = pgTable(
  "event_session",
  {
    id: serial("id").primaryKey(),
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    // "Auditorium", "Hall B".
    place: text("place"),
    topicId: integer("topic_id").references(() => subject.id, { onDelete: "set null" }),
    // A person subject when the speaker is one ("Speaker, this session", ticked); else a label ("[Mentor team]").
    speakerSubjectId: integer("speaker_subject_id").references(() => subject.id, { onDelete: "set null" }),
    speakerLabel: text("speaker_label"),
    // "Slides from Kwame Asante · Posted by the organiser · [24] slides".
    slidesUrl: text("slides_url"),
    slidesCount: integer("slides_count"),
    slidesPostedBy: text("slides_posted_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("event_session_event_idx").on(t.eventId, t.startsAt)],
);

// "Show that I'm here". Only people who choose to are listed; deleting the row takes the name off at once.
export const eventPresence = pgTable(
  "event_presence",
  {
    eventId: integer("event_id")
      .notNull()
      .references(() => event.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

// "Add a photo of a slide. For people at the session. Slides only, no photos of people."
export const slidePhoto = pgTable("slide_photo", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => eventSession.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  imageUrl: text("image_url").notNull(),
  imageAlt: text("image_alt").notNull(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Security alerts (Notifications, App-Email security alert, Desk "Posted itself").
// The post itself is a story of kind "Security advisory"; this holds what the alert shows.
// ---------------------------------------------------------------------------

export const securityAdvisory = pgTable("security_advisory", {
  storyId: integer("story_id")
    .primaryKey()
    .references(() => story.id, { onDelete: "cascade" }),
  // The project (subject of kind "module"); its followers get the alert.
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subject.id),
  // "SA-CONTRIB-2026-NNN".
  advisoryId: text("advisory_id").notNull().unique(),
  risk: text("risk").notNull(),
  affectedVersions: text("affected_versions").notNull(),
  fixedVersion: text("fixed_version").notNull(),
  url: text("url").notNull(),
  // When drupal.org published it ("at 13:54 UTC").
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  // When alerts went out ("Posted at 13:58 ... A security alert went to 312 members").
  alertsSentAt: timestamp("alerts_sent_at", { withTimezone: true }),
});

// App-Email: one morning edition per member per day, one digest per week, one alert per advisory.
export const emailSend = pgTable(
  "email_send",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"morning" | "weekly" | "security">().notNull(),
    // Edition date, digest week start, or advisory id.
    key: text("key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("email_send_key_idx").on(t.userId, t.kind, t.key)],
);
