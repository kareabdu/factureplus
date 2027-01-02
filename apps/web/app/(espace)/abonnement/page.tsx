"use client";

import {
  chargerSieges, FORMULES, formaterMontant, formulePour, lancerPaiementAbonnement, ORDRE_FORMULES, type FormuleAbonnement, LIBELLES_ETATS_ACCES, LIBELLES_MOYENS_ABONNEMENT, liensOuverturePaiement,
  LIBELLES_STATUTS_PAIEMENT, listerMesPaiements, MOYENS_PAIEMENT_ABONNEMENT, paiementEnCours, planParDefaut, PLANS_ABONNEMENT,
  TONS_ETATS_ACCES, verifierPaiementAbonnement, type MoyenPaiementAbonnement, type PlanAbonnement,
} from "@factureplus/core";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";

import { signalerAbonnementsMeta } from "@/components/pixel-meta";
import { Alerte, Badge, Bouton, Carte, Chargement, EnTetePage, Info, Tableau } from "@/components/ui";
import { useDonnees, useEquipe, useSession } from "@/lib/espace";
import { supabase } from "@/lib/supabase";

export default function PageAbonnement() {
  return <Suspense fallback={<Chargement />}><Abonnement /></Suspense>;
}

type Message = { type: "succes" | "erreur" | "info"; texte: string };

