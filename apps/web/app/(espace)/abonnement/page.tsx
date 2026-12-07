"use client";

import {
  chargerSieges, ECONOMIE_ANNUELLE, formaterMontant, lancerPaiementAbonnement, montantAbonnement, montantSiegesProrata, PRIX_SIEGE, LIBELLES_ETATS_ACCES, LIBELLES_MOYENS_ABONNEMENT, liensOuverturePaiement,
  LIBELLES_STATUTS_PAIEMENT, listerMesPaiements, MOYENS_PAIEMENT_ABONNEMENT, paiementEnCours, PLANS_ABONNEMENT,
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
  // Abonnement par siège : employés de la boutique du propriétaire
  const infoSieges = useDonnees(async () => (role === "proprietaire" ? chargerSieges(supabase, equipeId) : null), [equipeId, role]);
  const [sieges, setSieges] = useState<number | null>(null);
  const [ajout, setAjout] = useState(1);
  const ajoutSieges = params.get("sieges") === "1";
  const [plan, setPlan] = useState<PlanAbonnement>("annuel");
  const [moyen, setMoyen] = useState<MoyenPaiementAbonnement>("wave");
  const [qr, setQr] = useState<string | null>(null);
  const [lienAppli, setLienAppli] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(
    retour === "annule" ? { type: "info", texte: "Paiement annulé. Vous pouvez réessayer." } : null,
  );
  const [chargement, setChargement] = useState(false);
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

  // Paiement en attente : vérification régulière
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void verifier(), 8000);
    return () => clearInterval(minuterie);
  }, [enCours, verifier]);

  if (!profil || !abonnement || !paiements) return <Chargement />;

  // Sièges du renouvellement : ceux déjà payés, au moins les employés actuels
  const siegesRenouvellement = sieges ?? Math.max(profil.sieges_employes ?? 0, infoSieges.donnees?.employes ?? 0);
  const peutAjouter = abonnement.etat === "actif" && !!abonnement.plan && !!profil.abonnement_fin;
  const montantAjout = peutAjouter ? montantSiegesProrata(abonnement.plan!, ajout, profil.abonnement_fin!) : 0;

  async function payer(type: "abonnement" | "sieges" = "abonnement") {
    setMessage(null);
    setChargement(true);
    try {
      const r = await lancerPaiementAbonnement(supabase, {
        plan: type === "sieges" ? abonnement!.plan! : plan, moyen, retour: window.location.origin,
        type, sieges: type === "sieges" ? ajout : siegesRenouvellement,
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
          setChargement(false);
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
    setChargement(false);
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
                <Info libelle="Formule" valeur={abonnement.plan ? PLANS_ABONNEMENT[abonnement.plan].libelle : "—"} />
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

        {peutAjouter && (ajoutSieges || (infoSieges.donnees && infoSieges.donnees.employes > infoSieges.donnees.payes)) && (
          <Carte titre="Ajouter des sièges d'employés" className="lg:col-span-2">
            <p className="mb-3 text-sm text-muted">
              {infoSieges.donnees ? `${infoSieges.donnees.employes} employé(s) pour ${infoSieges.donnees.payes} siège(s) payé(s). ` : ""}
              Chaque siège ajouté est payé au prorata jusqu&apos;au {finTexte}, puis compris dans le renouvellement.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <Compteur valeur={ajout} onChange={setAjout} />
              <Bouton onClick={() => void payer("sieges")} chargement={chargement}>Payer {formaterMontant(montantAjout)}</Bouton>
            </div>
          </Carte>
        )}

        {abonnement.etat !== "admin" && (
          <Carte titre={abonnement.etat === "actif" ? "Prolonger mon abonnement" : "Choisir une formule"}>
            <div className="grid gap-3 sm:grid-cols-2">
              {(Object.keys(PLANS_ABONNEMENT) as PlanAbonnement[]).map((code) => {
                const p = PLANS_ABONNEMENT[code];
                const choisi = plan === code;
                return (
                  <button key={code} type="button" role="radio" aria-checked={choisi} onClick={() => setPlan(code)}
                    className={`flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-colors ${
                      choisi ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40"}`}>
                    <span className="text-sm font-medium">{p.libelle}</span>
                    <span className="montant text-2xl font-semibold">{formaterMontant(p.montant)}</span>
                    <span className="text-xs text-muted">{p.periode}</span>
                    {code === "annuel" && <Badge ton="succes">{formaterMontant(ECONOMIE_ANNUELLE)} d&apos;économie</Badge>}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-muted">
              Tout inclus : factures, proformas et bons de livraison illimités, stock, achats, dépenses, export PDF.
            </p>
            <div className="mt-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Payer avec</span>
                <div role="radiogroup" aria-label="Moyen de paiement" className="grid max-w-sm grid-cols-2 gap-3">
                  {MOYENS_PAIEMENT_ABONNEMENT.map((x) => {
                    const choisi = moyen === x.code;
                    return (
                      <button key={x.code} type="button" role="radio" aria-checked={choisi} onClick={() => setMoyen(x.code)}
                        className={`flex flex-col items-center gap-1.5 rounded-xl border py-3 text-sm font-medium transition-colors ${
                          choisi ? "border-primary bg-primary-soft text-primary ring-1 ring-primary" : "border-border hover:border-primary/40"}`}>
                        <Image src={`/paiement/${x.code === "wave" ? "wave" : "maxit"}.png`} alt="" width={36} height={36} className="size-9 rounded-lg" />
                        {x.libelle}
                      </button>
                    );
                  })}
                </div>
              </div>
              <ChoixSieges valeur={siegesRenouvellement} onChange={setSieges} plan={plan} employes={infoSieges.donnees?.employes ?? 0} />
              <div><Bouton onClick={() => void payer()} chargement={chargement}>Payer {formaterMontant(montantAbonnement(plan, siegesRenouvellement))}</Bouton></div>
            </div>
          </Carte>
        )}
      </div>

      {paiements.length > 0 && (
        <Carte titre="Historique des paiements" className="mt-6" sansMarge>
          <Tableau entetes={[{ libelle: "Date" }, { libelle: "Formule" }, { libelle: "Moyen" }, { libelle: "Statut" }, { libelle: "Montant", droite: true }]}>
            {paiements.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-muted">{new Date(p.paye_le ?? p.created_at).toLocaleDateString("fr-FR")}</td>
                <td className="px-4 py-3">{p.type === "sieges" ? `${p.sieges} siège(s) d'employé` : PLANS_ABONNEMENT[p.plan].libelle}
                  {p.type !== "sieges" && p.sieges ? <span className="text-muted"> + {p.sieges} employé(s)</span> : null}</td>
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

/** Nombre de sièges d'employés inclus dans le paiement de l'abonnement. */
function ChoixSieges({ valeur, onChange, plan, employes }: {
  valeur: number; onChange: (n: number) => void; plan: PlanAbonnement; employes: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Employés (sièges)</span>
      <div className="flex flex-wrap items-center gap-3">
        <Compteur valeur={valeur} onChange={onChange} min={0} />
        <span className="text-sm text-muted">
          {formaterMontant(PRIX_SIEGE[plan])} {PLANS_ABONNEMENT[plan].periode} par employé, en plus du propriétaire
          {employes > valeur ? ` · vous avez ${employes} employé(s)` : ""}
        </span>
      </div>
    </div>
  );
}

function Compteur({ valeur, onChange, min = 1 }: { valeur: number; onChange: (n: number) => void; min?: number }) {
  const bouton = "flex size-9 items-center justify-center rounded-xl border border-border text-lg font-semibold hover:border-primary/50 disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Un de moins" className={bouton} disabled={valeur <= min} onClick={() => onChange(Math.max(min, valeur - 1))}>−</button>
      <span className="chiffre w-8 text-center text-lg font-semibold">{valeur}</span>
      <button type="button" aria-label="Un de plus" className={bouton} disabled={valeur >= 50} onClick={() => onChange(Math.min(50, valeur + 1))}>+</button>
    </div>
  );
}
