// The source page an article is checked against: the page the feed item points to, read safely, or the feed's
// own text when the page cannot or should not be read.
//
// - https only, through safeFetch: every address checked at connection time, 2 MB at most, 15 seconds,
//   no redirect to another website, HTML only, and a user agent that names Drush Hour.
// - robots.txt is read once a day for each website. If it forbids the page, the feed text is used. A missing
//   robots.txt allows the page; a site that errors on robots.txt does not.
// - drupal.org item pages are never read: drupal.org answers scripted requests with a JavaScript check page that is
//   long enough to look like an article (seen on 8 Dec 2026). Its items always use the feed text.
// - The text kept is the page's <article> or <main> text (htmlToBody), up to SOURCE_CHARS. Under MIN_PAGE_CHARS,
//   the feed text is used instead.
// The stored text lives only as long as the article, and the site only ever shows short passages of it.
import "server-only";
import { decodeText, safeFetch } from "@/lib/admin/safe-fetch";
import { htmlTitle, htmlToBody } from "@/lib/admin/text-from";
import { MIN_PAGE_CHARS, robotsAllows, SOURCE_CHARS } from "./claimcheck-core";

export const USER_AGENT = "DrushHour/1.0 (Drupal news; checks articles against their sources)";
const PAGE_TIMEOUT_MS = 15_000;
const ROBOTS_TTL_MS = 24 * 3_600_000;

export type SourceText = {
  text: string;
  kind: "page" | "feed";
  title: string;
  site: string;
  // Why the page was not used, when kind is "feed".
  note?: string;
};

const robotsCache = (globalThis as unknown as { drushRobots?: Map<string, { at: number; body: string | null }> }).drushRobots ??
  ((globalThis as unknown as { drushRobots: Map<string, { at: number; body: string | null }> }).drushRobots = new Map());

// The robots.txt text, "" when the site has none, or null when the site errored (then nothing is read).
async function robotsFor(origin: string): Promise<string | null> {
  const hit = robotsCache.get(origin);
  if (hit && Date.now() - hit.at < ROBOTS_TTL_MS) return hit.body;
  let body: string | null;
  try {
    const res = await safeFetch(`${origin}/robots.txt`, { userAgent: USER_AGENT, timeoutMs: 10_000, maxBytes: 512 * 1024, accept: "text/plain,*/*;q=0.1" });
    body = decodeText(res.body, res.contentType);
    // Some sites answer a missing robots.txt with their home page.
    if (/<html[\s>]/i.test(body.slice(0, 2000))) body = "";
  } catch (error) {
    const msg = (error as Error).message;
    body = /error 404|error 410/.test(msg) ? "" : null;
  }
  robotsCache.set(origin, { at: Date.now(), body });
  return body;
}

export const siteName = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const isDrupalOrg = (host: string) => /(^|\.)drupal\.org$/i.test(host);

// The text to check an article against. Never throws: anything that goes wrong falls back to the feed text.
// Every source text starts with a short header: the title, the site and date, and the link. Facts a feed keeps in
// its fields (an advisory's number, a release date, where the details are) can then be quoted exactly like the rest.
export function withHeader(t: { title: string; site: string; date?: Date | null; link: string }, body: string): string {
  const when = t.date ? `, ${t.date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}` : "";
  return `${t.title}\n\n${t.site}${when}\n${t.link}\n\n${body}`.slice(0, SOURCE_CHARS);
}

export async function sourceText(link: string, feed: { title: string; text: string; date?: Date | null }): Promise<SourceText> {
  const site = siteName(link);
  const fallback = (note: string): SourceText => ({ text: withHeader({ title: feed.title, site, date: feed.date, link }, feed.text), kind: "feed", title: feed.title, site, note });
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return fallback("The item has no working link.");
  }
  if (u.protocol !== "https:") return fallback("The link does not use https.");
  if (isDrupalOrg(u.hostname)) return fallback("drupal.org pages are checked against the feed text.");
  const robots = await robotsFor(u.origin);
  if (robots === null) return fallback("The site's robots.txt could not be read.");
  if (!robotsAllows(robots, `${u.pathname}${u.search}`)) return fallback("The site's robots.txt asks us not to read the page.");
  try {
    const res = await safeFetch(u.toString(), {
      userAgent: USER_AGENT,
      timeoutMs: PAGE_TIMEOUT_MS,
      sameHost: true,
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    });
    if (!/text\/html|application\/xhtml/i.test(res.contentType)) return fallback("The link is not a web page.");
    const html = decodeText(res.body, res.contentType);
    const text = htmlToBody(html).slice(0, SOURCE_CHARS);
    if (text.length < MIN_PAGE_CHARS) return fallback("The page had too little text.");
    const title = htmlTitle(html) || feed.title;
    return { text: withHeader({ title, site, date: feed.date, link }, text), kind: "page", title, site };
  } catch (error) {
    return fallback((error as Error).message.slice(0, 200));
  }
}
