// Admin, Activity: everything done in Admin, by a person or by Claude, newest first, grouped by UTC day.
import { Bot, History } from "lucide-react";
import { AtAGlance } from "@/components/admin/at-a-glance";
import { AdminFrame } from "@/components/admin/frame";
import { initials } from "@/components/ui";
import { recentActivity } from "@/lib/admin/activity";
import { tabCounts } from "@/lib/admin/articles";
import { clock, dayLabel } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "Activity" };

const LIMIT = 200;

export default async function ActivityPage() {
  const admin = await requireAdmin("/admin/activity");
  const now = new Date();
  const [rows, tabs] = await Promise.all([recentActivity(LIMIT), tabCounts()]);

  const days: { label: string; key: string; items: typeof rows }[] = [];
  for (const r of rows) {
    const key = r.at.toISOString().slice(0, 10);
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(r);
    else days.push({ key, label: dayLabel(r.at, now), items: [r] });
  }

  return (
    <AdminFrame name={admin.name} active="activity" counts={tabs} aside={<AtAGlance />}>
      <section aria-labelledby="h-log" className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-white">
        <div className="flex items-center gap-3 px-5 pt-4 pb-3.5">
          <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gap text-body">
            <History className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="h-log" className="text-[19px] leading-tight font-extrabold tracking-tight">
              Activity
            </h2>
            <p className="mt-0.5 text-sm text-muted">Everything done in Admin, by a person or by Claude.</p>
          </div>
        </div>
        {days.length ? (
          days.map((d) => (
            <div key={d.key}>
              <h3 className="mx-5 mt-1 mb-3 text-[12.5px] font-bold tracking-[0.05em] text-muted uppercase">{d.label}</h3>
              <ol className="m-0 list-none p-0 pb-1">
                {d.items.map((r, i) => {
                  const who = r.byClaude ? "Claude" : r.userId === admin.id ? "You" : (r.who ?? "Drush Hour");
                  const avatar = r.byClaude ? "bg-accent text-white" : r.userId === admin.id ? "bg-ink text-white" : "bg-line text-ink";
                  return (
                    <li key={r.id} className="flex gap-3.5 px-5">
                      <div className="flex shrink-0 flex-col items-center">
                        <span aria-hidden className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-extrabold ${avatar}`}>
                          {r.byClaude ? <Bot className="h-[18px] w-[18px]" /> : initials(r.userId === admin.id ? admin.name : who).toUpperCase()}
                        </span>
                        {i < d.items.length - 1 ? <span aria-hidden className="mt-1 min-h-3 w-0.5 flex-1 rounded-sm bg-line-strong" /> : null}
                      </div>
                      <div className="flex min-w-0 flex-1 items-start gap-3 pt-[7px] pb-[18px]">
                        <p className="min-w-0 flex-1 text-[15px] leading-snug text-body">
                          <strong className="font-bold text-ink">{who}</strong> {r.what}
                        </p>
                        <time dateTime={r.at.toISOString()} className="shrink-0 text-[13.5px] text-muted">
                          {clock(r.at)}
                        </time>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))
        ) : (
          <p className="border-t border-line px-5 pt-7 pb-8 text-center text-[15px] text-muted">Nothing has been done in Admin yet.</p>
        )}
        <p className="border-t border-line px-5 py-3 text-[13px] text-muted">
          {rows.length === LIMIT ? `Showing the latest ${LIMIT}. ` : ""}Times are UTC.
        </p>
      </section>
    </AdminFrame>
  );
}
