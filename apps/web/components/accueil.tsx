"use client";

import { FORMULES, ORDRE_FORMULES, PLANS_ABONNEMENT, formaterMontant, type PlanAbonnement } from "@factureplus/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { BadgeAppStore } from "@/components/badge-app-store";
import { Icone, type NomIcone } from "@/components/icones";
import { PixelMeta } from "@/components/pixel-meta";
import { Chargement, LienBouton } from "@/components/ui";
import { destinationApresConnexion } from "@/lib/apres-connexion";
import { useSession } from "@/lib/espace";
import { FAQ_ACCUEIL, PAGES_VITRINE } from "@/lib/referencement";

const FONCTIONS: { icone: NomIcone; titre: string; texte: string }[] = [
  { icone: "ventes", titre: "Factures, proformas, bons de livraison", texte: "Des documents propres à votre nom, avec votre logo et votre signature, numérotés sans trou." },
  { icone: "telecharger", titre: "Envoyés par WhatsApp", texte: "Le PDF part en un geste, avec un lien court que votre client ouvre sans application." },
  { icone: "produits", titre: "Stock toujours juste", texte: "Chaque vente et chaque achat met le stock à jour. Alertes de stock bas et de rupture." },
  { icone: "achats", titre: "Achats et fournisseurs", texte: "Réceptions de marchandise, coûts d'achat et marges calculés pour vous." },
  { icone: "accueil", titre: "Tableau de bord", texte: "Ventes, encaissements et valeur du stock, d'un coup d'œil, jour après jour." },
  { icone: "caisse", titre: "Caisse et ticket de caisse", texte: "Vente au comptoir en quelques touches, monnaie rendue calculée, ticket 58 ou 80 mm imprimé ou envoyé." },
  { icone: "tresorerie", titre: "Caisse, Wave, Orange Money", texte: "Le solde de chaque compte, les apports, retraits et la clôture de caisse en fin de journée." },
  { icone: "equipe", titre: "Plusieurs vendeurs", texte: "Invitez vos employés : chacun vend avec son compte, sans voir vos prix d'achat ni vos marges." },
  { icone: "importer", titre: "Import Excel", texte: "Votre catalogue existant importé en une fois depuis un fichier Excel ou CSV." },
];


const ETAPES = [
  { titre: "Créez votre compte", texte: "Avec votre e-mail ou Google. Ajoutez votre logo et vos coordonnées." },
  { titre: "Ajoutez vos produits", texte: "Un par un, au scanner de code-barres ou par import Excel." },
  { titre: "Vendez et facturez", texte: "Une facture en quelques secondes, envoyée par WhatsApp, le stock suit." },
];

/** Titre de section : petit sur-titre vert, titre et texte d'introduction. */
function EnTeteSection({ surTitre, titre, children }: { surTitre: string; titre: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">{surTitre}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{titre}</h2>
      {children && <p className="mt-4 text-muted">{children}</p>}
    </div>
  );
}

