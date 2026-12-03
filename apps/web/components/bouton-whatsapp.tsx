"use client";

import { usePathname } from "next/navigation";

/** Assistance FacturePlus sur WhatsApp (même numéro que la page /assistance) */
export const LIEN_AIDE_WHATSAPP = "https://wa.me/221778339771?text="
  + encodeURIComponent("Bonjour, j'ai besoin d'aide concernant FacturePlus.");

/** Pages sans barre d'onglets en bas de l'écran sur téléphone (les autres sont celles de l'espace de gestion) */
const PAGES_SANS_ONGLETS = ["/", "/connexion", "/inscription", "/mot-de-passe-oublie", "/confidentialite", "/assistance"];

/** Bouton flottant d'aide sur WhatsApp, sur toutes les pages du site (au-dessus de la barre d'onglets sur téléphone). */
export function BoutonWhatsApp() {
  const chemin = usePathname().replace(/\/+$/, "") || "/";
  const avecOnglets = !PAGES_SANS_ONGLETS.includes(chemin);
  return (
    <a href={LIEN_AIDE_WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="Besoin d'aide ? Écrivez-nous sur WhatsApp"
      title="Besoin d'aide ? Écrivez-nous sur WhatsApp"
      className={`group fixed right-4 z-40 flex items-center gap-2 rounded-full bg-[#25D366] p-3 text-white shadow-lg shadow-black/20 transition hover:bg-[#1ebe5b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] print:hidden md:bottom-6 md:right-6 ${
        avecOnglets ? "bottom-[calc(env(safe-area-inset-bottom)+5.5rem)]" : "bottom-[calc(env(safe-area-inset-bottom)+1rem)]"}`}>
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" fill="currentColor">
        <path d="M16.04 3C8.86 3 3.03 8.82 3.03 16c0 2.29.6 4.53 1.74 6.5L3 29l6.68-1.75A12.97 12.97 0 0 0 16.04 29C23.2 29 29 23.18 29 16S23.2 3 16.04 3Zm0 23.62c-1.98 0-3.92-.53-5.61-1.54l-.4-.24-3.96 1.04 1.06-3.86-.26-.4a10.6 10.6 0 0 1-1.63-5.62c0-5.87 4.78-10.64 10.66-10.64A10.64 10.64 0 0 1 26.62 16c0 5.87-4.73 10.62-10.58 10.62Zm5.84-7.96c-.32-.16-1.9-.94-2.2-1.04-.3-.11-.51-.16-.73.16-.21.32-.83 1.04-1.02 1.26-.19.21-.38.24-.7.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.38.48-.56.16-.19.21-.32.32-.54.1-.21.05-.4-.03-.56-.08-.16-.73-1.75-1-2.4-.26-.63-.53-.54-.73-.55h-.62c-.21 0-.56.08-.86.4-.3.32-1.13 1.1-1.13 2.69 0 1.58 1.16 3.12 1.32 3.33.16.21 2.27 3.47 5.5 4.87.77.33 1.37.53 1.84.68.77.25 1.47.21 2.03.13.62-.09 1.9-.78 2.17-1.53.27-.75.27-1.4.19-1.53-.08-.13-.29-.21-.61-.37Z" />
      </svg>
      <span className="hidden pr-1 text-sm font-semibold sm:inline">Besoin d&apos;aide ?</span>
    </a>
  );
}
