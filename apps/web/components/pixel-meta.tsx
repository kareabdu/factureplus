"use client";

import { estVisiteurPub, memoriserVisitePub, paiementsASignaler, poserCookieFbc, type PaiementAbonnement } from "@factureplus/core";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Pixel Meta (mesure des publicités Facebook / Instagram), sur les pages publiques seulement (accueil, connexion,
 * inscription), jamais dans l'espace de gestion. Seulement pour les visiteurs venus d'une publicité Meta (fbclid ou
 * utm_source, noté sur l'appareil pendant 28 jours : voir visite-pub.ts) et après leur accord (bandeau).
 * Pixel « FacturePlus » du compte publicitaire factureplus (identifiant public) ; NEXT_PUBLIC_META_PIXEL_ID le remplace.
 * Événements : PageView (pages publiques), Subscribe (paiement d'abonnement confirmé, page Abonnement).
 */
const PIXEL = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "1727992672256096";
const CLE = "factureplus.consentement-meta";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[][]; loaded?: boolean; version?: string; push?: unknown };
declare global { interface Window { fbq?: Fbq; _fbq?: Fbq } }

const lireAccord = (): "oui" | "non" | null => {
  try { const v = localStorage.getItem(CLE); return v === "oui" || v === "non" ? v : null; } catch { return null; }
};

/** Code de base du pixel (équivalent du script officiel de Meta), chargé une seule fois. */
function chargerPixel(id: string) {
  if (window.fbq) return;
  poserCookieFbc(); // attribution du clic publicitaire, même si le visiteur a changé de page
  const fbq: Fbq = (...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue!.push(args); };
  fbq.push = fbq; fbq.loaded = true; fbq.version = "2.0"; fbq.queue = [];
  window.fbq = fbq; window._fbq = fbq;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(s);
  fbq("init", id);
}

const CLE_SIGNALES = "factureplus.meta-abonnements";

/**
 * Événement Subscribe pour chaque paiement d'abonnement confirmé (montant en FCFA), une seule fois par paiement
 * (mémorisé sur l'appareil ; l'identifiant du paiement sert aussi d'eventID à Meta pour écarter les doublons).
 * Sans accord du visiteur, ou s'il n'est pas venu d'une publicité, rien n'est chargé ni envoyé.
 */
export function signalerAbonnementsMeta(paiements: PaiementAbonnement[]) {
  if (!PIXEL || lireAccord() !== "oui" || !estVisiteurPub()) return;
  let deja: string[] = [];
  try { deja = JSON.parse(localStorage.getItem(CLE_SIGNALES) ?? "[]"); } catch { /* liste illisible : repartir de zéro */ }
  const nouveaux = paiementsASignaler(paiements, new Set(deja));
  if (!nouveaux.length) return;
  chargerPixel(PIXEL);
  for (const p of nouveaux)
    window.fbq?.("track", "Subscribe", { value: p.montant, currency: "XOF", predicted_ltv: p.montant, content_name: p.plan }, { eventID: p.id });
  try { localStorage.setItem(CLE_SIGNALES, JSON.stringify([...deja, ...nouveaux.map((p) => p.id)].slice(-50))); } catch { /* stockage indisponible */ }
}

/** Bandeau d'accord et suivi des pages vues, pour les visiteurs venus d'une publicité seulement. */
export function PixelMeta() {
  const chemin = usePathname();
  const [accord, setAccord] = useState<"oui" | "non" | null | "lecture">("lecture");

  useEffect(() => {
    memoriserVisitePub(window.location.search);
    // Visiteur sans publicité : ni bandeau ni pixel
    setAccord(estVisiteurPub() ? lireAccord() : "non");
  }, []);

  useEffect(() => {
    if (!PIXEL || accord !== "oui") return;
    chargerPixel(PIXEL);
    window.fbq?.("track", "PageView");
  }, [accord, chemin]);

  if (!PIXEL || accord !== null) return null;

  const choisir = (v: "oui" | "non") => {
    try { localStorage.setItem(CLE, v); } catch { /* stockage indisponible : la question reviendra */ }
    setAccord(v);
  };

  return (
    <div role="dialog" aria-label="Mesure des publicités" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-2xl border border-border bg-surface p-4 shadow-carte sm:inset-x-auto sm:right-4">
      <p className="text-sm text-muted">
        Nous utilisons le pixel Meta pour mesurer l&apos;efficacité de nos publicités Facebook et Instagram.{" "}
        <a href="/confidentialite#publicite" className="text-primary hover:underline">En savoir plus</a>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => choisir("non")} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-surface-retrait">Refuser</button>
        <button type="button" onClick={() => choisir("oui")} className="rounded-xl bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover">Accepter</button>
      </div>
    </div>
  );
}
