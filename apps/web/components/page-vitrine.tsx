import { FORMULES, formaterMontant } from "@factureplus/core";
import Link from "next/link";

import { BadgeAppStore } from "@/components/badge-app-store";
import type { ContenuVitrine } from "@/lib/pages-vitrine";
import { jsonLd, PAGES_VITRINE, schemaApplication, schemaFaq, URL_SITE } from "@/lib/referencement";

/** Page vitrine ciblée (rendue côté serveur) : accroche, avantages, étapes, prix, questions, liens vers les autres pages. */
export function PageVitrine({ c }: { c: ContenuVitrine }) {
  const fil = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "FacturePlus", item: URL_SITE },
      { "@type": "ListItem", position: 2, name: c.surTitre, item: `${URL_SITE}${c.chemin}` },
    ],
  };
  const bouton = "inline-flex h-11 items-center rounded-xl bg-primary px-5 font-semibold text-on-primary transition hover:brightness-110";

  return (
    <div className="flex flex-1 flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(fil)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schemaFaq(c.faq))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(schemaApplication())} />

      <header className="border-b border-border/60">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            {/* eslint-disable-next-line @next/next/no-img-element -- image statique de public/ */}
            <img src="/logo.png" alt="Logo FacturePlus" width={36} height={36} className="size-9 rounded-[9px]" />
            <span>Facture<span className="text-primary">Plus</span></span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/connexion" className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-surface-retrait">Se connecter</Link>
            <Link href="/inscription" className="hidden h-10 items-center rounded-xl bg-primary px-4 text-sm font-medium text-on-primary sm:inline-flex">Essai gratuit</Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto w-full max-w-5xl px-4 pb-14 pt-12 sm:pt-16">
          <nav aria-label="Fil d'Ariane" className="mb-6 text-sm text-muted">
            <Link href="/" className="hover:underline">Accueil</Link> › <span>{c.surTitre}</span>
          </nav>
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">{c.surTitre}</p>
          <h1 className="mt-2 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{c.h1}</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted">{c.intro}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/inscription" className={bouton}>Essayer gratuitement 7 jours</Link>
            <BadgeAppStore />
          </div>
        </section>

        <section className="border-y border-border bg-surface py-14">
          <div className="mx-auto w-full max-w-5xl px-4">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ce que FacturePlus fait pour vous</h2>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {c.points.map((p) => (
                <li key={p.titre} className="rounded-2xl border border-border bg-background p-6">
                  <h3 className="font-semibold">{p.titre}</h3>
                  <p className="mt-1.5 text-sm text-muted">{p.texte}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-4 py-14">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Prêt en trois étapes</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {c.etapes.map((e, i) => (
              <li key={e} className="flex gap-3 rounded-2xl border border-border bg-surface p-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary">{i + 1}</span>
                <span className="font-medium">{e}</span>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-muted">
            Tout compris, selon le nombre d&apos;utilisateurs, après 7 jours d&apos;essai gratuit :{" "}
            {Object.values(FORMULES).map((f, i) => (
              <span key={f.libelle}>{i > 0 ? ", " : ""}<strong className="text-foreground">{f.libelle} {formaterMontant(f.prix.mensuel)} par mois</strong> ({f.description.toLowerCase()})</span>
            ))}. Deux mois offerts à l&apos;année ; paiement par Wave ou Orange Money.
          </p>
        </section>

        <section className="border-t border-border bg-surface py-14">
          <div className="mx-auto w-full max-w-3xl px-4">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Questions fréquentes</h2>
            <div className="mt-6 divide-y divide-border rounded-2xl border border-border bg-background">
              {c.faq.map((f) => (
                <div key={f.q} className="px-5 py-4">
                  <h3 className="font-medium">{f.q}</h3>
                  <p className="mt-1.5 text-sm text-muted">{f.r}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-4 py-14 text-center">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Essayez FacturePlus gratuitement</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">Compte créé en une minute, sans carte bancaire. Assistance en français et en wolof sur WhatsApp.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/inscription" className={bouton}>Créer mon compte</Link>
            <BadgeAppStore />
          </div>
          <nav aria-label="Autres fonctionnalités" className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
            {PAGES_VITRINE.filter((p) => p.href !== c.chemin).map((p) => (
              <Link key={p.href} href={p.href} className="text-primary hover:underline">{p.libelle}</Link>
            ))}
            <Link href="/" className="text-primary hover:underline">Toutes les fonctionnalités</Link>
          </nav>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted">
          <span>© FacturePlus — facturation, stock et caisse</span>
          <nav className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href="/confidentialite" className="hover:underline">Confidentialité</Link>
            <Link href="/conditions" className="hover:underline">Conditions</Link>
            <Link href="/assistance" className="hover:underline">Assistance</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** Métadonnées d'une page vitrine (titre, description, adresse canonique, partage). */
export function metadonneesVitrine(c: ContenuVitrine) {
  return {
    title: c.titreSeo,
    description: c.descriptionSeo,
    alternates: { canonical: c.chemin },
    openGraph: { type: "website" as const, locale: "fr_FR", siteName: "FacturePlus", title: c.titreSeo, description: c.descriptionSeo, url: c.chemin,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "FacturePlus" }] },
  };
}
