// Admin, Write (Admin-Write board): a new article, with writing help from Claude beside the form.
import { ArticleDraftProvider } from "@/components/admin/article-draft";
import { ArticleForm } from "@/components/admin/article-form";
import { AtAGlance } from "@/components/admin/at-a-glance";
import { AdminFrame } from "@/components/admin/frame";
import { WriteHelpPanel } from "@/components/admin/write-help-panel";
import { TOPIC_NAMES } from "@/lib/admin/article-status";
import { tabCounts } from "@/lib/admin/articles";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "New article" };

export default async function WritePage() {
  const admin = await requireAdmin("/admin/write");
  const tabs = await tabCounts();
  return (
    <ArticleDraftProvider initial={{ title: "", summary: "", body: "", sourceUrl: "" }}>
      <AdminFrame
        name={admin.name}
        active="articles"
        counts={tabs}
        aside={
          <>
            <WriteHelpPanel />
            <AtAGlance />
          </>
        }
      >
        <ArticleForm topics={[...TOPIC_NAMES]} defaultTopic={TOPIC_NAMES[0]} />
        {/* The right column is hidden on narrow screens, so the writing help follows the form there. */}
        <div className="mt-4 xl:hidden">
          <WriteHelpPanel />
        </div>
      </AdminFrame>
    </ArticleDraftProvider>
  );
}
