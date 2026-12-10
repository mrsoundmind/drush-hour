// DS-03: a member's private feed of what they follow. The token is the only key, so the response is private,
// never indexed, and sends no referrer. "Make a new link" in Settings stops an old one at once.
import { connection } from "next/server";
import { SITE_TITLE, absUrl, followsFeedFor, followsFeedUrl, liveArticles, rssResponse, rssXml } from "@/lib/feeds";

export async function GET(_req: Request, ctx: RouteContext<"/feeds/follows/[token]">) {
  await connection();
  const { token } = await ctx.params;
  const feed = await followsFeedFor(token);
  if (!feed) {
    return new Response("This feed link is not in use. Make a new one in Settings.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex, nofollow", "cache-control": "no-store" },
    });
  }
  const items = await liveArticles({ subjectIds: feed.subjectIds, limit: 50 });
  const body = rssXml(
    {
      title: `Your follows · ${SITE_TITLE}`,
      link: absUrl("/"),
      selfUrl: followsFeedUrl(token),
      description: feed.subjectIds.length
        ? "Drush Hour articles about the topics, projects, people and events you follow. This link is private to you."
        : "You do not follow anything yet. Follow topics or projects on Drush Hour and their articles appear here.",
    },
    items,
  );
  return rssResponse(body, { private: true });
}
