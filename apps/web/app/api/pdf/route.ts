import { chargerDocument, chargerParametres, htmlDocument, nomFichierDocument } from "@factureplus/core";
import chromium from "@sparticuz/chromium";
import { createClient } from "@supabase/supabase-js";
import puppeteer, { type Browser } from "puppeteer-core";

import { CSS_POLICES_PDF } from "@/lib/polices-pdf";

/**
 * PDF natif (texte vectoriel, sélectionnable) d'un document de vente, ou d'un HTML autonome (liste de produits…),
 * produit par Chromium — le même moteur d'impression que l'application installée. Utilisé par la version
 * navigateur de l'application (/app), où le téléphone ne sait pas fabriquer un PDF.
 *
 * POST, en-tête Authorization: Bearer <jeton Supabase de l'utilisateur>
 *   { document_id }  : document lu avec les droits de l'utilisateur (RLS) ; ou
 *   { html, nom }    : HTML autonome de l'utilisateur ; seules les ressources de Supabase et du site sont chargées.
 * Réponse : application/pdf.
 */
export const maxDuration = 60;

const URL_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const CLE_SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
// Développement : l'application Expo (localhost:8081) appelle le site local (localhost:3000)
const ORIGINES_DEV = ["http://localhost:8081"];

function entetesCors(req: Request): Record<string, string> {
  const origine = req.headers.get("origin") ?? "";
  return process.env.NODE_ENV !== "production" && ORIGINES_DEV.includes(origine)
    ? { "Access-Control-Allow-Origin": origine, "Access-Control-Allow-Headers": "authorization, content-type", "Vary": "Origin" }
    : {};
}

const erreur = (req: Request, message: string, statut: number) =>
  Response.json({ erreur: message }, { status: statut, headers: entetesCors(req) });

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: { ...entetesCors(req), "Access-Control-Allow-Methods": "POST, OPTIONS" } });
}

/**
 * Chromium est décompressé dans /tmp au premier appel de l'instance. Avec Fluid compute, plusieurs requêtes
 * partagent la même instance : sans ce partage, une deuxième requête voyait /tmp/chromium déjà présent mais
 * encore en cours d'écriture, et le lancement échouait (« spawn ETXTBSY »). Une seule décompression par
 * instance, attendue par toutes les requêtes ; oubliée en cas d'échec pour être retentée.
 */
let cheminChromium: Promise<string> | null = null;

function executableChromium(): Promise<string> {
  cheminChromium ??= chromium.executablePath().catch((e) => {
    cheminChromium = null;
    throw e;
  });
  return cheminChromium;
}

const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function ouvrirNavigateur(): Promise<Browser> {
  if (process.env.VERCEL) {
    const executablePath = await executableChromium();
    // Filet de sécurité : fichier encore occupé (autre processus de l'instance) → nouvel essai après une pause
    for (let essai = 1; ; essai++) {
      try {
        return await puppeteer.launch({ args: chromium.args, executablePath, headless: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ETXTBSY" || essai >= 3) throw e;
        await attendre(500 * essai);
      }
    }
  }
  // En local : Chrome installé (CHROME_PATH pour un autre emplacement)
  return puppeteer.launch({
    executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
  });
}

/** Ressources autorisées pendant le rendu : données intégrées, fichiers de Supabase et du site (logo, cachet…). */
function ressourceAutorisee(url: string, origineSite: string): boolean {
  return url.startsWith("data:") || url.startsWith("about:") || url.startsWith(`${URL_SUPABASE}/`) || url.startsWith(`${origineSite}/`);
}

async function rendrePdf(html: string, origineSite: string): Promise<Uint8Array> {
  const navigateur = await ouvrirNavigateur();
  try {
    const page = await navigateur.newPage();
    await page.setRequestInterception(true);
    page.on("request", (r) => (ressourceAutorisee(r.url(), origineSite) ? r.continue() : r.abort()));
    // Police intégrée (Arimo, métriques d'Arial) : accents et rendu identiques partout
    const complet = html.includes("</head>")
      ? html.replace("</head>", `<style>${CSS_POLICES_PDF}</style></head>`)
      : `<style>${CSS_POLICES_PDF}</style>${html}`;
    await page.setContent(complet, { waitUntil: "load", timeout: 20_000 });
    // Images (logo, cachet, signature) et polices prêtes avant l'impression
    await page.evaluate(async () => {
      await Promise.all([...document.images].map((img) => (img.complete ? null
        : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
      await document.fonts.ready;
    });
    return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await navigateur.close();
  }
}

export async function POST(req: Request) {
  const jeton = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!jeton) return erreur(req, "Connexion requise", 401);
  const sb = createClient(URL_SUPABASE, CLE_SUPABASE, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jeton}` } },
  });
  const { data: utilisateur } = await sb.auth.getUser(jeton);
  if (!utilisateur?.user) return erreur(req, "Session expirée : reconnectez-vous", 401);

  let corps: { document_id?: string; html?: string; nom?: string };
  try { corps = await req.json(); } catch { return erreur(req, "Requête invalide", 400); }

  let html: string;
  let nom: string;
  try {
    if (corps.document_id) {
      // Lu avec les droits de l'utilisateur : un document d'une autre équipe est introuvable
      const { document, lignes, reglements } = await chargerDocument(sb, corps.document_id);
      const parametres = await chargerParametres(sb, document.equipe_id);
      html = htmlDocument({ document, lignes, reglements, parametres });
      nom = nomFichierDocument(document);
    } else if (typeof corps.html === "string" && corps.html.length < 5_000_000) {
      html = corps.html;
      nom = (corps.nom ?? "document").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 80) || "document";
    } else {
      return erreur(req, "Document manquant", 400);
    }
  } catch (e) {
    return erreur(req, (e as Error).message || "Document introuvable", 404);
  }

  try {
    const pdf = await rendrePdf(html, new URL(req.url).origin);
    return new Response(Buffer.from(pdf), {
      headers: {
        ...entetesCors(req),
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${nom}.pdf`)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("PDF :", e);
    return erreur(req, "Le PDF n'a pas pu être produit. Réessayez.", 500);
  }
}
