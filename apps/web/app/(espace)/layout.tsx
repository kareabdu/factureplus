import type { Metadata } from "next";

import { CadreEspace } from "@/components/cadre-espace";

// Espace connecté : rien à indexer
export const metadata: Metadata = { robots: { index: false, follow: false } };

// La session vit dans le navigateur : l'espace s'affiche côté client, sans validation de navigation instantanée.
export const instant = false;

export default function LayoutEspace({ children }: LayoutProps<"/">) {
  return <CadreEspace>{children}</CadreEspace>;
}
