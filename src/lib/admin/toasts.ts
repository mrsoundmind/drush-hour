// The messages Admin shows after a redirect from Write or Upload. Only these fixed texts are ever shown from the address.
import { whenUtc } from "./format";

const TOASTS: Record<string, string> = {
  published: "Published. It is live on Today and in search.",
  draft: "Saved as a draft. Only staff can see it.",
  saved: "Saved.",
  corrected: "Saved. The correction now shows on the article.",
};

export function toastText(
  sp: Record<string, string | string[] | undefined>,
): string | null {
  const key = typeof sp.toast === "string" ? sp.toast : "";
  if (key === "scheduled") {
    const at = typeof sp.at === "string" ? new Date(sp.at) : null;
    return at && !Number.isNaN(at.getTime())
      ? `Scheduled. It goes live ${whenUtc(at)}.`
      : "Scheduled.";
  }
  return TOASTS[key] ?? null;
}
