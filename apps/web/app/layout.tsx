import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import { BoutonWhatsApp } from "@/components/bouton-whatsapp";
import { RedirectionMobile } from "@/components/redirection-mobile";
import { SessionProvider } from "@/lib/espace";
import { DESCRIPTION_SITE, URL_SITE } from "@/lib/referencement";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  // Adresse officielle : liens absolus, balises canoniques et images de partage (les autres domaines y renvoient)
  metadataBase: new URL(URL_SITE),
  title: {
    default: "FacturePlus — Logiciel de facturation, stock et caisse au Sénégal",
    template: "%s · FacturePlus",
  },
  description: DESCRIPTION_SITE,
  applicationName: "FacturePlus",
  keywords: [
    "logiciel de facturation", "facture", "proforma", "devis", "gestion de stock", "logiciel de caisse", "ticket de caisse",
    "inventaire", "Sénégal", "Dakar", "FCFA", "Wave", "Orange Money", "WhatsApp", "commerçant", "boutique", "quincaillerie",
  ],
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: "FacturePlus",
    url: URL_SITE,
    title: "FacturePlus — Factures, stock et caisse pour votre commerce",
    description: DESCRIPTION_SITE,
  },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
  // Safari sur iPhone et iPad : bannière « Ouvrir / Obtenir » de l'app FacturePlus de l'App Store
  itunes: { appId: "6836078001" },
  // Écran d'accueil (iOS) si l'utilisateur ajoute le site plutôt que d'installer l'app
  // (icône : app/apple-icon.png)
  appleWebApp: { title: "FacturePlus", capable: true, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Téléphone : contenu jusqu'aux bords (barre d'onglets au-dessus de la barre d'accueil de l'iPhone)
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0b110c" },
  ],
};

// Thème avant le premier affichage : clair par défaut, sombre si choisi, celui de l'appareil si « automatique ».
const scriptTheme = `(function(){var t="clair";try{t=localStorage.getItem("factureplus.theme")||"clair"}catch(e){}if(t!=="auto")document.documentElement.setAttribute("data-theme",t==="sombre"?"sombre":"clair")})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptTheme }} />
      </head>
      <body className="flex min-h-full flex-col">
        <RedirectionMobile />
        <SessionProvider>{children}</SessionProvider>
        <BoutonWhatsApp />
      </body>
    </html>
  );
}
