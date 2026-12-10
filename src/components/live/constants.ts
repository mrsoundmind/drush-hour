// Shared by the live room's client components and its server actions.
import type { ReplyTag } from "@/db/schema";

// The four rubric tags, in the boards' order.
export const TAG_LABELS: { tag: ReplyTag; label: string }[] = [
  { tag: "helped", label: "Helped me" },
  { tag: "backed", label: "Backed up" },
  { tag: "new", label: "New to me" },
  { tag: "changed", label: "Changed my view" },
];

// Slide photos: the same limits the route checks.
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
