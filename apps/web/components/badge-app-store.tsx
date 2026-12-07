/** Fiche de l'app sur l'App Store (sans pays : Apple ouvre la boutique du visiteur). */
export { LIEN_APP_STORE } from "@/lib/referencement";
import { LIEN_APP_STORE } from "@/lib/referencement";

/**
 * Badge officiel d'Apple « Télécharger dans l'App Store » (version française, noire), tel que fourni par
 * Apple Marketing Tools : public/badge-app-store.svg, à ne pas modifier (règles d'utilisation d'Apple).
 */
export function BadgeAppStore({ className = "" }: { className?: string }) {
  return (
    <a href={LIEN_APP_STORE} target="_blank" rel="noopener noreferrer" className={`inline-block shrink-0 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG officiel servi tel quel depuis public/ */}
      <img src="/badge-app-store.svg" alt="Télécharger dans l'App Store" width={139} height={44} className="h-11 w-auto" />
    </a>
  );
}
