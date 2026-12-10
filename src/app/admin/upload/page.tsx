// Admin, Upload: a Word, Markdown, text or HTML file, or a link, becomes a draft.
import { AtAGlance } from "@/components/admin/at-a-glance";
import { AdminFrame } from "@/components/admin/frame";
import { UploadForm } from "@/components/admin/upload-form";
import { tabCounts } from "@/lib/admin/articles";
import { requireAdmin } from "@/lib/admin/session";

export const metadata = { title: "Upload" };

export default async function UploadPage() {
  const admin = await requireAdmin("/admin/upload");
  const tabs = await tabCounts();
  return (
    <AdminFrame name={admin.name} active="articles" counts={tabs} aside={<AtAGlance />}>
      <UploadForm />
    </AdminFrame>
  );
}
