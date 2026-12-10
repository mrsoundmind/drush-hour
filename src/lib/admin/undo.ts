// Undo for the Articles list. The server signs the state it changed from, so Undo can only put back a state
// it really saw, only for the editor who made the change, only for 10 minutes, and only if nothing changed since.
import "server-only";
import type { StoryStatus } from "@/db/schema";
import { sign, unsign } from "./crypto";

const UNDO_MINUTES = 10;

// "check": an editor pressed Looks right on a post Claude made by itself (Admin, Claude, In the pipeline).
export type UndoKind = "publish" | "unpublish" | "bin" | "check";
export type UndoState = {
  kind: UndoKind;
  id: number;
  status: StoryStatus;
  publishedAt: string | null;
  // updatedAt right after the change: Undo refuses if the article has changed again since.
  after: string;
  by: string;
  // Approve and post also marks the draft checked by an editor; Undo takes that back too.
  clearCheck?: boolean;
  exp: number;
};

function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set.");
  return `admin-undo:${s}`;
}

export function makeUndo(state: Omit<UndoState, "exp">): string {
  return sign(JSON.stringify({ ...state, exp: Date.now() + UNDO_MINUTES * 60_000 }), secret());
}

export function readUndo(token: string, adminId: string): UndoState | null {
  const payload = typeof token === "string" && token.length < 2000 ? unsign(token, secret()) : null;
  if (!payload) return null;
  try {
    const s = JSON.parse(payload) as UndoState;
    if (s.by !== adminId || s.exp < Date.now() || !Number.isInteger(s.id)) return null;
    return s;
  } catch {
    return null;
  }
}
