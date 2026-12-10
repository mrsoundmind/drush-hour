// Saves Drush Hour's own picture cards (src/lib/claude/card-svg.ts) with the other article pictures, under a random name.
import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { UPLOAD_DIR } from "@/lib/admin/uploads";
import { bannerAlt, bannerSvg, topicCardAlt, topicCardSvg } from "./card-svg";

export { bannerSvg, topicCardSvg };

async function saveSvg(svg: string): Promise<string> {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.svg`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), svg, { flag: "wx" });
  return `/media/${name}`;
}

export async function saveBanner(input: {
  kind: string;
  headline: string;
  source: string;
}): Promise<{ url: string; alt: string }> {
  return {
    url: await saveSvg(bannerSvg(input)),
    alt: bannerAlt(input.kind, input.headline),
  };
}

export async function saveTopicCard(
  topic: string,
): Promise<{ url: string; alt: string }> {
  return { url: await saveSvg(topicCardSvg(topic)), alt: topicCardAlt(topic) };
}
