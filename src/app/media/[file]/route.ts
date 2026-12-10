// Article pictures from <app>/storage/uploads. Only names Admin generated (32 hex characters and
// .jpg, .png or .webp) are served, so no other file on this computer can be reached through this route.
import { readMedia } from "@/lib/admin/uploads";

export async function GET(_request: Request, ctx: RouteContext<"/media/[file]">) {
  const { file } = await ctx.params;
  const media = await readMedia(file);
  if (!media) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(media.data), {
    headers: {
      "Content-Type": media.type,
      "Content-Length": String(media.data.length),
      // The name never changes for a picture, so it can be kept for a year.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
