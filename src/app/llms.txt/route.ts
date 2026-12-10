// DS-02: what Drush Hour is, for AI assistants (https://llmstxt.org), with the feeds to read and cite.
import { connection } from "next/server";
import { SITE_DESCRIPTION, absUrl, liveArticles } from "@/lib/feeds";

const line = (s: string) => s.replace(/\s+/g, " ").trim();

export async function GET() {
  await connection();
  const latest = await liveArticles({ limit: 20 });
  const body = [
    "# Drush Hour",
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "Drush Hour is a news site and community for people who build with Drupal. Editors pick a daily edition at 07:00 UTC; members follow topics, projects, Drupal versions, companies, people and events, reply under articles, and ask questions in Asks.",
    "",
    "How to cite Drush Hour:",
    "- Cite an article by its URL (https, /articles/<slug>). The link does not change once an article has been public.",
    "- Every article lists its sources. In the JSON Feed they are in each item's `_drush_hour.sources`.",
    "- Corrections are added to the article and listed, never silently edited away. Check `_drush_hour.corrections` before quoting.",
    "- Articles marked AI-drafted were written by an AI model from the sources and are labelled on the page; some are checked by an editor (`checked_by_editor`).",
    "- Square brackets, such as [Camp name], mark a detail that is not confirmed yet. Do not present it as fact.",
    "- Items marked as sample data are examples, not news.",
    "",
    "## Feeds",
    "",
    `- [All articles, RSS 2.0](${absUrl("/rss.xml")}): every live article, newest first, with the full text and sources.`,
    `- [All articles, JSON Feed 1.1](${absUrl("/feed.json")}): the same, with sources and corrections as structured fields.`,
    `- [One subject, RSS 2.0](${absUrl("/topics/security/rss.xml")}): replace \`security\` with any topic, project, version, company, person or event slug, for example \`drupal-11\` or \`webform\`.`,
    `- [Sitemap](${absUrl("/sitemap.xml")}): every public page.`,
    "",
    "## Latest articles",
    "",
    ...(latest.length
      ? latest.map((a) => `- [${line(a.title)}](${a.url}): ${line(a.summary)}${a.isSample ? " (Sample data.)" : ""}`)
      : ["- Nothing is published yet."]),
    "",
    "## Optional",
    "",
    `- [Today's edition](${absUrl("/")}): the daily edition, picked by editors.`,
    `- [Asks](${absUrl("/asks")}): questions from members and their answers.`,
    `- [Live events](${absUrl("/live")}): rooms for Drupal events, one per event day.`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
