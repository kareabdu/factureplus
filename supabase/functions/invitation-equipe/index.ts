// E-mail d'invitation à rejoindre une boutique (équipe), envoyé juste après public.inviter_membre.
// Avec JWT : seul le propriétaire de la boutique peut déclencher l'envoi, et seulement pour une invitation
// créée il y a moins de 10 minutes (pas de relance en boucle). L'invitation reste valable sans l'e-mail :
// l'invité la voit à sa connexion. Envoi par l'API de Resend.
// Entrée : { invitation_id }. Secrets : RESEND_API_KEY, EXPEDITEUR_EMAILS (facultatif).
import { clientService, CORS, json, utilisateurConnecte } from "../_shared/unitech.ts";

const SITE = "https://factureplus.kareapps.com";
const EXPEDITEUR = Deno.env.get("EXPEDITEUR_EMAILS") ?? "FacturePlus <noreply@factureplus.kareapps.com>";
const ROLES: Record<string, string> = { admin: "gérant", membre: "vendeur" };

const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const sb = clientService();
    const user = await utilisateurConnecte(sb, req);
    if (!user) return json({ error: "Connexion requise" }, 401);
    const { invitation_id } = await req.json().catch(() => ({}));
    if (typeof invitation_id !== "string") return json({ error: "Invitation manquante" }, 400);

    const { data: inv } = await sb.from("invitations_equipe")
      .select("id, email, role, equipe_id, created_at, acceptee_le, equipes(nom)").eq("id", invitation_id).maybeSingle();
    if (!inv || inv.acceptee_le) return json({ error: "Invitation introuvable" }, 404);
    const { data: proprio } = await sb.from("membres_equipe").select("id")
      .eq("equipe_id", inv.equipe_id).eq("user_id", user.id).eq("role", "proprietaire").maybeSingle();
    if (!proprio) return json({ error: "Réservé au propriétaire de la boutique" }, 403);
    if (Date.now() - new Date(inv.created_at).getTime() > 10 * 60_000) return json({ envoye: false, raison: "invitation ancienne" });

    const cle = Deno.env.get("RESEND_API_KEY");
    if (!cle) return json({ envoye: false, raison: "RESEND_API_KEY manquante" });

    const { data: profil } = await sb.from("profils").select("nom_complet, email").eq("id", user.id).maybeSingle();
    const boutique = (inv.equipes as unknown as { nom: string } | null)?.nom ?? "une boutique";
    const qui = profil?.nom_complet?.trim() || profil?.email || "Le propriétaire";
    const role = ROLES[inv.role] ?? "membre";
    const objet = `${qui} vous invite sur FacturePlus`;
    const html = `<div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; color: #1f2933;">
  <div style="padding: 24px 0; text-align: center;">
    <img src="${SITE}/logo.png" width="48" height="48" alt="FacturePlus" style="display: inline-block; width: 48px; height: 48px; border-radius: 12px; border: 0;">
    <div style="margin-top: 8px; font-size: 20px; font-weight: bold;">Facture<span style="color: #147A2E;">Plus</span></div>
  </div>
  <p>Bonjour,</p>
  <p><strong>${echapper(qui)}</strong> vous invite à rejoindre <strong>${echapper(boutique)}</strong> comme ${role}.</p>
  <p style="text-align: center; margin: 28px 0;">
    <a href="${SITE}/inscription" style="display: inline-block; background: #147A2E; color: #fff; text-decoration: none; font-weight: bold; padding: 14px 28px; border-radius: 12px;">Rejoindre la boutique</a>
  </p>
  <p>Créez votre compte avec cette adresse (${echapper(inv.email)}), ou connectez-vous si vous en avez déjà un : l'invitation s'affiche aussitôt. Valable 14 jours.</p>
  <p style="color: #8a949e; font-size: 12px; margin-top: 28px;">Vous n'attendiez pas cette invitation ? Ignorez ce message.</p>
</div>`;

    const rep = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EXPEDITEUR, to: [inv.email], subject: objet, html }),
    });
    if (!rep.ok) {
      console.error("Resend :", rep.status, await rep.text());
      return json({ envoye: false, raison: "envoi refusé" });
    }
    return json({ envoye: true });
  } catch (e) {
    console.error("invitation-equipe :", e);
    return json({ error: (e as Error).message ?? "Erreur inattendue" }, 500);
  }
});
