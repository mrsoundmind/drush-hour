// Settings, "Download your data" (AC-04): everything Drush Hour holds about the signed-in member, as one JSON file.
// Only ever the signed-in member's own data; signed out, it goes to sign-in and comes back to Settings.
import { exportAccountData } from "@/lib/account";
import { utcDate } from "@/lib/dates";
import { getViewer } from "@/lib/viewer";

export async function GET(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return Response.redirect(new URL("/sign-in?next=%2Fsettings%23data", req.url), 303);
  const data = await exportAccountData(viewer.id);
  if (!data) return new Response("No account here any more.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="drush-hour-data-${utcDate()}.json"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
