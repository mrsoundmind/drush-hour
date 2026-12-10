// Search (AA-01 to AA-05), formerly Ask the archive. A search the articles cover gets an answer with numbered
// sources; anything else gets "No answer yet". Opens from Search, the menu item after Today.
import Link from "next/link";
import { AskForm } from "@/components/ask-form";
import { InfoIcon } from "@/components/icons";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";
import type { ArchiveAnswer } from "@/db/schema";
import { formatShortDate, isOlderThanTwoYears } from "@/lib/dates";
import { getMyQuestions, getQuestion } from "@/lib/queries";
import { requireViewer } from "@/lib/viewer";

export const metadata = { title: "Search" };

// The two sample searches from the prototype: one the articles cover, one they do not.
const EXAMPLES = [
  "Why do new Drupal CMS sites fail to install after core 11.4.13?",
  "Which agencies have built LocalGov Drupal sites for Scottish councils?",
];

function Sources({ sources, numbered }: { sources: ArchiveAnswer["sources"]; numbered: boolean }) {
  return (
    <ol className="mt-2 divide-y divide-line">
      {sources.map((src, i) => {
        const old = isOlderThanTwoYears(src.publishedAt);
        return (
          <li key={src.storyId} id={numbered ? `source-${i + 1}` : undefined} className="flex gap-3 py-3">
            {numbered ? (
              <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-deep">
                {i + 1}
              </span>
            ) : null}
            <span className="min-w-0">
              <Link href={`/articles/${src.slug}`} className="font-bold text-ink hover:underline">
                {src.title}
              </Link>
              <span className="block text-sm text-muted">Drush Hour article · {formatShortDate(src.publishedAt)}</span>
              {old ? (
                <span className="mt-1 inline-block rounded-md bg-warn-soft px-2 py-0.5 text-sm font-semibold text-warn">
                  Over two years old: details may have changed
                </span>
              ) : null}
              {numbered ? <span className="mt-1 block text-[15px] text-body">&ldquo;{src.quote}&rdquo;</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const viewer = await requireViewer("/search");
  const sp = await searchParams;
  const qid = Number(sp.q);
  const [current, history] = await Promise.all([Number.isInteger(qid) && qid > 0 ? getQuestion(qid, viewer.id) : null, getMyQuestions(viewer.id)]);
  const answer = current?.answer ?? null;

  const main = (
    <>
      <PageHeader title="Search" sub="Search every Drush Hour article. Ask in plain words, and each claim in the answer links to the article it came from." />
      <div className="space-y-3 px-3 py-3">
        <AskForm key={current?.id ?? "new"} examples={current ? [] : EXAMPLES} />

        {current && current.covered && answer ? (
          <Card className="px-5 py-5" label="Answer">
            <p className="text-sm font-bold tracking-wide text-accent-deep uppercase">
              {answer.method === "model" ? "AI answer from Drush Hour articles" : "Quoted from Drush Hour articles"} · {answer.sources.length} {answer.sources.length === 1 ? "source" : "sources"}
            </p>
            <h2 className="mt-2 text-xl font-extrabold">{current.question}</h2>
            <p className="mt-3 text-[17px] leading-7 text-body">
              {answer.parts.map((p, i) => (
                <span key={i}>
                  {p.text.trimEnd()}
                  {p.cites.map((n) => (
                    <a
                      key={n}
                      href={`#source-${n}`}
                      aria-label={`Source ${n}`}
                      className="ml-0.5 align-super text-xs font-bold text-accent hover:underline"
                    >
                      [{n}]
                    </a>
                  ))}{" "}
                </span>
              ))}
            </p>
            <p className="mt-3 flex items-start gap-2 text-sm text-muted">
              <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" />
              {answer.method === "model"
                ? "Written by an AI model from the articles below, and nothing else. Check the sources before you rely on it."
                : "Quoted straight from the articles below. No AI model is set up yet, so nothing here is written by AI."}
            </p>
            <h3 className="mt-5 text-sm font-bold tracking-wide text-muted uppercase">Sources</h3>
            <Sources sources={answer.sources} numbered />
          </Card>
        ) : null}

        {current && !current.covered ? (
          <Card className="px-5 py-5" label="No answer yet">
            <p className="text-sm font-bold tracking-wide text-warn uppercase">No answer yet</p>
            <h2 className="mt-2 text-xl font-extrabold">{current.question}</h2>
            <p className="mt-3 text-[17px] leading-7 text-body">
              Drush Hour has not published anything that answers this yet, so there is nothing to cite, and we will not guess.
            </p>
            {answer && answer.sources.length ? (
              <>
                <p className="mt-4 text-[15px] text-body">
                  {answer.sources.length === 1 ? "One article is close, but it does not answer the question:" : "These articles are close, but neither answers the question:"}
                </p>
                <Sources sources={answer.sources} numbered={false} />
              </>
            ) : null}
            <div className="mt-4 rounded-xl bg-wash px-4 py-3 text-[15px] text-body">
              <p className="font-bold text-ink">What you can do</p>
              <p className="mt-1">
                Editors see searches with no answer, without your name, and the common ones become articles. [Post it as an Ask: arrives with
                the Asks screen, which is not in this build.]
              </p>
            </div>
          </Card>
        ) : null}

        {sp.q && !current ? (
          <Card className="px-5 py-4 text-[15px]" label="Not found">
            That search is not in your history.
          </Card>
        ) : null}
      </div>
    </>
  );

  const rail = (
    <>
      <Card className="px-5 py-5">
        <h2 className="text-xl font-extrabold">How answers work</h2>
        <dl className="mt-3 space-y-3 text-[15px]">
          <div>
            <dt className="font-bold">Only what we published</dt>
            <dd className="text-body">Answers come from Drush Hour articles only, and every claim links to the article it came from.</dd>
          </div>
          <div>
            <dt className="font-bold">Says when it does not know</dt>
            <dd className="text-body">If nothing covers your question, the answer says so instead of guessing.</dd>
          </div>
          <div>
            <dt className="font-bold">Flags old sources</dt>
            <dd className="text-body">A source over two years old is marked, because Drupal changes fast.</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-muted">[Open question: whether public Drupal sources, such as drupal.org release notes, can be cited directly.]</p>
      </Card>
      <Card className="px-5 py-5">
        <h2 className="text-xl font-extrabold">Your recent searches</h2>
        {history.length ? (
          <ul className="mt-2 divide-y divide-line">
            {history.map((h) => (
              <li key={h.id} className="py-2.5">
                <Link href={`/search?q=${h.id}`} aria-current={h.id === current?.id ? "true" : undefined} className="font-semibold hover:underline">
                  {h.question}
                </Link>
                <span className="block text-sm text-muted">
                  {formatShortDate(h.createdAt)} ·{" "}
                  {h.covered ? `${h.answer?.sources.length ?? 0} ${h.answer?.sources.length === 1 ? "source" : "sources"}` : "No answer yet"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[15px] text-body">Your searches appear here.</p>
        )}
        <p className="mt-3 text-sm text-muted">Only you can see these.</p>
      </Card>
    </>
  );

  return <Columns main={main} rail={rail} railLabel="How answers work and your searches" />;
}
