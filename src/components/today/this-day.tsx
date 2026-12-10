// "This day in Drupal" tab: one moment from Drupal's public history, picked by an editor and checked against its source.
import Link from "next/link";
import { Kicker, SampleTag } from "@/components/ui";
import { addDays } from "@/lib/dates";
import type { ThisDay } from "@/lib/today";
import { ArticleImage } from "./cards";
import { ShareButton } from "./share-button";

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

// "6 years ago today" when the day and month match the edition's date; otherwise "6 years ago".
function yearsAgo(then: Date, editionDate: string) {
  const ed = new Date(`${editionDate}T12:00:00Z`);
  const sameDay = then.getUTCMonth() === ed.getUTCMonth() && then.getUTCDate() === ed.getUTCDate();
  let years = ed.getUTCFullYear() - then.getUTCFullYear();
  if (ed.getUTCMonth() < then.getUTCMonth() || (ed.getUTCMonth() === then.getUTCMonth() && ed.getUTCDate() < then.getUTCDate())) years -= 1;
  if (years < 1) return null;
  return `${years} ${years === 1 ? "year" : "years"} ago${sameDay ? " today" : ""}`;
}

export function ThisDayPanel({ day, editionDate }: { day: ThisDay | null; editionDate: string }) {
  const tomorrow = dayMonth.format(new Date(`${addDays(editionDate, 1)}T12:00:00Z`));
  const ago = day?.publishedAt ? yearsAgo(day.publishedAt, editionDate) : null;
  return (
    <section aria-labelledby="this-day-title" className="flex flex-col gap-4 px-3 pt-4 pb-12">
      <div className="flex flex-col gap-1 px-3">
        <h2 id="this-day-title" className="text-[19px] font-extrabold tracking-tight">
          This day in Drupal
        </h2>
        <p className="text-[14.5px] leading-normal text-muted">One moment from Drupal&apos;s public history each day, chosen by an editor and checked against its source.</p>
      </div>
      {day ? (
        <article aria-labelledby="this-day-article" className="flex flex-col gap-3 rounded-[20px] border border-line bg-white px-5 py-[18px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
            {day.kicker ? <Kicker>{day.kicker.name}</Kicker> : null}
            {day.publishedAt ? (
              <time dateTime={day.publishedAt.toISOString()} className="font-bold text-ink">
                {longDate.format(day.publishedAt)}
              </time>
            ) : null}
            {ago ? (
              <>
                <span aria-hidden>·</span>
                <span>{ago}</span>
              </>
            ) : null}
            {day.isSample ? (
              <span className="ml-auto">
                <SampleTag />
              </span>
            ) : null}
          </div>
          <h3 id="this-day-article" className="text-[26px] leading-tight font-extrabold tracking-tight">
            <Link href={`/articles/${day.slug}`} className="text-ink hover:underline">
              {day.title}
            </Link>
          </h3>
          <p className="text-[15.5px] leading-relaxed text-muted">{day.summary}</p>
          <ArticleImage c={day} />
          {day.paragraphs.map((p, i) => (
            <p key={i} className="text-base leading-[1.65] text-[#1E293B]">
              {p}
            </p>
          ))}
          {day.source ? (
            <p className="border-t border-line pt-3 text-sm leading-normal text-muted">
              <strong className="text-ink">Source:</strong>{" "}
              <a href={day.source.url} className="font-semibold text-accent hover:underline" rel="noopener noreferrer">
                {day.source.label}
              </a>
              .
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[13.5px] text-muted">{day.pickedBy ? `Picked by ${day.pickedBy}` : "Picked by an editor"}</span>
            <ShareButton path={`/articles/${day.slug}`} title={day.title} className="ml-auto" />
          </div>
        </article>
      ) : (
        <div className="rounded-[20px] border border-line bg-white px-5 py-5 text-[15px] text-body">Editors have not picked a moment for this edition.</div>
      )}
      <p className="px-3 text-sm leading-normal text-muted">
        Tomorrow: a moment from {tomorrow}. Only public sources are used, such as drupal.org release pages, and anything we cannot confirm is marked.
      </p>
    </section>
  );
}
