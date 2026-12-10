// New members' held answers in Asks (decision 9: a new member's first three answers wait for an editor).
// Simplest version: the answer, who wrote it and where, then Publish or Remove with an optional note. A removed
// answer's author is told and can appeal.
import Link from "next/link";
import { Card } from "@/components/ui";
import { HeldAnswerForm } from "./held-answer-form";
import { formatShortDate, formatTime } from "@/lib/dates";
import type { listHeldAnswers } from "@/lib/asks";

type Held = Awaited<ReturnType<typeof listHeldAnswers>>[number];

export function HeldAnswers({ items }: { items: Held[] }) {
  if (items.length === 0) return null;
  return (
    <Card className="px-5 py-4" label="Held answers in Asks">
      <h2 className="text-lg font-extrabold">Held answers in Asks</h2>
      <p className="text-sm text-muted">A new member&apos;s first three answers wait here. The asker hears about an answer once it is published.</p>
      <ul className="mt-3 divide-y divide-line">
        {items.map((a) => (
          <li key={a.answerId} className="py-3">
            <p className="text-sm text-muted">
              {a.author?.slug ? (
                <Link href={`/people/${a.author.slug}`} className="font-bold text-ink hover:underline">
                  {a.author.name}
                </Link>
              ) : (
                <span className="font-bold text-ink">{a.author?.name ?? "A member"}</span>
              )}{" "}
              answered{" "}
              <Link href={`/asks/${a.askId}`} className="font-semibold text-ink hover:underline">
                {a.askTitle}
              </Link>{" "}
              · {formatShortDate(a.createdAt)}, {formatTime(a.createdAt)}
            </p>
            <p className="mt-1.5 text-[15px] whitespace-pre-line text-body">{a.body}</p>
            <HeldAnswerForm answerId={a.answerId} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
