// DS-03: the live articles about one subject (a topic, project, Drupal version, company, person or event).
import { connection } from "next/server";
import { SITE_TITLE, absUrl, liveArticles, rssResponse, rssXml, subjectBySlug, subjectFeedPath, subjectPage } from "@/lib/feeds";

export async function GET(_req: Request, ctx: RouteContext<"/topics/[slug]/rss.xml">) {
  await connection();
  const { slug } = await ctx.params;
  const s = await subjectBySlug(decodeURIComponent(slug).toLowerCase());
  if (!s) return new Response("No such topic.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const items = await liveArticles({ subjectIds: [s.id], limit: 50 });
  const body = rssXml(
    {
      title: `${s.name} · ${SITE_TITLE}`,
      link: subjectPage(s),
      selfUrl: absUrl(subjectFeedPath(s.slug)),
      description: `Drush Hour articles about ${s.name}, newest first.`,
    },
    items,
  );
  const res = rssResponse(body);
  // An unclaimed profile stays out of search engines (PR-02), and so does its feed.
  if (s.kind === "person" && !s.userId) res.headers.set("x-robots-tag", "noindex, nofollow");
  return res;
}
