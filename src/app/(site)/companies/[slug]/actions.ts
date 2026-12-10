"use server";
// Company page (App-Company): "Verify this company" asks the editors; payment is still to decide.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { requestProfileChange } from "@/lib/profiles";
import { requireViewer } from "@/lib/viewer";

export type VerifyState = { error?: string; done?: string };

export async function requestVerification(subjectId: number): Promise<VerifyState> {
  const id = z.coerce.number().int().positive().safeParse(subjectId);
  if (!id.success) return { error: "That company page is no longer here." };
  const [s] = await db
    .select()
    .from(schema.subject)
    .where(and(eq(schema.subject.id, id.data), eq(schema.subject.kind, "company")))
    .limit(1);
  const viewer = await requireViewer(s ? `/companies/${s.slug}` : "/");
  if (!s) return { error: "That company page is no longer here." };
  const r = await requestProfileChange(s.id, "claim", { userId: viewer.id, email: viewer.email }, "Verify this company");
  return {
    done: r.already
      ? "You asked already. An editor will email you about checking the domain and registration."
      : "Thank you. An editor will email you to check the company's domain and registration first.",
  };
}
