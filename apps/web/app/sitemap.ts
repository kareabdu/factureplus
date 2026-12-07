import type { MetadataRoute } from "next";

import { PAGES_VITRINE, URL_SITE } from "@/lib/referencement";

export default function sitemap(): MetadataRoute.Sitemap {
  const page = (chemin: string, priority: number, changeFrequency: "weekly" | "monthly" | "yearly" = "monthly") =>
    ({ url: `${URL_SITE}${chemin}`, changeFrequency, priority });
  return [
    page("", 1, "weekly"),
    ...PAGES_VITRINE.map((p) => page(p.href, 0.9)),
    page("/inscription", 0.6),
    page("/connexion", 0.4),
    page("/assistance", 0.5),
    page("/confidentialite", 0.2, "yearly"),
    page("/conditions", 0.2, "yearly"),
  ];
}
