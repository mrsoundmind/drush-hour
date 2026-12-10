// Admin, Edit: the Write form for an article that exists. "Review and publish" opens here too.
import { Bot, Info } from "lucide-react";
import Link from "next/link";
import { ArticleDraftProvider } from "@/components/admin/article-draft";
import { ArticleForm } from "@/components/admin/article-form";
import { AtAGlance } from "@/components/admin/at-a-glance";
import { AdminFrame } from "@/components/admin/frame";
import { WriteHelpPanel } from "@/components/admin/write-help-panel";
import { Card } from "@/components/ui";
import { adminStatus, TOPIC_NAMES } from "@/lib/admin/article-status";
import { getArticle, tabCounts } from "@/lib/admin/articles";
import { describeWhen, toLocalInput } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "Edit article" };

const FROM: Record<string, { text: string; claude: boolean }> = {
  "upload-claude": { text: "Uploaded as a draft. Claude wrote the headline and summary: check them against the original, then publish.", claude: true },
  upload: { text: "Uploaded as a draft. Write the headline and summary, then publish.", claude: false },
};

export default async function EditArticlePage({ params, searchParams }: PageProps<"/admin/articles/[id]/edit">) {
  const { id: raw } = await params;
  const valid = /^\d{1,9}$/.test(raw);
  const admin = await requireAdmin(valid ? `/admin/articles/${raw}/edit` : "/admin");
  const [sp, tabs, article] = await Promise.all([searchParams, tabCounts(), valid ? getArticle(Number(raw)) : null]);

  if (!article) {
    return (
      <AdminFrame name={admin.name} active="articles" counts={tabs} aside={<AtAGlance />}>
        <Card className="px-6 py-6">
          <h2 className="text-[19px] font-extrabold tracking-tight">That article is not here</h2>
          <p className="mt-2 text-[15px] text-body">It may have been moved to the Bin, or deleted for good.</p>
          <p className="mt-4 flex gap-4 text-[15px] font-bold">
            <Link href="/admin" className="text-accent hover:underline">
              All articles
            </Link>
            <Link href="/admin/bin" className="text-accent hover:underline">
              Open the Bin
            </Link>
          </p>
        </Card>
      </AdminFrame>
    );
  }

  const now = new Date();
  const status = adminStatus(article, now);
  const topics: string[] = [...TOPIC_NAMES];
  if (article.topic && !topics.includes(article.topic)) topics.push(article.topic);
  const from = typeof sp.from === "string" ? FROM[sp.from] : undefined;

  return (
    <ArticleDraftProvider initial={{ title: article.title, summary: article.summary, body: article.body, sourceUrl: article.sourceUrl }}>
      <AdminFrame
        name={admin.name}
        active={sp.back === "claude" ? "claude" : "articles"}
        counts={tabs}
        aside={
          <>
            <WriteHelpPanel />
            <AtAGlance />
          </>
        }
      >
        {from ? (
          <p role="status" className="mb-4 flex items-start gap-3 rounded-[20px] border border-accent-line bg-accent-soft px-5 py-3 text-[15px] leading-snug text-ink">
            {from.claude ? <Bot aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-accent-deep" /> : <Info aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-accent-deep" />}
            {from.text}
          </p>
        ) : null}
        <ArticleForm
          key={article.updatedAt.toISOString()}
          topics={topics}
          defaultTopic={null}
          back={sp.back === "claude" ? "claude" : undefined}
          article={{
            id: article.id,
            version: article.updatedAt.toISOString(),
            status,
            stateText: describeWhen({ ...article, status }, now),
            topic: article.topic,
            imageUrl: article.imageUrl,
            imageAlt: article.imageAlt ?? "",
            goLiveAt: status === "scheduled" ? toLocalInput(article.publishedAt) : "",
            byClaude: article.byClaude,
            kind: article.kind,
            forecastConfidence: article.forecastConfidence ?? "",
            forecastDue: article.forecastDue ?? "",
            forecastOutcome: article.forecastOutcome ?? "",
            forecastOutcomeNote: article.forecastOutcomeNote ?? "",
            consentNote: article.consentNote ?? "",
          }}
        />
        <div className="mt-4 xl:hidden">
          <WriteHelpPanel />
        </div>
      </AdminFrame>
    </ArticleDraftProvider>
  );
}
