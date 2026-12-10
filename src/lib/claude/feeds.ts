// Reading RSS and Atom feeds for the Claude pipeline. Plain parsing, no packages.
import "server-only";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { feedDate } from "./claimcheck-core";

export type FeedItem = { key: string; title: string; link: string; text: string; publishedAt: Date | null };

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

function isPrivate(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v6 = ip.toLowerCase();
  // An IPv4 address written as IPv6 (::ffff:10.0.0.1) gets the IPv4 check.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPrivate(mapped[1]);
  return v6 === "::1" || v6 === "::" || v6.startsWith("::ffff:") || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe8") || v6.startsWith("fe9") || v6.startsWith("fea") || v6.startsWith("feb");
}

// Only public http(s) addresses: a feed URL typed into Admin must not reach this computer's own network.
export async function checkPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Use an http or https address.");
  const addrs = await lookup(url.hostname, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivate(a.address))) throw new Error("That address is not on the public internet.");
  return url;
}

export async function fetchText(raw: string): Promise<string> {
  let url = await checkPublicUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "DrushHour/0.1 (feed reader)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await checkPublicUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (!res.ok) throw new Error(`${url.hostname} answered ${res.status}.`);
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) throw new Error("The feed is too large.");
    return new TextDecoder().decode(body);
  }
  throw new Error("Too many redirects.");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };

export function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

// Text from HTML: paragraphs and list items on lines of their own, everything else dropped.
export function plainText(html: string): string {
  return decode(
    decode(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|li|h\d|div|tr)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*/g, "\n")
    .trim();
}

function tag(block: string, name: string): string {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block);
  return m ? m[1].trim() : "";
}

export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const rss = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  for (const block of rss) {
    const link = decode(tag(block, "link"));
    const title = plainText(tag(block, "title"));
    const key = decode(tag(block, "guid")) || link || title;
    const date = tag(block, "pubDate") || tag(block, "dc:date");
    if (!title || !key) continue;
    items.push({ key, title, link, text: plainText(tag(block, "description") || tag(block, "content:encoded")).slice(0, 6000), publishedAt: feedDate(date) });
  }
  if (items.length > 0) return items;
  for (const block of xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? []) {
    const link = /<link[^>]*href="([^"]+)"/i.exec(block)?.[1] ?? "";
    const title = plainText(tag(block, "title"));
    const key = decode(tag(block, "id")) || link || title;
    // An Atom entry's first publication, not its last edit: a GitHub release edited later keeps its release date.
    const date = tag(block, "published") || tag(block, "updated");
    if (!title || !key) continue;
    items.push({ key, title, link: decode(link), text: plainText(tag(block, "content") || tag(block, "summary")).slice(0, 6000), publishedAt: feedDate(date) });
  }
  return items;
}
