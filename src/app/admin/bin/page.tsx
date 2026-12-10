// Admin, Bin: articles moved here are hidden everywhere, kept for 30 days, then deleted for good.
import { Trash2 } from "lucide-react";
import { ArticleThumb } from "@/components/admin/article-thumb";
import { AtAGlance } from "@/components/admin/at-a-glance";
import { BinRowActions } from "@/components/admin/bin-row-actions";
import { AdminFrame } from "@/components/admin/frame";
import { ToastProvider, ToastRegion } from "@/components/admin/toast";
import { SampleTag } from "@/components/ui";
import { BIN_DAYS, binList, purgeBin, tabCounts } from "@/lib/admin/articles";
import { dayMonthOnly } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "Bin" };

function left(days: number) {
  if (days <= 0) return "Less than a day left";
  return days === 1 ? "1 day left" : `${days} days left`;
}

export default async function BinPage() {
  const admin = await requireAdmin("/admin/bin");
  const now = new Date();
  // What has been here for 30 days goes now, before the list is read.
  await purgeBin(now);
  const [rows, tabs] = await Promise.all([binList(now), tabCounts()]);

  return (
    <AdminFrame name={admin.name} active="bin" counts={tabs} aside={<AtAGlance />}>
      <ToastProvider>
        <ToastRegion />
        <section aria-labelledby="h-bin" className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-white">
          <div className="flex items-center gap-3 px-5 pt-4 pb-3.5">
            <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gap text-body">
              <Trash2 className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="h-bin" className="text-[19px] leading-tight font-extrabold tracking-tight">
                Bin
              </h2>
              <p className="mt-0.5 text-sm text-muted">Kept for {BIN_DAYS} days, then deleted for good.</p>
            </div>
            {rows.some((r) => r.isSample) ? <SampleTag /> : null}
          </div>
          {rows.length ? (
            <ul className="m-0 list-none p-0">
              {rows.map((r) => {
                const pct = Math.round((Math.max(0, r.daysLeft) / BIN_DAYS) * 100);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-4 sm:flex-nowrap">
                    <ArticleThumb imageUrl={r.imageUrl} topic={r.topic} size="sm" faded />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="text-base leading-snug font-bold">{r.title}</span>
                      <span className="text-[13.5px] text-muted">
                        Deleted by {r.deletedById === admin.id ? "you" : (r.deletedBy ?? "a former editor")}
                        {r.deletedAt ? ` · ${dayMonthOnly(r.deletedAt)}` : ""}
                      </span>
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden className="flex h-1.5 w-[140px] shrink-0 overflow-hidden rounded-full bg-line">
                          <span className={`rounded-full ${r.daysLeft <= 7 ? "bg-red-600" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
                        </span>
                        <span className="text-[13px] font-semibold text-body">{left(r.daysLeft)}</span>
                      </span>
                    </div>
                    <BinRowActions id={r.id} title={r.title} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="border-t border-line px-5 pt-7 pb-8 text-center text-[15px] text-muted">The Bin is empty.</p>
          )}
        </section>
      </ToastProvider>
    </AdminFrame>
  );
}
