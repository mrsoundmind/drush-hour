// Upload: a file or a link becomes a draft. "We post our own summary with a link to the original, never a copy":
// a linked page's text is only ever read by Claude to write our summary. It is never saved as the body.
import "server-only";
import { db, schema } from "@/db";
import { logActivity } from "./activity";
import { readMinutes, setFirstSource, setPrimaryTopic, sourceLabel, topicSubjectId, uniqueSlug } from "./articles";
import { DocxError, docxToBody } from "./docx";
import type { Admin } from "./session";
import { decodeText, FetchRefused, safeFetch } from "./safe-fetch";
import { htmlTitle, htmlToBody, markdownToBody, plainToBody } from "./text-from";
import { claudeProblem, headlineForFile, summaryForLink } from "./write-help";

export const FILE_MAX_BYTES = 2 * 1024 * 1024;
const BODY_MAX = 100_000;

export type UploadResult = { ok: true; id: number; byClaude: boolean } | { ok: false; error: string; link?: string; field?: "file" | "link" };

const CLAUDE_OFF_HINT = " Or switch off “Claude writes the headline and summary” to upload without it.";

async function fileText(file: File): Promise<{ body: string } | { error: string }> {
  const ext = /\.(docx|md|markdown|txt|text|html|htm)$/i.exec(file.name)?.[1]?.toLowerCase();
  if (!ext) return { error: "Choose a Word (.docx), Markdown, plain text or HTML file." };
  if (file.size > FILE_MAX_BYTES) return { error: "The file is over 2 MB. Choose a smaller one." };
  const buf = Buffer.from(await file.arrayBuffer());
  let body: string;
  if (ext === "docx") {
    if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) return { error: "That file is not a Word document. Choose a .docx file." };
    try {
      body = docxToBody(buf);
    } catch (e) {
      return { error: e instanceof DocxError ? e.message : "That Word file could not be read." };
    }
  } else {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
    } catch {
      return { error: "That file could not be read as text. Save it as UTF-8 and try again." };
    }
    if (text.includes("\u0000")) return { error: "That file could not be read as text." };
    body = ext === "html" || ext === "htm" ? htmlToBody(text) : ext === "md" || ext === "markdown" ? markdownToBody(text) : plainToBody(text);
  }
  if (!body.trim()) return { error: "That file has no text in it." };
  return { body: body.slice(0, BODY_MAX) };
}

function bracketName(name: string) {
  const base = name.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
  return `[${base || "Uploaded file"}]`;
}

export async function draftFromUpload(admin: Admin, input: { file: File | null; link: string; claude: boolean }, signal?: AbortSignal): Promise<UploadResult> {
  const { file, link, claude } = input;
  if (!file && !link) return { ok: false, error: "Choose a file or paste a link." };
  if (file && link) return { ok: false, error: "Choose a file or paste a link, not both." };

  let title: string;
  let summary = "";
  let body = "";
  let topic: string | null = null;
  let source: string | null = null;
  let label: string;

  if (file) {
    const read = await fileText(file);
    if ("error" in read) return { ok: false, error: read.error, field: "file" };
    body = read.body;
    title = bracketName(file.name);
    label = `"${file.name.slice(0, 120)}"`;
    if (claude) {
      try {
        const out = await headlineForFile(file.name, body, signal);
        title = out.headline.slice(0, 120);
        summary = out.summary.slice(0, 280);
        topic = out.topic;
      } catch (e) {
        const p = claudeProblem(e);
        return { ok: false, error: p.code === "off" || p.code === "signin" ? p.error + CLAUDE_OFF_HINT : p.error, link: p.link };
      }
    }
  } else {
    let u: URL;
    try {
      u = new URL(link);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      return { ok: false, error: "Paste a link that starts with https:// or http://.", field: "link" };
    }
    source = u.toString();
    const site = sourceLabel(source);
    label = `a link to ${site}`;
    title = "[Summary of the linked article]";
    if (claude) {
      let page: { title: string; text: string; url: string };
      try {
        const got = await safeFetch(source);
        const type = got.contentType.toLowerCase();
        const raw = decodeText(got.body, got.contentType);
        if (/html|xml/.test(type)) page = { title: htmlTitle(raw), text: htmlToBody(raw), url: got.url };
        else if (/^text\//.test(type)) page = { title: "", text: plainToBody(raw), url: got.url };
        else return { ok: false, error: "That link is not a web page, so it was not read.", field: "link" };
      } catch (e) {
        return { ok: false, error: e instanceof FetchRefused ? e.message : "Could not read that page. Check the link and try again.", field: "link" };
      }
      if (page.text.length < 200) return { ok: false, error: "Could not find the article text on that page. Upload the article as a file instead.", field: "link" };
      try {
        const out = await summaryForLink({ url: page.url, site, title: page.title, text: page.text }, signal);
        title = out.headline.slice(0, 120);
        summary = out.summary.slice(0, 280);
        body = out.body.slice(0, BODY_MAX);
        topic = out.topic;
      } catch (e) {
        const p = claudeProblem(e);
        return { ok: false, error: p.code === "off" || p.code === "signin" ? p.error + CLAUDE_OFF_HINT : p.error, link: p.link };
      }
    }
  }

  const topicId = topic ? await topicSubjectId(topic) : null;
  const id = await db.transaction(async (tx) => {
    const slug = await uniqueSlug(title, undefined, tx);
    const [row] = await tx
      .insert(schema.story)
      .values({ slug, title, summary, body, kind: "Report", author: admin.name, status: "draft", byClaude: claude, readMinutes: readMinutes(body) })
      .returning({ id: schema.story.id });
    if (topicId) await setPrimaryTopic(tx, row.id, topicId);
    if (source) await setFirstSource(tx, row.id, source);
    return row.id;
  });
  await logActivity({ userId: admin.id, what: `uploaded ${label} as a draft.`, storyId: id });
  if (claude) {
    await logActivity({ byClaude: true, what: file ? `wrote the headline and summary for "${title}".` : `wrote the headline, summary and a short article for "${title}" from ${sourceLabel(source!)}.`, storyId: id });
  }
  return { ok: true, id, byClaude: claude };
}
