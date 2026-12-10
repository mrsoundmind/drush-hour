import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end tests run their own dev server beside yours, so they build into a separate folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  // The name card sits at the foot of the menu, where the dev indicator would cover it.
  devIndicators: { position: "bottom-right" },
  // Opened at 127.0.0.1 rather than localhost, the dev server blocked its own scripts, so pages showed but
  // nothing responded to a click. The public link from a Cloudflare quick tunnel is another origin too.
  allowedDevOrigins: ["127.0.0.1", "*.trycloudflare.com"],
  partialPrefetching: true,
  // Archive was renamed Search: people read "Archive" as archived items. Old links keep working, query included.
  async redirects() {
    return [
      { source: "/archive", destination: "/search", permanent: true },
      // Stories are called articles now. Old links keep working.
      { source: "/stories/:slug", destination: "/articles/:slug", permanent: true },
      // Bid moved from its own page into the live panel under the menu. Old links open the bid dialog on Today.
      { source: "/bid", destination: "/?bid=open", permanent: false },
      // The Desk moved behind the Admin sign-in. Old links keep working, ?tab= included. Not permanent, so browsers
      // do not remember it if the Desk moves again.
      { source: "/desk", destination: "/admin/desk", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
