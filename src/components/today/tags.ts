// The four rubric tags on a reply, in the boards' order. Shared by the server cards and the client buttons.
import { BookCheck, HandHeart, Lightbulb, RefreshCw, type LucideIcon } from "lucide-react";
import type { ReplyTag } from "@/db/schema";

export const TAGS: { tag: ReplyTag; label: string; Icon: LucideIcon }[] = [
  { tag: "helped", label: "Helped me", Icon: HandHeart },
  { tag: "backed", label: "Backed up", Icon: BookCheck },
  { tag: "new", label: "New to me", Icon: Lightbulb },
  { tag: "changed", label: "Changed my view", Icon: RefreshCw },
];
