import { chargerDocument, htmlDocument, lienPdfDocument, messagePartage, nomFichierDocument, numeroWhatsApp, type Parametres } from '@factureplus/core';

import { confirmer } from '@/lib/confirmer';
import { supabase } from '@/lib/supabase';

/**
 * Version navigateur (/app) : expo-print imprimerait la page affichée (capture d'écran) et le partage n'existe pas.
 * Le HTML du document est rendu dans un cadre caché au format A4, photographié (html2canvas) puis assemblé en
 * PDF (jsPDF) ; le fichier est ensuite partagé par la feuille de partage du téléphone (Web Share), ouvert pour
 * l'impression, ou téléchargé. Bibliothèques chargées à la demande, seulement sur le web.
 */

const LARGEUR_A4 = 794; // px à 96 ppp (210 mm)

/** HTML autonome → PDF A4 (pages découpées dans le rendu). */
async function pdfDepuisHtml(html: string): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const cadre = document.createElement('iframe');
  cadre.setAttribute('aria-hidden', 'true');
  Object.assign(cadre.style, { position: 'fixed', left: '-10000px', top: '0', width: `${LARGEUR_A4}px`, height: '1123px', border: '0' });
  document.body.appendChild(cadre);
  try {
    const doc = cadre.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    // Polices et images (logo, cachet, signature, images des notes) chargées avant la capture
    await doc.fonts?.ready?.catch(() => undefined);
    await Promise.all([...doc.images].map((img) => (img.complete ? null
      : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
    const corps = doc.documentElement;
    const hauteur = Math.max(corps.scrollHeight, doc.body.scrollHeight);
    cadre.style.height = `${hauteur}px`;
    const toile = await html2canvas(doc.body, {
      scale: 2, useCORS: true, backgroundColor: '#ffffff', width: LARGEUR_A4, height: hauteur, windowWidth: LARGEUR_A4, windowHeight: hauteur,
    });

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    const largeurMm = 210, hauteurPageMm = 297;
    // Hauteur d'une page A4 en pixels de la toile
    const hauteurPagePx = Math.floor(toile.width * hauteurPageMm / largeurMm);
    const pages = Math.max(1, Math.ceil((toile.height - 2) / hauteurPagePx));
    const morceau = document.createElement('canvas');
    morceau.width = toile.width;
    for (let i = 0; i < pages; i++) {
      const debut = i * hauteurPagePx;
      const h = Math.min(hauteurPagePx, toile.height - debut);
      morceau.height = h;
      const ctx = morceau.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, morceau.width, h);
      ctx.drawImage(toile, 0, debut, toile.width, h, 0, 0, toile.width, h);
      if (i > 0) pdf.addPage();
      pdf.addImage(morceau.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, largeurMm, (h * largeurMm) / toile.width);
    }
    return pdf.output('blob');
  } finally {
    cadre.remove();
  }
}

/** Partage le fichier (WhatsApp, e-mail, enregistrement…) ; sinon le télécharge. */
async function partagerFichier(blob: Blob, nom: string, titre: string) {
  const fichier = new File([blob], `${nom}.pdf`, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [fichier] })) {
    try {
      await nav.share({ files: [fichier], title: titre });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // partage annulé par l'utilisateur
      // Délai du geste dépassé (PDF long à préparer) : nouvelle demande, qui donne un nouveau geste
      if ((e as Error).name === 'NotAllowedError' && await confirmer('PDF prêt', `${nom}.pdf est prêt.`, 'Partager')) {
        try { await nav.share({ files: [fichier], title: titre }); return; } catch { /* téléchargement ci-dessous */ }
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

async function preparer(documentId: string, parametres: Parametres) {
  const { document: d, lignes, reglements } = await chargerDocument(supabase, documentId);
  const html = htmlDocument({ document: d, lignes, reglements, parametres });
  return { document: d, html, pdf: await pdfDepuisHtml(html) };
}

/** Génère le PDF et ouvre la feuille de partage du téléphone (sinon le télécharge). */
export async function partagerPdf(documentId: string, parametres: Parametres) {
  const { document: d, pdf } = await preparer(documentId, parametres);
  const nom = nomFichierDocument(d);
  await partagerFichier(pdf, nom, nom);
}

/**
 * Ouvre le PDF dans un nouvel onglet (lecteur PDF du navigateur : imprimer, enregistrer, partager).
 * L'onglet est ouvert tout de suite, pendant le geste de l'utilisateur, puis reçoit le PDF une fois prêt.
 */
export async function imprimer(documentId: string, parametres: Parametres) {
  const onglet = window.open('', '_blank');
  try {
    const { document: d, pdf } = await preparer(documentId, parametres);
    const url = URL.createObjectURL(pdf);
    if (onglet) onglet.location.href = url;
    else telecharger(pdf, `${nomFichierDocument(d)}.pdf`); // onglets bloqués : téléchargement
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
    const { document: d, html } = await (async () => {
      const r = await chargerDocument(supabase, documentId);
      return { document: r.document, html: htmlDocument({ document: r.document, lignes: r.lignes, reglements: r.reglements, parametres }) };
    })();
    if (!d.client_telephone) throw new Error('Le client n’a pas de numéro de téléphone.');
    let lien: string | null = null;
    try {
      lien = await lienPdfDocument(supabase, d, await (await pdfDepuisHtml(html)).arrayBuffer());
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

/** Convertit un HTML autonome en PDF nommé `nom.pdf` et le partage (sinon le télécharge). */
export async function partagerHtmlEnPdf(html: string, nom: string) {
  await partagerFichier(await pdfDepuisHtml(html), nom, nom);
}
