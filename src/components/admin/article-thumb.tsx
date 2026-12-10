// The article's picture, or a plain topic tile when it has none. Decorative: the title sits beside it.
import Image from "next/image";
import { topicShort } from "@/lib/admin/article-status";

export function ArticleThumb({ imageUrl, topic, size = "md", faded = false }: { imageUrl: string | null; topic: string | null; size?: "md" | "sm"; faded?: boolean }) {
  const box = size === "md" ? "h-[84px] w-[128px] rounded-[14px]" : "h-16 w-24 rounded-xl";
  const fade = faded ? "opacity-50 grayscale" : "";
  if (imageUrl) {
    return (
      <Image
        src={imageUrl}
        alt=""
        width={size === "md" ? 128 : 96}
        height={size === "md" ? 84 : 64}
        unoptimized
        className={`${box} ${fade} shrink-0 border border-line object-cover`}
      />
    );
  }
  return (
    <div aria-hidden className={`${box} ${fade} flex shrink-0 flex-col justify-between overflow-hidden border border-accent-line bg-accent-soft px-3 py-2.5 text-accent-deep`}>
      {size === "md" ? <span className="truncate text-[10.5px] font-bold tracking-[0.06em] uppercase">{topic ?? "No topic yet"}</span> : <span />}
      <span className={`${size === "md" ? "text-2xl" : "text-lg"} leading-none font-extrabold tracking-tight`}>{topicShort(topic)}</span>
    </div>
  );
}
