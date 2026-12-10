"use client";
// The buttons on one row of the Articles list.
import { EyeOff, Inbox, Pencil, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTransition, type ReactNode } from "react";
import { binArticle, publishArticle, unpublishArticle, type RowResult } from "@/app/admin/actions";
import type { AdminStatus } from "@/lib/admin/article-status";
import { toastFrom, useToast } from "./toast";

const btn =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[13.5px] font-semibold text-ink hover:bg-wash disabled:cursor-not-allowed disabled:opacity-50";

function Act({ icon, children, onClick, disabled, label }: { icon: ReactNode; children: ReactNode; onClick: () => void; disabled: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className={btn}>
      {icon}
      {children}
    </button>
  );
}

export function ArticleRowActions({ id, title, status }: { id: number; title: string; status: AdminStatus }) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  const run = (fn: (id: number) => Promise<RowResult>) => start(async () => show(toastFrom(await fn(id))));
  const icon = "h-[15px] w-[15px]";

  return (
    <div role="group" aria-label={`Actions for ${title}`} aria-busy={pending} className="mt-0.5 flex flex-wrap gap-1.5">
      {status === "review" ? (
        <Link href={`/admin/articles/${id}/edit`} className={`${btn} border-accent-line text-accent-deep`}>
          <Inbox aria-hidden className={icon} />
          Review and publish
        </Link>
      ) : (
        <Link href={`/admin/articles/${id}/edit`} className={btn} aria-label={`Edit: ${title}`}>
          <Pencil aria-hidden className={icon} />
          Edit
        </Link>
      )}
      {status === "live" ? (
        <Act icon={<EyeOff aria-hidden className={icon} />} onClick={() => run(unpublishArticle)} disabled={pending}>
          Unpublish
        </Act>
      ) : null}
      {status === "draft" || status === "ready" || status === "scheduled" ? (
        <Act icon={<Send aria-hidden className={icon} />} onClick={() => run(publishArticle)} disabled={pending}>
          {status === "scheduled" ? "Publish now" : "Publish"}
        </Act>
      ) : null}
      {status === "scheduled" ? (
        <Act icon={<EyeOff aria-hidden className={icon} />} onClick={() => run(unpublishArticle)} disabled={pending}>
          Unschedule
        </Act>
      ) : null}
      <Act icon={<Trash2 aria-hidden className={icon} />} onClick={() => run(binArticle)} disabled={pending} label={`Delete: ${title}`}>
        Delete
      </Act>
      {pending ? (
        <span className="self-center text-[13px] text-muted" aria-hidden>
          Saving…
        </span>
      ) : null}
    </div>
  );
}
