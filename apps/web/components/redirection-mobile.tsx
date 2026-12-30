"use client";

import { memoriserVisitePub } from "@factureplus/core";
import { useEffect } from "react";

/** Préférence « version ordinateur » choisie sur téléphone (sinon : application) */
export const CLE_VERSION_SITE = "factureplus.version";

/**
 * Adresse de l'application (version navigateur de l'app mobile, /app) correspondant à une page du site.
 * null : page à laisser telle quelle (pages publiques, liens de PDF, réinitialisation du mot de passe…).
 */
export function adresseApplication(chemin: string, recherche: URLSearchParams, connecte = false): string | null {
  const id = recherche.get("id");
  const avecId = (avec: string, sans: string) => (id ? `${avec}/${encodeURIComponent(id)}` : sans);
  const q = recherche.toString();
  const correspondances: Record<string, () => string> = {
    "/connexion": () => "/app/connexion",
    "/inscription": () => "/app/inscription",
    "/mot-de-passe-oublie": () => "/app/mot-de-passe-oublie",
    "/tableau-de-bord": () => "/app/",
    "/produits": () => "/app/produits",
    "/produits/fiche": () => avecId("/app/produit", "/app/produits"),
    "/produits/editer": () => (id ? `/app/produit/editer?id=${encodeURIComponent(id)}` : "/app/produit/editer"),
    "/ventes": () => "/app/ventes",
    "/ventes/document": () => avecId("/app/document", `/app/document/editer${recherche.get("type") ? `?type=${recherche.get("type")}` : ""}`),
    "/achats": () => "/app/achats",
    "/achats/document": () => avecId("/app/achat", "/app/achat/editer"),
    "/depenses": () => "/app/depenses",
    "/clients": () => "/app/clients",
    "/fournisseurs": () => "/app/fournisseurs",
    "/categories": () => "/app/categories",
    "/stock/mouvements": () => "/app/mouvements",
    "/stock/inventaires": () => "/app/inventaires",
    "/parametres": () => "/app/parametres",
    "/parametres/signature": () => "/app/signature",
    "/parametres/identite": () => "/app/parametres/identite",
    "/parametres/coordonnees": () => "/app/parametres/coordonnees",
    "/parametres/numerotation": () => "/app/parametres/numerotation",
    "/parametres/taxe": () => "/app/parametres/taxe",
    "/parametres/modeles": () => "/app/parametres/modeles",
    "/parametres/textes": () => "/app/parametres/textes",
    "/abonnement": () => `/app/abonnement${q ? `?${q}` : ""}`,
    "/admin": () => "/app/admin",
    "/plus": () => "/app/plus",
  };
  // Accueil : le compte connecté va dans l'application ; un nouveau visiteur voit la présentation et les tarifs
  if (chemin === "/") return connecte ? "/app/" : null;
  // Mon compte : la réinitialisation du mot de passe reste sur le site (lien reçu par e-mail)
  if (chemin === "/compte") return recherche.get("reinitialisation") ? null : "/app/compte";
  const cible = correspondances[chemin.replace(/\/+$/, "") || "/"];
  return cible ? cible() : null;
}

/** Session Supabase enregistrée dans le navigateur (même stockage pour le site et /app) */
function sessionEnregistree(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const cle = localStorage.key(i);
      if (cle && /^sb-.+-auth-token$/.test(cle) && localStorage.getItem(cle)?.includes("refresh_token")) return true;
    }
  } catch { /* stockage indisponible */ }
  return false;
}

/**
 * Sur téléphone, le site ouvre l'application (même présentation que l'app mobile), sauf si l'utilisateur
 * a choisi la version ordinateur ; l'accueil seulement pour un compte connecté. Ordinateur et tablette : site inchangé.
 */
export function RedirectionMobile() {
  useEffect(() => {
    // Arrivée par une publicité Meta : notée avant toute redirection (l'adresse de /app perd fbclid)
    memoriserVisitePub(window.location.search);
    try {
      if (localStorage.getItem(CLE_VERSION_SITE) === "ordinateur") return;
    } catch { /* stockage indisponible */ }
    const telephone = window.matchMedia("(max-width: 767px) and (pointer: coarse)").matches;
    // Jetons de session dans l'adresse (lien reçu par e-mail) : le site les traite d'abord
    if (!telephone || window.location.hash.includes("access_token")) return;
    const cible = adresseApplication(window.location.pathname, new URLSearchParams(window.location.search), sessionEnregistree());
    if (cible) window.location.replace(cible);
  }, []);
  return null;
}
