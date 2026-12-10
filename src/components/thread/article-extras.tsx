// Parts of the article page that depend on its kind, and the structured data search engines and AI assistants read.
//   ArticleJsonLd (DS-02): schema.org NewsArticle, with the article's sources as citations.
//   ForecastBox: how sure we are, when it should be known, and later, publicly, whether it was right.
//   TributeLine (PL-02): whose consent a tribute was published with.
import Link from "next/link";
import { CircleCheck, CircleDashed, CircleX, Telescope } from "lucide-react";
import { formatLongDate, formatShortDate } from "@/lib/dates";

type Source = { label: string; url: string };

function site() {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3071").replace(/\/$/, "");
}
const abs = (u: string) => (/^https?:\/\//i.test(u) ? u : `${site()}${u.startsWith("/") ? "" : "/"}${u}`);

export function ArticleJsonLd({
  s,
}: {
  s: {
    slug: string;
    title: string;
    summary: string;
    kind: string;
    author: string;
    imageUrl: string | null;
    publishedAt: Date | null;
    updatedAt: Date;
    sources: Source[];
    corrections: { createdAt: Date }[];
    section: string | null;
  };
}) {
  const url = abs(`/articles/${s.slug}`);
  const modified = [s.updatedAt, ...s.corrections.map((c) => c.createdAt), ...(s.publishedAt ? [s.publishedAt] : [])].reduce((a, b) => (b > a ? b : a));
  const newsroom = /drush hour/i.test(s.author);
  const data = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: s.title.length > 110 ? `${s.title.slice(0, 107)}...` : s.title,
    description: s.summary,
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    datePublished: s.publishedAt?.toISOString(),
    dateModified: modified.toISOString(),
    ...(s.imageUrl ? { image: [abs(s.imageUrl)] } : {}),
    author: newsroom ? { "@type": "Organization", name: "Drush Hour", url: site() } : { "@type": "Person", name: s.author },
    publisher: { "@type": "Organization", name: "Drush Hour", url: site(), logo: { "@type": "ImageObject", url: abs("/icon.svg") } },
    ...(s.section ? { articleSection: s.section } : {}),
    genre: s.kind,
    isAccessibleForFree: true,
    inLanguage: "en-GB",
    citation: s.sources.map((x) => ({ "@type": "CreativeWork", name: x.label, url: x.url })),
  };
  // "<" is escaped so nothing in a headline or source label can close the script tag.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

const CONFIDENCE: Record<string, string> = { low: "Low", medium: "Medium", high: "High" };
const OUTCOME = {
  right: { label: "Right", Icon: CircleCheck },
  wrong: { label: "Wrong", Icon: CircleX },
  partly: { label: "Partly right", Icon: CircleDashed },
} as const;

export function ForecastBox({
  confidence,
  due,
  outcome,
  note,
  checkedAt,
}: {
  confidence: "low" | "medium" | "high" | null;
  due: string | null;
  outcome: "right" | "wrong" | "partly" | null;
  note: string | null;
  checkedAt: Date | null;
}) {
  const o = outcome ? OUTCOME[outcome] : null;
  return (
    <section aria-labelledby="h-forecast" className="mt-5 rounded-xl border border-line-strong px-5 py-4">
      <h2 id="h-forecast" className="flex items-center gap-2 text-[15px] font-extrabold">
        <Telescope aria-hidden className="h-4 w-4 text-accent" />
        This is a forecast
      </h2>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-[15px] sm:grid-cols-2">
        <div>
          <dt className="text-sm font-semibold text-muted">How sure we are</dt>
          <dd className="font-semibold text-ink">{confidence ? CONFIDENCE[confidence] : "[Confidence to set]"}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted">When it should be known</dt>
          <dd className="font-semibold text-ink">{due ? `Should be known by ${formatLongDate(due)}` : "[Date to set]"}</dd>
        </div>
      </dl>
      <div className="mt-3 border-t border-line pt-3 text-[15px]">
        {o ? (
          <p>
            <span className="inline-flex items-center gap-1.5 font-extrabold text-ink">
              <o.Icon aria-hidden className="h-4 w-4 text-accent" />
              {o.label}
            </span>
            <span className="text-muted">{checkedAt ? ` · checked ${formatShortDate(checkedAt)}` : ""}</span>
            {note ? <span className="mt-1 block text-body">{note}</span> : null}
          </p>
        ) : (
          <p className="text-body">Waiting. Once it is known, we will mark it right, wrong or partly right here, and say why.</p>
        )}
      </div>
      <p className="mt-3 text-sm">
        <Link href="/forecasts" className="font-semibold text-accent hover:underline">
          See every forecast and how it turned out
        </Link>
      </p>
    </section>
  );
}

export function TributeLine({ consentNote, editor }: { consentNote: string | null; editor: boolean }) {
  if (consentNote) return <p className="mt-3 text-[15px] text-body italic">Published with the consent of {consentNote}.</p>;
  if (!editor) return null;
  return <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">Editors only: no consent note is recorded for this tribute. Add whose consent it was published with.</p>;
}
