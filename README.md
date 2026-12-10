# Drush Hour

Drush Hour is a Drupal news service for people who build and run Drupal sites. Instead of a feed that never ends,
it puts together one finite edition a day, picked by editors and ordered by what you follow. It answers search
questions with numbered citations to the articles they come from. Members reply under every article and earn
Standing for replies that help, and one sponsored line a day is sold by open auction.

Editors work in a separate Admin area. Claude can draft articles from Drupal and related feeds and check the
claims in each draft against the source. Most drafts wait for an editor. Only drupal.org core releases and security advisories can
publish themselves, and only when every claim is backed (see [What happens by itself](#what-happens-by-itself)).

This repository is a working local build of the hosted service, not yet a public site: there is no payment provider
or production email yet (see [Not done yet](#not-done-yet)). After setup it opens with sample data: every sample
article is labelled "Sample data", and any detail nobody has confirmed sits in [square brackets].

The brochure gives the short version: [docs/brochure/drush-hour-brochure.pdf](docs/brochure/drush-hour-brochure.pdf).

## Contents

- [What it does](#what-it-does)
- [What happens by itself](#what-happens-by-itself)
- [Run it on your computer](#run-it-on-your-computer)
- [Sign in](#sign-in)
- [Claude (optional)](#claude-optional)
- [Settings](#settings)
- [Scripts](#scripts)
- [Checks and tests](#checks-and-tests)
- [How the code is laid out](#how-the-code-is-laid-out)
- [Not done yet](#not-done-yet)
- [Licence](#licence)

## What it does

### For readers and members

- **Today.** One edition a day, put together by 07:00 UTC. Editors choose the order. A signed-in member sees the
  articles about what they follow first. The edition ends: there is no endless scroll.
- **Follows.** Follow Drupal modules, Drupal versions, topics, companies, people and events. What you follow decides
  what comes first in Today and in the morning email.
- **Articles and replies.** Every article has a thread under it. A new member's first three replies wait for an
  editor. People can ask an editor to check their job role (for example "Contributor, Drupal core
  accessibility"), which adds a tick beside their name. Editors can pin a Top insight and
  mark a reply "On the record".
- **Standing.** Members tag useful replies with "Helped me", "Backed up", "New to me" or "Changed my view". Tags
  earn the reply's author Standing in that topic, with a receipt for every point. Each profile has a Standing card
  to share, and Rising lists who gained the most this week.
- **Search.** A question the articles cover gets an answer with numbered citations. Without Claude, Search quotes
  the matching articles instead of writing an answer.
- **Asks.** Questions to the community, with answers and a marked solution.
- **Live.** A room for each event day, with a thread for every session.
- **Forecasts.** Every published forecast, with how sure it was and how it turned out.
- **Notifications and email.** Replies, Standing, security alerts and sponsor news in one list. A morning edition
  email and a weekly digest, each with a one-click unsubscribe.
- **Feeds.** RSS (`/rss.xml`), JSON Feed (`/feed.json`), a private feed of your follows, and `/llms.txt`.
- **Rules and appeals.** Numbered community rules, a report form for anything on the site, and an appeal for any
  decision.

### The sponsored line

One sponsored line a day sits at the top of Today. Members bid in an open auction that updates live for everyone
who has it open. Bids rise in whole dollars, and the highest bid at 00:00 UTC runs for that whole day. Editors
can reject a bid or take a running line down, giving a reason, and the next highest bidder's line runs in its place.
Nobody approves the winner first. Drush Hour counts views and clicks itself,
with no cookies or trackers. On a day nobody won, the spot says so and invites a bid for the next day.

### Admin, for editors

Admin has its own sign-in, apart from the member one: a password, then a 6-digit code from an authenticator app.

- **Desk.** One queue of everything that needs an editor, most urgent first, with tomorrow's edition, the sponsored
  lines (which editors can reject or take down) and the searches that found no answer.
- **Articles.** Every article, with Edit, Unpublish and Delete.
- **Write.** A new article, with writing help from Claude beside the form.
- **Upload.** A Word, Markdown, text or HTML file, or a link, becomes a draft.
- **Claude.** Every 15 minutes, when Claude is on, it reads new posts from 19 sources and decides which deserve an
  article. It drafts each one and checks the claims in it against the source. drupal.org core releases and security
  advisories can publish themselves (see [What happens by itself](#what-happens-by-itself)); the rest wait as
  "Waiting for an editor". Editors can pause the scheduled runs at any time.
- **Bin.** Deleted articles stay hidden and can be restored for 30 days. After that, they go for good the next time
  an editor opens the Bin.
- **Activity.** A log of everything done in Admin, by a person or by Claude.

### What happens by itself

While the server runs, a schedule does this without anyone on the desk:

| When | What happens |
| --- | --- |
| Every 15 minutes, when Claude is on | Claude reads new posts from 19 sources: drupal.org releases and security advisories, Drupal Planet, PHP, Symfony, W3C and others. drupal.org core releases and security advisories are always written up; for the rest, Claude decides which deserve an article. It drafts at most 2 per run and checks every claim. An article publishes itself only when its source is drupal.org core releases or security advisories, that kind (release or security) is switched on in Admin > Claude, and every claim in it is backed by a passage found in the source. Everything else, forecasts included, waits for an editor, at most 12 new drafts a day. |
| When a security article goes live | Members who follow the affected project get an alert at once in the app, and by email if they turned alert emails on. An advisory more than 2 days old when Drush Hour first sees it does not alert. |
| 06:30 UTC | If no editor has published today's edition, Drush Hour puts one together from articles published in the last 72 hours that no earlier edition used, security first. If there are none, the last edition stays up. |
| 07:00 UTC | The morning edition email goes out. On Saturdays at 08:00 UTC, the weekly digest. |
| 00:00 UTC | Bidding for the day closes, and the highest bid's line goes up on Today. |

Each time is when a job falls due. The server checks every 15 minutes, counted from when it started, so a job runs
up to 15 minutes after its time. Bidding itself closes at exactly 00:00 UTC: a bid placed after that is refused.

## Run it on your computer

You need:

- Node.js 22 and npm
- PostgreSQL 16, running on this computer (`createdb` and `psql` on your path)
- Git

```bash
git clone https://github.com/mrsoundmind/drush-hour.git
cd drush-hour
npm install
createdb drush_hour_dev
cp .env.example .env.local
```

Open `.env.local` and check these three lines. Only the secret starts empty: generate one with
`openssl rand -base64 32`.

```bash
DATABASE_URL=postgres://localhost:5432/drush_hour_dev
BETTER_AUTH_SECRET=<the long random string>
BETTER_AUTH_URL=http://localhost:3071
```

If your Postgres needs a user name and password, put them in the address:
`postgres://user:password@localhost:5432/drush_hour_dev`.

Then create the tables, add the sample data and start the server:

```bash
npm run db:reset    # creates the tables, then adds the sample data
npm run dev         # http://localhost:3071
```

Open http://localhost:3071. Claude stays off until you turn it on: see [Claude (optional)](#claude-optional).

## Sign in

### As a member

Sign-in is by email link. In development nothing is emailed: ask for a link at `/sign-in`, then open it from
`/dev/mail`, which shows every email the app would have sent.

On your own computer, the sign-in page also has **Use a test account**, with three one-click accounts:

| Account | What it is for |
| --- | --- |
| Test member | An ordinary member. It starts empty and keeps what you do with it between sign-ins. |
| New member (test) | Made again on every sign-in, so you see the welcome screens each time. |
| Full demo (test) | Made again on every sign-in, already following topics, people and companies, with its own replies, the answers to them, notifications and a bid in the open auction. |

The sample data also has these accounts, opened by email link:

| Email | Shows |
| --- | --- |
| `priya@example.com` | A member with follows: Today ordered by what she follows |
| `leah@example.com` | A member with no follows: the first visit |
| `harbour@example.com`, `brightfield@example.com`, `northgate@example.com` | Sample sponsors with bids |

Test accounts and the dev mailbox only appear in development, and only when no email provider is set. They refuse
any request whose address is not `localhost`, `127.0.0.1` or `[::1]`, so a tunnel to the dev server cannot use them.
Do not put the dev server behind a proxy that rewrites the address to `localhost`.

### Admin

Open http://localhost:3071/admin/sign-in.

- **Quickest:** under the sign-in form, **Use a test account** has a **Test editor** that opens Admin in one click,
  without the password and the code. It only works on this computer, in development.
- **Your own staff account:** run

  ```bash
  npm run admin:invite -- you@example.com "Your name"
  ```

  and open the link it prints (it also appears at `/dev/mail`). Add the key it shows to an authenticator app,
  choose a password and enter the code. After that, sign in at `/admin/sign-in` with your email, password and code.
  A session ends after 30 minutes without activity.

## Claude (optional)

Drush Hour uses Claude to write search answers, draft articles in Admin and help in Write. It also suggests a
decision on each held reply and report (remove, keep or unsure); an editor makes every decision. Everything else works without it.

A fresh copy has Claude off: `.env.example` sets `CLAUDE_VIA=off`. To turn it on, set `CLAUDE_VIA` in `.env.local`:

| `CLAUDE_VIA` | Uses |
| --- | --- |
| `cli` | Your own Claude Code login on this computer. |
| `api` | An Anthropic API key in `ANTHROPIC_API_KEY`. Needed for any site other people use. |
| `off` | No model. Search quotes articles instead of writing answers, and the Admin pipeline does nothing. |

If `CLAUDE_VIA` is left out altogether, development uses `cli` when Claude Code is installed, otherwise `api` when a
key is set, otherwise `off`.

Once Claude is on, the pipeline runs a minute after the server starts and then every 15 minutes, using your Claude
plan or your API key: at most 11 Claude calls a run. To stop it, pause the pipeline in Admin > Claude, or set
`CLAUDE_VIA=off` again.

## Settings

Settings go in `.env.local`. `.env.example` has the common ones; add any other row below by hand. Only the first
three are needed.

| Name | Needed | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | The Postgres database, for example `postgres://localhost:5432/drush_hour_dev`. |
| `BETTER_AUTH_SECRET` | Yes | A long random string that signs sessions. `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Yes | The address the site runs at, `http://localhost:3071` on your computer. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | No | Turns on "Sign in with GitHub". Without them the button is hidden. |
| `CLAUDE_VIA` | No | `cli`, `api` or `off` (the value in `.env.example`). See [Claude (optional)](#claude-optional). |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | No | For `CLAUDE_VIA=api`. |
| `CLAUDE_SCHEDULE` | No | `off` stops the whole 15-minute schedule: the Claude pipeline, the automatic edition, the emails and the auction close. Use it only if you want none of them. |
| `CLAUDE_BLOCKED_SOURCES` | No | Hosts whose items Claude never drafts or cites, separated by commas, for example `example.com,example.org`. A host also covers its subdomains. None by default. |
| `CLAUDE_BIN`, `CLAUDE_CLI_MODEL` | No | For `CLAUDE_VIA=cli`: where the `claude` program is, if it is not on your path, and the model it uses. |
| `RESEND_API_KEY`, `EMAIL_FROM_DOMAIN` | No | Sends real email through Resend from a verified domain. Without a key, development keeps every email at `/dev/mail`. Setting a key also turns off the test accounts. |
| `SITE_URL` | No | The public address used in feeds and emails, if it differs from `BETTER_AUTH_URL`. |
| `TEST_DATABASE_URL` | No | The database the end-to-end tests use. Default `postgres://localhost:5432/drush_hour_test`. |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | The development server on port 3071. |
| `npm run build`, `npm start` | A production build, then the server on port 3071. |
| `npm run db:migrate` | Creates or updates the tables. |
| `npm run db:seed` | Wipes the app data and adds the sample data again, dated from today. It refuses a database that has real articles. |
| `npm run db:reset` | `db:migrate`, then `db:seed`. |
| `npm run admin:invite -- <email> "<name>"` | A one-time link for a staff member to set up their Admin sign-in. |
| `npm run claude:run` | One run of the Claude pipeline, the same as the schedule. |
| `npm run claude:recheck -- --all` | Checks the real articles again, claim by claim. A dry run unless you add `--apply`. |
| `npm run claude:relevance-check` | Compares Claude's choice of what deserves an article with marks made by hand. It needs your own hand-marked set of feed items in `scripts/relevance-set/`, which is not in this repository. |
| `npm run db:remove-samples` | Takes the sample data out of a database that now has real articles. A dry run unless you add `-- --apply`. |

## Checks and tests

```bash
npm run typecheck
npm run lint
npm test             # the claim-check unit tests
npm run test:e2e     # end-to-end tests in a browser
```

The end-to-end tests use their own database and server, so they never touch your development data. Before the
first run:

```bash
createdb drush_hour_test
npx playwright install chromium
```

`npm run test:e2e` then migrates and reseeds `drush_hour_test` and starts a server on port 3072.

## How the code is laid out

| Path | What is in it |
| --- | --- |
| `src/app/(site)` | The member site: Today, articles, Search, Asks, Live, profiles, Settings and the rest. |
| `src/app/admin` | Admin: Desk, Articles, Write, Upload, Claude, Bin, Activity and the staff sign-in. |
| `src/app/api` | The auction's live feed, sign-in, the test accounts and the 15-minute jobs. |
| `src/components` | The interface pieces, shared by both. |
| `src/lib` | What the pages use: editions, follows, threads, Standing, the auction, moderation, email and Claude. |
| `src/instrumentation.ts` | Starts the 15-minute schedule when the server starts. |
| `src/db/schema.ts` | Every table, with a note on what each one is for. |
| `drizzle/` | Database migrations. |
| `scripts/` | Sample data, Admin invites and the Claude scripts. |
| `e2e/` | Playwright end-to-end tests. |
| `docs/brochure/` | The two-page brochure, as a PDF. |

Built with Next.js 16 (App Router, Cache Components), React 19, PostgreSQL with Drizzle ORM, Better Auth, Tailwind
CSS 4 and Playwright.

## Not done yet

- **Email provider for production.** Sign-in links and editions need one: [email provider to choose]. Resend is
  wired in but not chosen.
- **Payment provider for the sponsored line.** [Stripe with Stripe Tax, or Paddle, to choose]. Winning bids are
  recorded, not charged. The app tells winners an invoice will follow, but none is sent yet.
- **Passkeys for Admin.** Not built yet; Admin uses a password and an authenticator code.
- **Production hosting.** This repository is set up and tested for running on your own computer.

## Licence

MIT. See [LICENSE](LICENSE).
