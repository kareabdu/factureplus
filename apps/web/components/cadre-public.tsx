"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { BadgeAppStore } from "@/components/badge-app-store";
import { Icone, type NomIcone } from "@/components/icones";
import { PixelMeta } from "@/components/pixel-meta";
import { Chargement, Logo } from "@/components/ui";
import { destinationApresConnexion } from "@/lib/apres-connexion";
import { useSession } from "@/lib/espace";

const ATOUTS: { icone: NomIcone; titre: string; texte: string }[] = [
  { icone: "produits", titre: "Stock en temps réel", texte: "Entrées, sorties, alertes de réapprovisionnement et inventaires." },
  { icone: "ventes", titre: "Factures en un instant", texte: "Proformas, factures, bons de livraison, Wave et Orange Money." },
  { icone: "achats", titre: "Achats fournisseurs", texte: "Réceptions, coûts d'achat et marges toujours à jour." },
];

/** Pages accessibles sans connexion. */
export function CadrePublic({ children }: { children: ReactNode }) {
  const { session, chargement } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!chargement && session) router.replace(destinationApresConnexion());
  }, [chargement, session, router]);

  // Le formulaire est rendu même pendant la lecture de la session (rendu serveur et navigation instantanés) ;
  // un utilisateur déjà connecté est redirigé dès que la session est connue.
  if (session) return <Chargement />;

  return (
    <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <PixelMeta />
      <aside className="relative hidden overflow-hidden bg-panneau p-10 text-panneau-texte lg:flex lg:flex-col">
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 top-1/3 size-96 rounded-full bg-accent/20 blur-3xl" />
        <Logo inverse className="relative" />
        <div className="relative my-auto max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">Votre stock et vos ventes, toujours sous la main.</h2>
          <ul className="mt-8 flex flex-col gap-5">
            {ATOUTS.map((a) => (
              <li key={a.titre} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/5 text-accent ring-1 ring-panneau-bordure">
                  <Icone nom={a.icone} />
                </span>
                <span>
                  <span className="block font-medium text-white">{a.titre}</span>
                  <span className="block text-sm text-panneau-discret">{a.texte}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-3">
          <BadgeAppStore />
          <span className="text-xs text-panneau-discret">Aussi sur iPhone et iPad.</span>
        </div>
      </aside>
      <div className="flex flex-col items-center justify-center px-4 py-10 sm:py-16">
        <Logo className="mb-8 lg:hidden" />
        <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 shadow-carte sm:p-8">{children}</div>
      </div>
    </div>
  );
}
