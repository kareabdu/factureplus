import type { MetadataRoute } from "next";

import { URL_SITE } from "@/lib/referencement";

/** Pages vitrine indexées ; espace connecté, application (/app), API et liens de PDF exclus. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/", "/app/", "/d/", "/tableau-de-bord", "/produits", "/vendre", "/ventes", "/achats", "/depenses", "/tresorerie",
        "/stock/", "/categories", "/clients", "/fournisseurs", "/parametres", "/equipe", "/journal", "/abonnement",
        "/compte", "/admin", "/plus", "/mot-de-passe-oublie", "/lien-expire",
      ],
    },
    sitemap: `${URL_SITE}/sitemap.xml`,
    host: URL_SITE,
  };
}
