// Admin, Articles (the board's Stories list): every article that is not in the Bin, with its actions.
import { Plus, Upload } from "lucide-react";
import Link from "next/link";
import { AdminFrame } from "@/components/admin/frame";
import { ArticleRowActions } from "@/components/admin/article-row-actions";
import { ArticleThumb } from "@/components/admin/article-thumb";
import { AtAGlance } from "@/components/admin/at-a-glance";
import { ClaudeMark, StatusPill } from "@/components/admin/status-pill";
import { ToastProvider, ToastRegion } from "@/components/admin/toast";
import { SampleTag } from "@/components/ui";
import { adminStatus } from "@/lib/admin/article-status";
import { articleCounts, FILTERS, LIST_LIMIT, listArticles, tabCounts, type Filter } from "@/lib/admin/articles";
import { describeWhen } from "@/lib/admin/format";
import { toastText } from "@/lib/admin/toasts";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "Articles" };

const CHIPS: { key: Filter; label: string; heading: string }[] = [
  { key: "all", label: "All", heading: "All articles" },
  { key: "live", label: "Live", heading: "Live" },
  { key: "scheduled", label: "Scheduled", heading: "Scheduled" },
  { key: "drafts", label: "Drafts", heading: "Drafts" },
  { key: "claude", label: "By Claude", heading: "By Claude" },
];

export default async function AdminArticlesPage({ searchParams }: PageProps<"/admin">) {
  const admin = await requireAdmin("/admin");
  const sp = await searchParams;
  const now = new Date();
  const filter = (FILTERS as readonly string[]).includes(String(sp.show)) ? (sp.show as Filter) : "all";
  const [counts, rows, tabs] = await Promise.all([articleCounts(now), listArticles(filter, now), tabCounts()]);
  const heading = CHIPS.find((c) => c.key === filter)!.heading;

  return (
    <AdminFrame name={admin.name} active="articles" counts={tabs} aside={<AtAGlance />}>
      <ToastProvider initial={toastText(sp)}>
        <ToastRegion />
        <nav aria-label="Show" className="mb-4 flex flex-wrap gap-2">
          {CHIPS.map((c) => {
            const on = c.key === filter;
            return (
              <Link
                key={c.key}
                href={c.key === "all" ? "/admin" : `/admin?show=${c.key}`}
                aria-current={on ? "true" : undefined}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm text-ink ${on ? "border-accent bg-accent-soft font-bold" : "border-line-strong bg-white font-semibold hover:bg-wash"}`}
              >
                {c.label}
                <span className="font-semibold text-muted">{counts[c.key]}</span>
              </Link>
            );
          })}
        </nav>

        <section aria-labelledby="h-lib" className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-white">
          <div className="flex flex-wrap items-center gap-2.5 pt-3.5 pr-4 pb-3 pl-5">
            <h2 id="h-lib" className="text-[19px] leading-tight font-extrabold tracking-tight">
              {heading}
            </h2>
            {rows.some((r) => r.isSample) ? <SampleTag /> : null}
            <div className="ml-auto flex gap-2">
              <Link
                href="/admin/upload"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-[14.5px] font-semibold text-ink hover:bg-wash"
              >
                <Upload aria-hidden className="h-[18px] w-[18px]" />
                Upload
              </Link>
              <Link href="/admin/write" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-[18px] text-[14.5px] font-bold text-white hover:bg-accent-deep">
                <Plus aria-hidden className="h-[18px] w-[18px]" />
                New article
              </Link>
            </div>
          </div>
          {rows.length ? (
            <ul className="m-0 list-none p-0">
              {rows.map((r) => {
                const status = adminStatus(r, now);
                return (
                  <li key={r.id} className="flex gap-4 border-t border-line px-5 py-4">
                    <ArticleThumb imageUrl={r.imageUrl} topic={r.topic} />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-muted">
                        <StatusPill status={status} />
                        {r.byClaude ? <ClaudeMark /> : null}
                        <span className="font-semibold text-ink">{r.topic ?? "No topic"}</span>
                        <span aria-hidden>·</span>
                        <span>{describeWhen({ ...r, status }, now)}</span>
                      </div>
                      <h3 className="text-[17px] leading-snug font-bold">{r.title}</h3>
                      <ArticleRowActions id={r.id} title={r.title} status={status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="border-t border-line px-5 pt-4 pb-5 text-[15px] text-muted">Nothing here.</p>
          )}
          <p className="border-t border-line px-5 py-3 text-[13px] text-muted">
            {rows.length === LIST_LIMIT ? `Showing the latest ${LIST_LIMIT}. ` : ""}Times are UTC.
          </p>
        </section>
      </ToastProvider>
    </AdminFrame>
  );
}
