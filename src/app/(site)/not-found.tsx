import Link from "next/link";
import { Columns } from "@/components/shell";
import { Card, PageHeader } from "@/components/ui";

export default function NotFound() {
  return (
    <Columns
      main={
        <>
          <PageHeader title="Not found" />
          <div className="px-3 py-3">
            <Card className="px-5 py-6">
              <h2 className="text-xl font-extrabold">This page is not here</h2>
              <p className="mt-2 text-[15px] text-body">It may not be published yet, or the link is wrong.</p>
              <p className="mt-4">
                <Link href="/" className="font-bold text-accent hover:underline">
                  Back to Today
                </Link>
              </p>
            </Card>
          </div>
        </>
      }
    />
  );
}
