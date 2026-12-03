import type { MetadataRoute } from "next";

/**
 * Manifeste d'application web : « Ajouter à l'écran d'accueil » / « Installer l'application » (Android surtout).
 * L'application installée ouvre la version application (/app, même présentation que l'app mobile).
 * Aussi lié depuis /app (scripts/exporter-app-web.mjs). Icônes : public/icone-*.png (tirées de l'icône de l'app).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app/",
    name: "FacturePlus",
    short_name: "FacturePlus",
    description: "Factures, proformas, bons de livraison et stock pour les commerçants.",
    lang: "fr",
    start_url: "/app/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f6f4",
    theme_color: "#f4f6f4",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icone-adaptable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Raccourcis (appui long sur l'icône)
    shortcuts: [
      { name: "Nouvelle facture", short_name: "Facture", url: "/app/document/editer?type=facture", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
      { name: "Produits", url: "/app/produits", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
      { name: "Ventes", url: "/app/ventes", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
