// Article pictures. Saved under <app>/storage/uploads with a random name we chose, served by /media/[file].
// The type is read from the file's first bytes, never from its name, so only real JPEG, PNG and WebP files are kept.
import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db, schema } from "@/db";

export const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

// Only names this app generates: 32 hex characters and one extension. No slashes, no dots elsewhere.
// SVG is only ever the title cards Drush Hour draws itself (src/lib/claude/banner.ts); uploads are never SVG.
export const MEDIA_NAME = /^[a-f0-9]{32}\.(jpg|png|webp|svg)$/;
export const MEDIA_URL = /^\/media\/([a-f0-9]{32}\.(?:jpg|png|webp|svg))$/;

const TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
} as const;
type Ext = keyof typeof TYPES;
type UploadExt = Exclude<Ext, "svg">;

// A title card this app drew: an SVG with no scripts, event handlers or links.
function isOwnSvg(buf: Uint8Array): boolean {
  const text = Buffer.from(buf).toString("utf8");
  return (
    text.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') &&
    !/<script|\son[a-z]+=|href=|<foreignObject/i.test(text)
  );
}

export function sniffImage(buf: Uint8Array): UploadExt | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return "jpg";
  if (
    buf.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (b, i) => buf[i] === b,
    )
  )
    return "png";
  if (
    buf.length >= 12 &&
    ascii(buf, 0, 4) === "RIFF" &&
    ascii(buf, 8, 12) === "WEBP"
  )
    return "webp";
  return null;
}

function ascii(buf: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...buf.subarray(start, end));
}

export async function saveImage(
  buf: Uint8Array,
): Promise<{ url: string } | { error: string }> {
  if (buf.byteLength > IMAGE_MAX_BYTES)
    return { error: "The picture is over 5 MB. Choose a smaller one." };
  const ext = sniffImage(buf);
  if (!ext) return { error: "Choose a JPEG, PNG or WebP picture." };
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), buf, { flag: "wx" });
  return { url: `/media/${name}` };
}

export async function readMedia(
  name: string,
): Promise<{ data: Buffer; type: string } | null> {
  const m = MEDIA_NAME.exec(name);
  if (!m) return null;
  try {
    const data = await fs.readFile(path.join(UPLOAD_DIR, name));
    // Check the bytes again, so a file that was swapped on disk is not served under the wrong type.
    if (m[1] === "svg" ? !isOwnSvg(data) : sniffImage(data) !== m[1])
      return null;
    return { data, type: TYPES[m[1] as Ext] };
  } catch {
    return null;
  }
}

export async function mediaExists(url: string): Promise<boolean> {
  const m = MEDIA_URL.exec(url);
  if (!m) return false;
  try {
    return (await fs.stat(path.join(UPLOAD_DIR, m[1]))).isFile();
  } catch {
    return false;
  }
}

// Removes a picture once no article uses it. Best effort: a file left behind is swept later.
export async function deleteMediaIfUnused(
  url: string | null | undefined,
  exceptStoryId?: number,
) {
  const m = url ? MEDIA_URL.exec(url) : null;
  if (!m || !url) return;
  const users = await db
    .select({ id: schema.story.id })
    .from(schema.story)
    .where(
      exceptStoryId
        ? and(
            eq(schema.story.imageUrl, url),
            ne(schema.story.id, exceptStoryId),
          )
        : eq(schema.story.imageUrl, url),
    )
    .limit(1);
  if (users.length) return;
  await fs.rm(path.join(UPLOAD_DIR, m[1]), { force: true });
}

// Pictures picked on the Write form but never saved with an article. Kept a day, in case a form is still open.
export async function sweepUnusedMedia(olderThanMs = 24 * 3600_000) {
  let names: string[];
  try {
    names = await fs.readdir(UPLOAD_DIR);
  } catch {
    return;
  }
  // Article pictures, slide photos in live rooms that nobody has removed, and sponsors' logos share this folder.
  const [articles, slides, logos] = await Promise.all([
    db.select({ url: schema.story.imageUrl }).from(schema.story),
    db
      .select({ url: schema.slidePhoto.imageUrl })
      .from(schema.slidePhoto)
      .where(isNull(schema.slidePhoto.removedAt)),
    db.select({ url: schema.sponsorBid.logoUrl }).from(schema.sponsorBid),
  ]);
  const used = new Set(
    [...articles, ...slides, ...logos].flatMap((r) => (r.url ? [r.url] : [])),
  );
  const now = Date.now();
  for (const name of names) {
    if (!MEDIA_NAME.test(name) || used.has(`/media/${name}`)) continue;
    const file = path.join(UPLOAD_DIR, name);
    const stat = await fs.stat(file).catch(() => null);
    if (stat && now - stat.mtimeMs > olderThanMs)
      await fs.rm(file, { force: true });
  }
}
