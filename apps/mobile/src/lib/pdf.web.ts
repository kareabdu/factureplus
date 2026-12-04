import { chargerDocument, lienPdfDocument, messagePartage, nomFichierDocument, numeroWhatsApp, type Parametres } from '@factureplus/core';

import { confirmer } from '@/lib/confirmer';
import { supabase } from '@/lib/supabase';

/**
 * Version navigateur (/app) : le téléphone ne sait pas fabriquer de PDF depuis une page (expo-print imprimerait
 * l'écran). Le PDF natif (texte vectoriel, sélectionnable) est produit par le site (route /api/pdf, Chromium,
 * même gabarit que l'application installée), puis partagé par la feuille de partage du téléphone (Web Share),
 * ouvert dans le lecteur PDF pour l'impression, ou téléchargé.
 */

// Site qui produit le PDF : le même (/app est servie par le site) ; en développement, le site local
const SITE = typeof location !== 'undefined' && location.port === '8081' ? 'http://localhost:3000' : '';

async function pdfDuSite(corps: { document_id: string } | { html: string; nom: string }): Promise<Blob> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Session expirée : reconnectez-vous.');
  const rep = await fetch(`${SITE}/api/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(corps),
  });
  if (!rep.ok) {
    const message = await rep.json().then((j: { erreur?: string }) => j.erreur).catch(() => null);
    throw new Error(message ?? 'Le PDF n’a pas pu être produit. Réessayez.');
  }
  return rep.blob();
}

// PDF préparé dès l'ouverture du document : au toucher de « Partager », il est prêt et la feuille de partage
// s'ouvre pendant le geste de l'utilisateur (le navigateur l'exige)
const cache = new Map<string, { pdf: Promise<Blob>; le: number }>();
const DUREE_CACHE = 2 * 60_000;

function pdfDocument(documentId: string): Promise<Blob> {
  const c = cache.get(documentId);
  if (c && Date.now() - c.le < DUREE_CACHE) return c.pdf;
  const pdf = pdfDuSite({ document_id: documentId });
  cache.set(documentId, { pdf, le: Date.now() });
  pdf.catch(() => cache.delete(documentId));
  return pdf;
}

/** Prépare le PDF en arrière-plan (écran du document) ; à rappeler après une modification. */
export function prechargerPdf(documentId: string) {
  cache.delete(documentId);
  void pdfDocument(documentId).catch(() => undefined);
}

/** Partage le fichier (WhatsApp, e-mail, Fichiers…) ; sinon le télécharge. */
async function partagerFichier(blob: Blob, nom: string) {
  const fichier = new File([blob], `${nom}.pdf`, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [fichier] })) {
    try {
      await nav.share({ files: [fichier], title: nom });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // partage annulé
      // Délai du geste dépassé (PDF encore en préparation) : nouvelle demande, qui donne un nouveau geste
      if ((e as Error).name === 'NotAllowedError' && await confirmer('PDF prêt', `${nom}.pdf est prêt.`, 'Partager')) {
        try { await nav.share({ files: [fichier], title: nom }); return; } catch { /* téléchargement ci-dessous */ }
      }
    }
  }
  telecharger(blob, `${nom}.pdf`);
}

function telecharger(blob: Blob, nomFichier: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** PDF du document → feuille de partage du téléphone (sinon téléchargement). */
export async function partagerPdf(documentId: string, _parametres: Parametres) {
  const [pdf, { document: d }] = await Promise.all([pdfDocument(documentId), chargerDocument(supabase, documentId)]);
  await partagerFichier(pdf, nomFichierDocument(d));
}

/**
 * Ouvre le PDF dans un nouvel onglet (lecteur PDF du navigateur : imprimer, enregistrer, partager).
 * L'onglet est ouvert tout de suite, pendant le geste de l'utilisateur, puis reçoit le PDF une fois prêt.
 */
export async function imprimer(documentId: string, _parametres: Parametres) {
  const onglet = window.open('', '_blank');
  try {
    const pdf = await pdfDocument(documentId);
    const url = URL.createObjectURL(pdf);
    if (onglet) onglet.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
  } catch (e) {
    onglet?.close();
    throw e;
  }
}

/** Ouvre WhatsApp vers le client avec un message. */
export async function ecrireWhatsApp(telephone: string, message: string, telephoneEntreprise?: string | null) {
  window.open(`https://wa.me/${numeroWhatsApp(telephone, telephoneEntreprise)}?text=${encodeURIComponent(message)}`, '_blank');
}

/** Message WhatsApp au client avec le lien du PDF (déposé dans l'espace privé de l'entreprise, lien de 30 jours). */
export async function envoyerSurWhatsApp(documentId: string, parametres: Parametres) {
  // Onglet ouvert pendant le geste : il recevra WhatsApp une fois le PDF déposé
  const onglet = window.open('', '_blank');
  try {
    const { document: d } = await chargerDocument(supabase, documentId);
    if (!d.client_telephone) throw new Error('Le client n’a pas de numéro de téléphone.');
    let lien: string | null = null;
    try {
      lien = await lienPdfDocument(supabase, d, await (await pdfDocument(documentId)).arrayBuffer());
    } catch (e) {
      if (!(await confirmer('PDF non joint', `${(e as Error).message}\n\nEnvoyer le message sans le lien du PDF ?`, 'Envoyer sans PDF'))) {
        onglet?.close();
        return;
      }
    }
    const url = `https://wa.me/${numeroWhatsApp(d.client_telephone, parametres.telephone)}?text=${encodeURIComponent(messagePartage(d, parametres, lien))}`;
    if (onglet) onglet.location.href = url;
    else window.location.href = url;
  } catch (e) {
    onglet?.close();
    throw e;
  }
}

export { messagePartage };

/** HTML autonome (liste de produits…) → PDF natif nommé `nom.pdf`, partagé (sinon téléchargé). */
export async function partagerHtmlEnPdf(html: string, nom: string) {
  await partagerFichier(await pdfDuSite({ html, nom }), nom);
}
