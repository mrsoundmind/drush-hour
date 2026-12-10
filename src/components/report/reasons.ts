// Report reasons and how a reporter's note is kept. No server code here: the dialog, the /report page and
// the Desk all read it. The report table has one text column for the reason, so a note from the reporter is
// stored after a fixed marker, and the Desk splits it off again.
export { REPORT_REASONS, type ReportReason } from "@/components/thread/rules";

export const NOTE_MAX = 1000;
const NOTE_MARK = "\n\nNote from the reporter: ";

export function joinReason(phrase: string, note: string | null | undefined) {
  const n = note?.trim();
  return n ? `${phrase}${NOTE_MARK}${n}` : phrase;
}

export function splitReason(reason: string): { phrase: string; note: string | null } {
  const i = reason.indexOf(NOTE_MARK);
  if (i < 0) return { phrase: reason, note: null };
  return { phrase: reason.slice(0, i), note: reason.slice(i + NOTE_MARK.length) };
}

export type ReportTarget = {
  kind: "reply" | "ask" | "answer" | "profile" | "company" | "url";
  // reply: reply id; ask: ask id; answer: ask_answer id; profile and company: the subject id.
  id?: number;
  // url: a page on this site ("/live/...") or anywhere else ("https://...").
  url?: string;
};
