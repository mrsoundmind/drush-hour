import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { siteUrl } from "@/lib/feeds";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  // Absolute links for share previews and canonical URLs; the feeds are listed for readers that look for them.
  metadataBase: new URL(siteUrl()),
  alternates: {
    types: {
      "application/rss+xml": "/rss.xml",
      "application/feed+json": "/feed.json",
    },
  },
  title: { default: "Drush Hour", template: "%s · Drush Hour" },
  description: "Drupal news, picked by editors and ordered by what you follow.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${inter.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