function Abonnement() {
  const params = useSearchParams();
  const router = useRouter();
  const retour = params.get("paiement");
  const { userId } = useSession();
  const { profil, abonnement, rafraichir, equipeId, role } = useEquipe();
  // Formule selon le nombre d'utilisateurs : employés de la boutique du propriétaire
  const infoEquipe = useDonnees(async () => (role === "proprietaire" ? chargerSieges(supabase, equipeId) : null), [equipeId, role]);
  const [formuleChoisie, setFormule] = useState<FormuleAbonnement | null>(null);
  // Période choisie ; sinon celle du dernier paiement réussi (renouvellement en un geste), ou le mensuel
  const [planChoisi, setPlan] = useState<PlanAbonnement | null>(null);
  // Moyen du paiement en cours de lancement (un bouton par moyen : choisir et payer en un seul geste)
  const [moyenLance, setMoyenLance] = useState<MoyenPaiementAbonnement | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [lienAppli, setLienAppli] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(
    retour === "annule" ? { type: "info", texte: "Paiement annulé. Vous pouvez réessayer." } : null,
  );
  const { donnees: paiements, recharger } = useDonnees(() => listerMesPaiements(supabase, userId!), [userId]);
  const enCours = paiementEnCours(paiements ?? []);
  // Pixel Meta : abonnement payé (une fois par paiement, si le visiteur a accepté la mesure)
  useEffect(() => { if (paiements) signalerAbonnementsMeta(paiements); }, [paiements]);
  const verification = useRef(false);

  const verifier = useCallback(async (silencieux = true) => {
    if (verification.current) return;
    verification.current = true;
    try {
      const r = await verifierPaiementAbonnement(supabase);
      if (r.actif) {
        setQr(null);
        setMessage({ type: "succes", texte: "Paiement confirmé : votre abonnement est actif. Merci !" });
        await rafraichir();
      } else if (!silencieux) {
        setMessage({ type: "info", texte: "Paiement pas encore confirmé. Réessayez dans un instant." });
      }
      await recharger();
    } catch (e) {
      if (!silencieux) setMessage({ type: "erreur", texte: (e as Error).message });
    } finally {
      verification.current = false;
    }
  }, [rafraichir, recharger]);

  // Retour de la page de paiement : vérification puis URL nettoyée
  useEffect(() => {
    if (!retour) return;
    const t = setTimeout(() => {
      if (retour === "succes") void verifier(false);
      router.replace("/abonnement");
    }, 0);
    return () => clearTimeout(t);
  }, [retour, verifier, router]);

  // Retour arrière depuis la page de paiement (page restituée par le navigateur) : boutons de paiement de nouveau actifs
  useEffect(() => {
    const reprise = (e: PageTransitionEvent) => { if (e.persisted) setMoyenLance(null); };
    window.addEventListener("pageshow", reprise);
    return () => window.removeEventListener("pageshow", reprise);
  }, []);

  // Paiement en attente : vérification régulière
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void verifier(), 8000);
    return () => clearInterval(minuterie);
  }, [enCours, verifier]);

  if (!profil || !abonnement || !paiements) return <Chargement />;

  // Formule proposée : celle en cours, ou la plus petite qui accepte les employés actuels
  const employes = infoEquipe.donnees?.employes ?? 0;
  const actuelle = abonnement.etat === "actif" ? profil.abonnement_formule ?? "solo" : null;
  const formule: FormuleAbonnement = formuleChoisie
    ?? (actuelle && ORDRE_FORMULES.indexOf(actuelle) >= ORDRE_FORMULES.indexOf(formulePour(employes)) ? actuelle : formulePour(employes));

  const plan: PlanAbonnement = planChoisi ?? planParDefaut(paiements);

  async function payer(moyen: MoyenPaiementAbonnement) {
    if (moyenLance) return;
    setMessage(null);
    setMoyenLance(moyen);
    try {
      const r = await lancerPaiementAbonnement(supabase, {
        plan, formule, moyen, retour: window.location.origin,
      });
      await recharger();
      const liens = liensOuverturePaiement(moyen, r);
      setLienAppli(moyen === "orange_maxit" ? liens.find((l) => !l.startsWith("http")) ?? null : null);
      // Téléphone : ouvre directement l'application (Max It ou Wave).
      // Ordinateur : les liens d'application ne s'ouvrent pas, on préfère le QR code puis la page de paiement.
      const telephoneMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      const cible = telephoneMobile ? liens[0] : (r.qr_code ? null : liens.find((l) => l.startsWith("http")));
      if (cible) {
        window.location.href = cible;
        if (!cible.startsWith("http")) {
          // Lien d'application : la page reste affichée (repli QR code si l'application n'est pas installée)
          if (r.qr_code) setQr(r.qr_code);
          setMessage({ type: "info", texte: "Terminez le paiement dans Max It, puis revenez ici : l'abonnement s'activera automatiquement." });
          setMoyenLance(null);
        }
        return;
      }
      if (r.qr_code) {
        setQr(r.qr_code);
        setMessage({ type: "info", texte: "Scannez ce QR code avec Max It. L'abonnement s'activera automatiquement." });
      } else {
        setMessage({ type: "erreur", texte: "Réponse inattendue du service de paiement. Réessayez." });
      }
    } catch (e) {
      setMessage({ type: "erreur", texte: (e as Error).message });
    }
    setMoyenLance(null);
  }

  const finTexte = abonnement.fin?.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <EnTetePage titre="Abonnement" description="Paiement sécurisé par Wave ou Max It (Unitech Pay)." />
      {message && <div className="mb-4"><Alerte type={message.type}>{message.texte}</Alerte></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col gap-6">
          <Carte titre="Mon accès" action={<Badge ton={TONS_ETATS_ACCES[abonnement.etat]}>{LIBELLES_ETATS_ACCES[abonnement.etat]}</Badge>}>
            {abonnement.etat === "admin" && <p className="text-sm text-muted">Administrateur : accès permanent, sans abonnement.</p>}
            {abonnement.etat === "actif" && (
              <>
                <Info libelle="Formule" valeur={`${FORMULES[profil.abonnement_formule ?? "solo"].libelle} · ${abonnement.plan ? PLANS_ABONNEMENT[abonnement.plan].libelle : "—"}`} />
                <Info libelle="Jusqu'au" valeur={finTexte} fort />
              </>
            )}
            {abonnement.etat === "essai" && <Info libelle="Essai gratuit jusqu'au" valeur={finTexte} fort />}
            {abonnement.etat === "expire" && (
              <p className="text-sm text-muted">
                Vos données restent consultables, mais vous ne pouvez plus rien créer ni modifier. Abonnez-vous pour tout débloquer.
              </p>
            )}
          </Carte>

          {enCours && (
            <Carte titre="Paiement en attente">
              <p className="mb-3 text-sm text-muted">
                {PLANS_ABONNEMENT[enCours.plan].libelle} · {formaterMontant(enCours.montant)} · {LIBELLES_MOYENS_ABONNEMENT[enCours.moyen]}.
                La confirmation arrive en général en quelques secondes.
              </p>
              <Bouton variante="secondaire" onClick={() => void verifier(false)}>J&apos;ai payé, vérifier</Bouton>
            </Carte>
          )}

          {qr && (
            <Carte titre="QR code Max It">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="QR code de paiement Max It" className="mx-auto size-56"
                src={qr.startsWith("http") || qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} />
              {lienAppli && (
                <a href={lienAppli} className="mt-4 flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-on-primary">
                  Ouvrir Max It
                </a>
              )}
            </Carte>
          )}
        </div>

        {abonnement.etat !== "admin" && (
          <Carte titre={abonnement.etat === "actif" ? "Prolonger ou changer de formule" : "Choisir une formule"}>
            <div className="mb-4 flex justify-center">
              <div role="radiogroup" aria-label="Période" className="inline-flex gap-1 rounded-xl border border-border bg-surface-retrait p-1">
                {(Object.keys(PLANS_ABONNEMENT) as PlanAbonnement[]).map((code) => (
                  <button key={code} type="button" role="radio" aria-checked={plan === code} onClick={() => setPlan(code)}
                    className={`h-8 rounded-lg px-4 text-sm font-medium ${plan === code ? "bg-surface shadow-sm ring-1 ring-border" : "text-muted"}`}>
                    {PLANS_ABONNEMENT[code].libelle}{code === "annuel" ? " (2 mois offerts)" : ""}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {ORDRE_FORMULES.map((code) => {
                const f = FORMULES[code];
                const choisi = formule === code;
                const tropPetite = employes > f.utilisateurs - 1;
                return (
                  <button key={code} type="button" role="radio" aria-checked={choisi} onClick={() => setFormule(code)}
                    className={`flex min-w-0 flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-colors ${
                      choisi ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40"}`}>
                    <span className="flex w-full flex-wrap items-center justify-between gap-1 text-sm font-medium">
                      {f.libelle}{actuelle === code && <Badge ton="info">Actuelle</Badge>}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-x-1">
                      <span className="montant text-xl font-semibold xl:text-2xl">{formaterMontant(f.prix[plan], null)}</span>
                      <span className="text-sm font-medium text-muted">FCFA</span>
                    </span>
                    <span className="text-xs text-muted">{PLANS_ABONNEMENT[plan].periode} · {f.description}</span>
                    {tropPetite && <span className="text-xs text-danger">Vous avez {employes} employé(s) : ils seraient en lecture seule</span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                Payer {formaterMontant(FORMULES[formule].prix[plan])} · {FORMULES[formule].libelle} {PLANS_ABONNEMENT[plan].libelle.toLowerCase()} avec
              </span>
              <div className="grid max-w-sm grid-cols-2 gap-3">
                {MOYENS_PAIEMENT_ABONNEMENT.map((x) => {
                  const lance = moyenLance === x.code;
                  return (
                    <button key={x.code} type="button" onClick={() => void payer(x.code)} disabled={!!moyenLance} aria-busy={lance}
                      aria-label={`Payer ${formaterMontant(FORMULES[formule].prix[plan])} avec ${x.libelle}`}
                      className="flex flex-col items-center gap-1.5 rounded-xl border-2 border-primary bg-primary-soft py-3 text-sm font-medium text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-60">
                      {lance ? <span className="size-9 animate-spin rounded-full border-2 border-current border-t-transparent" />
                        : <Image src={`/paiement/${x.code === "wave" ? "wave" : "maxit"}.png`} alt="" width={36} height={36} className="size-9 rounded-lg" />}
                      {x.libelle}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-3 text-sm text-muted">
              Tout inclus dans chaque formule ; seuls changent le nombre d&apos;utilisateurs (vous compris) et de boutiques ou dépôts.
              {actuelle ? " Un changement de formule s'applique dès le paiement ; les jours déjà payés s'ajoutent à la fin." : ""}
            </p>
          </Carte>
        )}
      </div>

      {paiements.length > 0 && (
        <Carte titre="Historique des paiements" className="mt-6" sansMarge>
          <Tableau entetes={[{ libelle: "Date" }, { libelle: "Formule" }, { libelle: "Moyen" }, { libelle: "Statut" }, { libelle: "Montant", droite: true }]}>
            {paiements.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-muted">{new Date(p.paye_le ?? p.created_at).toLocaleDateString("fr-FR")}</td>
                <td className="px-4 py-3">{FORMULES[p.formule ?? "solo"].libelle} · {PLANS_ABONNEMENT[p.plan].libelle}</td>
                <td className="px-4 py-3 text-muted">{LIBELLES_MOYENS_ABONNEMENT[p.moyen]}</td>
                <td className="px-4 py-3">
                  <Badge ton={p.statut === "paye" ? "succes" : p.statut === "en_attente" ? "attention" : "neutre"}>{LIBELLES_STATUTS_PAIEMENT[p.statut]}</Badge>
                </td>
                <td className="montant px-4 py-3 text-right">{formaterMontant(p.montant)}</td>
              </tr>
            ))}
          </Tableau>
        </Carte>
      )}
    </>
  );
}
