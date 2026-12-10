// DS-02: crawlers may read the public site and its feeds. Admin, the development pages, private follows feeds,
// sign-in, and every page that is one member's own stay out.
import type { MetadataRoute } from "next";
import { absUrl } from "@/lib/feeds";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/dev", "/feeds/", "/api/", "/settings", "/notifications", "/search", "/follows", "/welcome", "/sign-in", "/email/", "/go/"],
    },
    sitemap: absUrl("/sitemap.xml"),
  };
}
