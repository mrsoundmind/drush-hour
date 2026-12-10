import { Suspense } from "react";
import { Shell, ShellFallback } from "@/components/shell";
import SiteNotFound from "./(site)/not-found";

// Unknown addresses anywhere get the member site's frame.
export default function NotFound() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>
        <SiteNotFound />
      </Shell>
    </Suspense>
  );
}
