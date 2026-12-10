// At a glance: the right column on every Admin tab.
import { Bot, CircleCheck, Clock, Trash2 } from "lucide-react";
import { io } from "next/cache";
import type { ReactNode } from "react";
import { Card, SampleTag } from "@/components/ui";
import { glance } from "@/lib/admin/articles";

function Stat({ icon, value, label, tone }: { icon: ReactNode; value: number; label: string; tone: string }) {
  return (
    <div className={`flex min-w-0 flex-col-reverse gap-1.5 rounded-[14px] p-3 ${tone}`}>
      <dt className="text-[13px] leading-snug text-body">{label}</dt>
      <dd className="flex flex-col gap-1.5">
        <span aria-hidden className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-white">
          {icon}
        </span>
        <span className="text-2xl leading-none font-extrabold tracking-tight text-ink">{value}</span>
      </dd>
    </div>
  );
}

export async function AtAGlance() {
  await io();
  const g = await glance(new Date());
  return (
    <Card className="px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold tracking-tight">At a glance</h2>
        {g.sample ? <SampleTag /> : null}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <Stat icon={<CircleCheck className="h-4 w-4 text-green-800" />} value={g.liveToday} label="Live today" tone="bg-green-50" />
        <Stat icon={<Clock className="h-4 w-4 text-warn" />} value={g.waiting} label="Waiting for an editor" tone="bg-warn-soft" />
        <Stat icon={<Bot className="h-4 w-4 text-accent-deep" />} value={g.runsToday} label="Claude runs today" tone="bg-accent-soft" />
        <Stat icon={<Trash2 className="h-4 w-4 text-body" />} value={g.bin} label="In the Bin" tone="bg-gap" />
      </dl>
      <p className="mt-3 text-xs text-muted">Today is the UTC day.</p>
    </Card>
  );
}