/** Aperçu de l'application (données d'exemple) : facture, alerte de stock et envoi WhatsApp. */
function Apercu() {
  const lignes = [
    { nom: "Riz parfumé 25 kg", q: 4, pu: 17500 },
    { nom: "Huile 5 L", q: 6, pu: 6500 },
    { nom: "Sucre en morceaux", q: 10, pu: 900 },
  ];
  const total = lignes.reduce((s, l) => s + l.q * l.pu, 0);
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden="true">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-primary/25 via-accent/10 to-transparent blur-2xl" />
      {/* Facture */}
      <div className="rounded-3xl border border-border bg-surface p-5 shadow-carte sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">Facture</p>
            <p className="mt-0.5 text-lg font-semibold">FAC-2026-0142</p>
          </div>
          <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">Payée</span>
        </div>
        <div className="mt-4 rounded-2xl bg-surface-retrait px-4 py-3 text-sm">
          <span className="text-muted">Client</span>
          <span className="float-right font-medium">Boutique Exemple</span>
        </div>
        <ul className="mt-4 divide-y divide-border text-sm">
          {lignes.map((l) => (
            <li key={l.nom} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-medium">{l.nom}</span>
                <span className="montant text-xs text-muted">{l.q} × {formaterMontant(l.pu)}</span>
              </span>
              <span className="montant shrink-0 font-medium">{formaterMontant(l.q * l.pu)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center justify-between border-t border-border pt-4">
          <span className="font-medium">Total</span>
          <span className="montant text-xl font-semibold text-primary">{formaterMontant(total)}</span>
        </div>
      </div>
      {/* Alerte de stock */}
      <div className="absolute -left-3 -top-6 flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 shadow-carte sm:-left-10">
        <span className="grid size-9 place-items-center rounded-xl bg-warning-soft text-warning"><Icone nom="alerte" taille={18} /></span>
        <span className="text-sm">
          <span className="block font-semibold">Stock bas</span>
          <span className="block text-xs text-muted">Huile 5 L : 3 restants</span>
        </span>
      </div>
      {/* Envoi WhatsApp */}
      <div className="absolute -bottom-10 -right-2 flex items-center gap-3 rounded-2xl bg-[#1f8f4e] px-4 py-3 text-white shadow-lg sm:-right-8">
        <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .2-3.4-.7-2.8-1.1-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.4z" />
        </svg>
        <span className="text-sm">
          <span className="block font-semibold">Facture envoyée</span>
          <span className="block text-xs text-white/80">PDF par WhatsApp</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Page d'accueil publique : présentation de FacturePlus et liens légaux (exigés notamment par Google
 * pour l'écran de consentement). Un utilisateur connecté est envoyé vers son tableau de bord.
 */
export function Accueil() {
  const { session, chargement } = useSession();
  const router = useRouter();
  const [periode, setPeriode] = useState<PlanAbonnement>("mensuel");

  useEffect(() => {
    // Retour de la connexion Google (qui revient sur l'accueil) : page demandée avant, sinon le tableau de bord
    if (!chargement && session) router.replace(destinationApresConnexion());
  }, [chargement, session, router]);

  if (session) return <Chargement />;


  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      <PixelMeta />
      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
          {/* Même image que le logo de l'écran de consentement Google (/logo.png), associée au nom */}
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element -- image statique de public/, identique au logo déclaré */}
            <img src="/logo.png" alt="Logo FacturePlus" width={36} height={36} className="size-9 rounded-[9px]" />
            <span>Facture<span className="text-primary">Plus</span></span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
            <a href="#fonctions" className="hover:text-foreground">Fonctionnalités</a>
            <a href="#etapes" className="hover:text-foreground">Comment ça marche</a>
            <a href="#tarifs" className="hover:text-foreground">Tarifs</a>
            <a href="#questions" className="hover:text-foreground">Questions</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/connexion" className="whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium hover:bg-surface-retrait">Se connecter</Link>
            <span className="hidden sm:block"><LienBouton href="/inscription" className="whitespace-nowrap">Essai gratuit</LienBouton></span>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Accroche */}
        <section className="relative">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[36rem] bg-[radial-gradient(60%_60%_at_70%_20%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent)]" />
          <div className="mx-auto grid w-full max-w-6xl items-center gap-16 px-4 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
                <span className="size-1.5 rounded-full bg-accent" /> Pour les commerçants d&apos;Afrique de l&apos;Ouest
              </p>
              <h1 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
                Vos factures et votre stock, <span className="text-primary">simplement.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-muted">
                Le logiciel de facturation, de gestion de stock et de caisse des commerçants : factures, proformas et
                bons de livraison en quelques secondes, envoyés par WhatsApp, stock en temps réel, sur téléphone comme sur ordinateur.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <LienBouton href="/inscription" className="h-11 px-5 text-base">Commencer gratuitement</LienBouton>
                <BadgeAppStore />
              </div>
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
                {["7 jours d'essai gratuit", "Sans carte bancaire", "En FCFA ou votre devise"].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5">
                    <svg viewBox="0 0 24 24" className="size-4 text-primary" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="px-4 sm:px-10 lg:px-6">
              <Apercu />
            </div>
          </div>
        </section>

        {/* Fonctionnalités */}
        <section id="fonctions" className="scroll-mt-20 border-y border-border bg-surface py-20">
          <div className="mx-auto w-full max-w-6xl px-4">
            <EnTeteSection surTitre="Fonctionnalités" titre="Tout pour tenir votre commerce">
              Ventes, stock et achats réunis au même endroit, pour savoir à tout moment où en est votre boutique.
            </EnTeteSection>
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FONCTIONS.map((f) => (
                <li key={f.titre} className="rounded-2xl border border-border bg-background p-6 transition hover:-translate-y-0.5 hover:shadow-carte">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary"><Icone nom={f.icone} /></span>
                  <h3 className="mt-4 font-semibold">{f.titre}</h3>
                  <p className="mt-1.5 text-sm text-muted">{f.texte}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Étapes */}
        <section id="etapes" className="scroll-mt-20 py-20">
          <div className="mx-auto w-full max-w-6xl px-4">
            <EnTeteSection surTitre="Comment ça marche" titre="Prêt en trois étapes" />
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {ETAPES.map((e, i) => (
                <li key={e.titre} className="relative rounded-2xl border border-border bg-surface p-6 shadow-carte">
                  <span className="grid size-10 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary">{i + 1}</span>
                  <h3 className="mt-4 font-semibold">{e.titre}</h3>
                  <p className="mt-1.5 text-sm text-muted">{e.texte}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Tarifs */}
        <section id="tarifs" className="scroll-mt-20 border-t border-border bg-surface py-20">
          <div className="mx-auto w-full max-w-6xl px-4">
            <EnTeteSection surTitre="Tarifs" titre="Un prix selon votre équipe, tout compris">
              Toutes les fonctionnalités dans chaque formule : seuls changent le nombre d&apos;utilisateurs et de boutiques. Paiement par Wave ou Orange Money (Max It).
            </EnTeteSection>
            <div className="mt-8 flex justify-center">
              <div role="radiogroup" aria-label="Période" className="inline-flex gap-1 rounded-xl border border-border bg-background p-1">
                {(["mensuel", "annuel"] as const).map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={periode === p} onClick={() => setPeriode(p)}
                    className={`h-9 rounded-lg px-4 text-sm font-medium ${periode === p ? "bg-primary text-on-primary" : "text-muted hover:text-foreground"}`}>
                    {p === "mensuel" ? "Mensuel" : "Annuel · 2 mois offerts"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mx-auto mt-8 grid max-w-5xl gap-5 md:grid-cols-3">
              {ORDRE_FORMULES.map((code) => {
                const f = FORMULES[code];
                const vedette = code === "equipe";
                return (
                  <div key={code} className={`relative rounded-3xl bg-background p-7 ${vedette ? "border-2 border-primary" : "border border-border"}`}>
                    {vedette && <span className="absolute -top-3 right-6 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-on-primary">Le plus choisi</span>}
                    <p className="font-semibold">{f.libelle}</p>
                    <p className="text-sm text-muted">{f.description}</p>
                    <p className="mt-3"><span className="montant text-4xl font-semibold tracking-tight">{formaterMontant(f.prix[periode], null)}</span>
                      <span className="text-lg font-medium"> FCFA</span>{" "}
                      <span className="text-muted">{PLANS_ABONNEMENT[periode].periode}</span></p>
                    <LienBouton href="/inscription" variante={vedette ? "primaire" : "secondaire"} className="mt-6 w-full">Essayer 7 jours</LienBouton>
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-center text-sm text-muted">Essai gratuit de 7 jours avec autant d&apos;utilisateurs que vous voulez, sans carte bancaire.</p>
          </div>
        </section>

        {/* Questions fréquentes */}
        <section id="questions" className="scroll-mt-20 py-20">
          <div className="mx-auto w-full max-w-3xl px-4">
            <EnTeteSection surTitre="Questions fréquentes" titre="Vos questions, nos réponses" />
            <div className="mt-10 divide-y divide-border rounded-2xl border border-border bg-surface">
              {FAQ_ACCUEIL.map((f) => (
                <details key={f.q} className="group px-5 py-4">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">
                    <span className="flex items-center justify-between gap-4">{f.q}<span className="text-muted transition group-open:rotate-45">+</span></span>
                  </summary>
                  <p className="mt-2 text-sm text-muted">{f.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Appel final */}
        <section className="px-4 py-20">
          <div className="relative mx-auto w-full max-w-6xl overflow-hidden rounded-[2rem] bg-panneau px-6 py-14 text-center sm:px-12">
            <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-accent/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 size-80 rounded-full bg-primary/30 blur-3xl" />
            <h2 className="relative text-3xl font-semibold tracking-tight text-white sm:text-4xl">Lancez-vous aujourd&apos;hui</h2>
            <p className="relative mx-auto mt-4 max-w-xl text-panneau-discret">
              Créez votre compte en une minute et faites votre première facture tout de suite.
            </p>
            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/inscription" className="inline-flex h-11 items-center rounded-xl bg-accent px-5 font-semibold text-[#06140a] transition hover:brightness-110">
                Créer mon compte
              </Link>
              <BadgeAppStore />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted">
          <span>© FacturePlus — sur ordinateur, téléphone et tablette</span>
          <nav className="flex flex-wrap gap-x-4 gap-y-1">
            {PAGES_VITRINE.map((p) => <Link key={p.href} href={p.href} className="hover:underline">{p.libelle}</Link>)}
            <Link href="/confidentialite" className="hover:underline">Règles de confidentialité</Link>
            <Link href="/conditions" className="hover:underline">Conditions d&apos;utilisation</Link>
            <Link href="/assistance" className="hover:underline">Assistance</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
