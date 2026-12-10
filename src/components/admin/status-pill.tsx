// Live, Scheduled, Draft, Ready or Waiting for an editor, and the By Claude mark.
import { Bot } from "lucide-react";
import { STATUS_LABEL, type AdminStatus } from "@/lib/admin/article-status";

const TONE: Record<AdminStatus, { pill: string; dot: string }> = {
  live: { pill: "bg-green-100 text-green-800", dot: "bg-green-800" },
  scheduled: { pill: "bg-accent-soft text-accent-deep", dot: "bg-accent-deep" },
  draft: { pill: "bg-gap text-body", dot: "bg-body" },
  ready: { pill: "bg-gap text-body", dot: "bg-body" },
  review: { pill: "bg-amber-100 text-amber-800", dot: "bg-amber-800" },
};

export function StatusPill({ status }: { status: AdminStatus }) {
  const t = TONE[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12.5px] font-bold ${t.pill}`}>
      <span aria-hidden className={`h-[7px] w-[7px] rounded-full ${t.dot}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function ClaudeMark() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-[3px] text-[12.5px] font-bold text-accent-deep">
      <Bot aria-hidden className="h-3.5 w-3.5" />
      By Claude
    </span>
  );
}
