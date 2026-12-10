// Reads the text of a Word .docx without extra packages: a small zip reader (node:zlib) for
// word/document.xml, then paragraphs from <w:p>, text from <w:t>, and subheads from Heading styles.
import { inflateRawSync } from "node:zlib";
import { decodeEntities } from "./text-from";

export class DocxError extends Error {
  constructor(message = "That Word file could not be read. Save it again as .docx and try once more.") {
    super(message);
    this.name = "DocxError";
  }
}

// A zip bomb guard: document.xml is never this large for a 2 MB upload of real text.
const MAX_XML_BYTES = 30 * 1024 * 1024;

function zipEntry(buf: Buffer, wanted: string): Buffer {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw new DocxError();
  // End of central directory: in the last 64 KB, after any comment.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new DocxError();
  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff || cdOffset >= buf.length) throw new DocxError();

  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new DocxError();
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name !== wanted) continue;

    if (flags & 0x1) throw new DocxError("That Word file is protected with a password. Remove the password and upload it again.");
    if (size > MAX_XML_BYTES) throw new DocxError();
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new DocxError();
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const end = start + compSize;
    if (end > buf.length) throw new DocxError();
    const data = buf.subarray(start, end);
    if (method === 0) return data;
    if (method === 8) {
      try {
        return inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES });
      } catch {
        throw new DocxError();
      }
    }
    throw new DocxError();
  }
  throw new DocxError("That file is not a Word document. Choose a .docx file.");
}

export function docxToBody(buf: Buffer): string {
  const xml = zipEntry(buf, "word/document.xml").toString("utf8");
  const out: string[] = [];
  for (const m of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
    const inner = m[1];
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(inner)?.[1] ?? "";
    let text = "";
    for (const t of inner.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)\s*\/>/g)) {
      text += t[2] ? (t[2] === "tab" ? "\t" : " ") : decodeEntities(t[1]);
    }
    text = text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    out.push(/^heading\s?\d/i.test(style) ? `## ${text}` : text);
  }
  return out.join("\n\n");
}
