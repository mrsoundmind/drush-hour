// DS-03: every live article, newest first, as RSS 2.0.
import { connection } from "next/server";
import { SITE_DESCRIPTION, SITE_TITLE, absUrl, liveArticles, rssResponse, rssXml } from "@/lib/feeds";

export async function GET() {
  await connection();
  const items = await liveArticles({ limit: 50 });
  return rssResponse(rssXml({ title: SITE_TITLE, link: absUrl("/"), selfUrl: absUrl("/rss.xml"), description: SITE_DESCRIPTION }, items));
}
