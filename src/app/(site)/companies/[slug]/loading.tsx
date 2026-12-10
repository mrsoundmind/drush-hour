// Each page renders per request. This boundary lets navigation show the page frame at once.
import { MainSkeleton } from "@/components/shell";

export default function Loading() {
  return (
    <>
      <MainSkeleton />
      <div aria-hidden className="flex-[0_0_350px]" />
    </>
  );
}
