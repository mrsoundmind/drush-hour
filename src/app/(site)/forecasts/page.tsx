// /forecasts: the public track record. Every published Forecast, newest first, with how sure we were, when it
// should be known, and how it turned out once an editor checked. Wrong ones stay on the list.
import Link from "next/link";
import { RailCard, plural } from "@/components/profile/profile-parts";
import { Columns } from "@/components/shell";
import { Card, Kicker, PageHeader, SampleTag } from "@/components/ui";
import { formatShortDate, utcDate } from "@/lib/dates";
import { getForecasts, type ForecastOutcome, type ForecastRow } from "@/lib/today";

export const metadata = {
  title: "Forecasts: our track record",
  description: "Every Drush Hour forecast, how sure we were, when it should be known, and whether it was right.",
};

const OUTCOME: Record<ForecastOutcome, { label: string; cls: string }> = {
  right: { label: "Right", cls: "border-accent-line bg-accent-soft text-accent-deep" },
  partly: { label: "Partly", cls: "border-line-strong bg-gap text-ink" },
  wrong: { label: "Wrong", cls: "border-ink bg-white text-ink" },
};
const CONFIDENCE = { low: "Low confidence", medium: "Medium confidence", high: "High confidence" } as const;

const day = (iso: string) => formatShortDate(`${iso}T12:00:00Z`);

function Outcome({ f }: { f: ForecastRow }) {
  if (f.outcome) {
    const o = OUTCOME[f.outcome];
    return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[13px] font-bold ${o.cls}`}>{o.label}</span>;
  }
  return <span className="inline-flex items-center rounded-full border border-line-strong px-2.5 py-0.5 text-[13px] font-bold text-muted">Waiting</span>;
}

// "7 checked: 5 right, 1 partly, 1 wrong", plus what is still waiting.
function summary(r: { checked: number; right: number; partly: number; wrong: number; waiting: number }) {
  const parts = [`${r.right} right`, r.partly ? `${r.partly} partly` : null, `${r.wrong} wrong`].filter(Boolean).join(", ");
  const checked = r.checked ? `${r.checked} checked: ${parts}` : "None checked yet";
  return r.waiting ? `${checked}. ${plural(r.waiting, "forecast", "forecasts")} still waiting.` : `${checked}.`;
}

export default async function ForecastsPage() {
  const record = await getForecasts();
  const today = utcDate();
  const sample = record.rows.some((f) => f.isSample);

  const main = (
    <>
      <PageHeader title="Forecasts" sub="Our track record, right and wrong">
        {sample ? <SampleTag /> : null}
      </PageHeader>
      <div className="space-y-3 px-3 py-3">
        <Card className="px-5 py-5" label="The record so far">
          <h2 className="text-xl font-extrabold tracking-tight">{summary(record)}</h2>
          <p className="mt-1 text-[15px] text-body">
            Every forecast we publish says how sure we are and when the answer should be known. Once it is known, an editor marks it Right, Wrong or Partly, with
            a note, and it stays on this list either way.
          </p>
        </Card>

        {record.rows.length === 0 ? (
          <Card className="px-5 py-6">
            <h2 className="text-lg font-extrabold">No forecasts published yet</h2>
            <p className="mt-1 text-[15px] text-body">When we publish one, it appears here with how it turned out.</p>
          </Card>
        ) : (
          <Card as="div" className="px-5 py-1">
            <ol aria-label="Every published forecast, newest first" className="divide-y divide-line">
              {record.rows.map((f) => (
                <li key={f.id} className="py-4">
                  <article aria-labelledby={`forecast-${f.id}`}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                      {f.kicker ? <Kicker>{f.kicker}</Kicker> : null}
                      {f.publishedAt ? <span>Published {formatShortDate(f.publishedAt)}</span> : null}
                      <span className="ml-auto">
                        <Outcome f={f} />
                      </span>
                    </div>
                    <h3 id={`forecast-${f.id}`} className="mt-1.5 text-[18px] leading-snug font-extrabold tracking-tight">
                      <Link href={`/articles/${f.slug}`} className="text-ink hover:underline">
                        {f.title}
                      </Link>
                    </h3>
                    <p className="mt-1 text-[15px] text-body">{f.summary}</p>
                    <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                      <div className="flex gap-1.5">
                        <dt className="text-muted">Confidence</dt>
                        <dd className="font-semibold text-ink">{f.confidence ? CONFIDENCE[f.confidence].replace(" confidence", "") : "[Not given]"}</dd>
                      </div>
                      <div className="flex gap-1.5">
                        <dt className="text-muted">{f.outcome ? "Was due by" : "Should be known by"}</dt>
                        <dd className="font-semibold text-ink">
                          {f.due ? day(f.due) : "[Not given]"}
                          {!f.outcome && f.due && f.due < today ? <span className="font-normal text-muted"> · past due, waiting for an editor to check</span> : null}
                        </dd>
                      </div>
                      {f.checkedAt ? (
                        <div className="flex gap-1.5">
                          <dt className="text-muted">Checked</dt>
                          <dd className="font-semibold text-ink">{formatShortDate(f.checkedAt)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    {f.outcome && f.outcomeNote ? (
                      <p className="mt-2 rounded-lg bg-wash px-3 py-2 text-[14.5px] text-body">
                        <span className="font-bold text-ink">{OUTCOME[f.outcome].label}.</span> {f.outcomeNote}
                      </p>
                    ) : null}
                  </article>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </>
  );

  const rail = (
    <RailCard title="How forecasts are checked" id="h-how-checked">
      <ul className="mt-2 space-y-2 text-[15px] text-body">
        <li>Each forecast carries a confidence: Low, Medium or High.</li>
        <li>It names the date by which the answer should be known.</li>
        <li>After that date an editor checks it against public sources and marks it Right, Wrong or Partly, with a note.</li>
        <li>Nothing is taken off this list, and outcomes are not edited away.</li>
      </ul>
    </RailCard>
  );

  return <Columns main={main} rail={rail} railLabel="How forecasts are checked" />;
}
