// Reads a web page an editor pasted, without letting the link reach this computer or its network.
//
// http and https only, no user:password in the link. Every host is looked up with dns.lookup and refused
// when any address is loopback, private, link-local (cloud metadata lives there) or otherwise not public.
// The same check runs inside the connection's own lookup, so the address we checked is the one we connect
// to (no DNS rebinding), and again after each redirect. At most 3 redirects, 10 seconds and 2 MB in all,
// unless the caller asks for other limits (the Claude pipeline's source pages: 15 seconds, same site only).
import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";

export const FETCH_MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

export class FetchRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FetchRefused";
  }
}

const blocked = new net.BlockList();
for (const [addr, bits] of [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, including 169.254.169.254 cloud metadata
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved and broadcast
] as const) {
  blocked.addSubnet(addr, bits, "ipv4");
}
// IPv4-mapped IPv6 (::ffff:a.b.c.d) needs no rule of its own: BlockList checks it against the IPv4 rules above.
// (A rule for ::ffff:0:0/96 would block every IPv4 address, because BlockList maps them the other way too.)
for (const [addr, bits] of [
  ["::", 128], // unspecified
  ["::1", 128], // loopback
  ["64:ff9b::", 96], // NAT64, can reach private IPv4
  ["100::", 64], // discard
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4, can embed private IPv4
  ["fc00::", 7], // unique local, including fd00:ec2::254 metadata
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const) {
  blocked.addSubnet(addr, bits, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 0) return false;
  return !blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

const PRIVATE = "That link points to a private or local address, so it was not read.";

function checkUrl(raw: string | URL): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new FetchRefused("That is not a link. Paste a link that starts with https://");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new FetchRefused("Only http and https links can be read.");
  if (u.username || u.password) throw new FetchRefused("Remove the user name and password from the link.");
  if (!u.hostname) throw new FetchRefused("That link has no website in it.");
  return u;
}

function bareHost(u: URL) {
  return u.hostname.replace(/^\[|\]$/g, "");
}

type Found = { address: string; family: number }[];

function lookupAll(host: string): Promise<Found> {
  return new Promise((resolve, reject) => {
    dns.lookup(host, { all: true, verbatim: true }, (err, addresses) => {
      if (err) reject(new FetchRefused("Could not find that website. Check the link."));
      else resolve(addresses);
    });
  });
}

// The check before each request: an IP in the link itself, or every address the name resolves to.
async function assertPublicHost(u: URL) {
  const host = bareHost(u);
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw new FetchRefused(PRIVATE);
    return;
  }
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new FetchRefused(PRIVATE);
  const found = await lookupAll(host);
  if (!found.length || found.some((a) => !isPublicAddress(a.address))) throw new FetchRefused(PRIVATE);
}

// The same check inside the socket's own lookup, so the connection only ever goes to a checked address.
const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, verbatim: true, family: options.family }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new FetchRefused(PRIVATE), { code: "EPRIVATE" }), "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: Found) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export type Fetched = { url: string; contentType: string; body: Buffer };

type GetOptions = { maxBytes: number; userAgent: string; accept: string };

function getOnce(u: URL, signal: AbortSignal, o: GetOptions): Promise<{ status: number; location?: string; contentType: string; body?: Buffer }> {
  const maxBytes = o.maxBytes;
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        lookup: guardedLookup,
        signal,
        headers: {
          "user-agent": o.userAgent,
          accept: o.accept,
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] ?? "");
        if ([301, 302, 303, 307, 308].includes(status)) {
          res.resume();
          resolve({ status, location: res.headers.location, contentType });
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          resolve({ status, contentType });
          return;
        }
        const declared = Number(res.headers["content-length"]);
        if (Number.isFinite(declared) && declared > maxBytes) {
          res.destroy();
          reject(new FetchRefused("The page is over 2 MB, so it was not read."));
          return;
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        let stream: Readable = res;
        if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy();
            stream.destroy();
            reject(new FetchRefused("The page is over 2 MB, so it was not read."));
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () => resolve({ status, contentType, body: Buffer.concat(chunks) }));
        stream.on("error", (e) => reject(e));
      },
    );
    req.on("error", (e: NodeJS.ErrnoException) => {
      if (e instanceof FetchRefused) return reject(e);
      if (e.name === "AbortError") return reject(new FetchRefused("The page took too long to answer."));
      if (e.code === "ENOTFOUND" || e.code === "EAI_AGAIN") return reject(new FetchRefused("Could not find that website. Check the link."));
      reject(new FetchRefused("Could not read that page. Check the link and try again."));
    });
    req.end();
  });
}

const sameSite = (a: string, b: string) => a.toLowerCase().replace(/^www\./, "") === b.toLowerCase().replace(/^www\./, "");

export type SafeFetchOptions = {
  maxBytes?: number;
  timeoutMs?: number;
  // Who is asking, in the request's user agent. The Claude pipeline names Drush Hour (source-page.ts).
  userAgent?: string;
  accept?: string;
  // Refuse a redirect to another website (www. and the bare name count as the same site).
  sameHost?: boolean;
};

export async function safeFetch(raw: string, opts: SafeFetchOptions = {}): Promise<Fetched> {
  const get: GetOptions = {
    maxBytes: opts.maxBytes ?? FETCH_MAX_BYTES,
    userAgent: opts.userAgent ?? "DrushHourAdmin/1.0 (reads a link an editor pasted)",
    accept: opts.accept ?? "text/html,application/xhtml+xml,text/plain;q=0.9,text/markdown;q=0.9,*/*;q=0.1",
  };
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let u = checkUrl(raw);
    const firstHost = bareHost(u);
    for (let hop = 0; ; hop++) {
      await assertPublicHost(u);
      const res = await getOnce(u, controller.signal, get);
      if (res.location !== undefined) {
        if (hop >= MAX_REDIRECTS) throw new FetchRefused("The link redirects too many times, so it was not read.");
        u = checkUrl(new URL(res.location, u));
        if (opts.sameHost && !sameSite(bareHost(u), firstHost)) throw new FetchRefused("The page redirects to another website, so it was not read.");
        continue;
      }
      if (!res.body) throw new FetchRefused(`The page answered with error ${res.status}.`);
      return { url: u.toString(), contentType: res.contentType, body: res.body };
    }
  } catch (e) {
    if (controller.signal.aborted) throw new FetchRefused(`The page took more than ${Math.round(timeoutMs / 1000)} seconds to answer.`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Text from the bytes, in the charset the page declared, or UTF-8.
export function decodeText(body: Buffer, contentType: string): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}
