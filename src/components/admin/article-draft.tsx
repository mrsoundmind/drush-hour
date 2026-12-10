"use client";
// The fields Claude's writing help reads and may fill: shared by the Write form and the help panel beside it.
import { createContext, use, useState, type ReactNode } from "react";

export type DraftFields = { title: string; summary: string; body: string; sourceUrl: string };
type Ctx = { fields: DraftFields; set: (key: keyof DraftFields, value: string) => void };

const DraftContext = createContext<Ctx | null>(null);

export function useDraft() {
  const ctx = use(DraftContext);
  if (!ctx) throw new Error("useDraft needs an ArticleDraftProvider.");
  return ctx;
}

export function ArticleDraftProvider({ initial, children }: { initial: DraftFields; children: ReactNode }) {
  const [fields, setFields] = useState(initial);
  const set = (key: keyof DraftFields, value: string) => setFields((f) => ({ ...f, [key]: value }));
  return <DraftContext value={{ fields, set }}>{children}</DraftContext>;
}
