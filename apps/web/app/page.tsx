import type { Metadata } from "next";

import { Accueil } from "@/components/accueil";
import { FAQ_ACCUEIL, jsonLd, schemaApplication, schemaFaq } from "@/lib/referencement";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** Accueil (vitrine) : rendu côté serveur pour les moteurs de recherche, avec les données structurées. */
export default function PageAccueil() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schemaApplication())} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schemaFaq(FAQ_ACCUEIL))} />
      <Accueil />
    </>
  );
}
