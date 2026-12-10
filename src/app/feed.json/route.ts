// DS-02: JSON Feed 1.1 of every live article, with its sources and corrections, for readers and AI assistants.
import { connection } from "next/server";
import { jsonFeed, liveArticles } from "@/lib/feeds";

export async function GET() {
  await connection();
  const items = await liveArticles({ limit: 50 });
  return new Response(JSON.stringify(jsonFeed(items), null, 2), {
    headers: { "content-type": "application/feed+json; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
