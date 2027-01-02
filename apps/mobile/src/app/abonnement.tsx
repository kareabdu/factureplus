import {
  FORMULES, formaterMontant, lancerPaiementAbonnement, ORDRE_FORMULES, type FormuleAbonnement, LIBELLES_ETATS_ACCES, LIBELLES_MOYENS_ABONNEMENT, liensOuverturePaiement,
  LIBELLES_STATUTS_PAIEMENT, listerMesPaiements, MOYENS_PAIEMENT_ABONNEMENT, paiementEnCours, planParDefaut, PLANS_ABONNEMENT,
  verifierPaiementAbonnement, type MoyenPaiementAbonnement, type PlanAbonnement,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';

import { Icone } from '@/components/icone';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, Carte, ChargementPlein, Ecran, Info, LigneListe, Pastilles, Section } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { vibrerSucces } from '@/lib/confirmer';
import { useEquipe, useSession } from '@/lib/espace';
import { signalerAbonnementsMeta } from '@/lib/pixel-meta';
import { supabase } from '@/lib/supabase';

/** Logos des moyens de paiement (repris de l'ancienne application) */
const LOGOS_PAIEMENT: Record<MoyenPaiementAbonnement, number> = {
  wave: require('@/assets/images/paiement-wave.png'),
  orange_maxit: require('@/assets/images/paiement-maxit.png'),
};

/**
 * Paiement de l'abonnement proposé seulement dans la version web : les apps iOS et Android n'affichent
 * ni prix ni bouton de paiement (règles de l'App Store et de Google Play) ; l'abonnement se règle sur le site.
 */
const PAIEMENT_DANS_APP = Platform.OS === 'web';

/** Abonnement : état de l'accès ; sur le web, choix de la formule et paiement Wave / Max It (Unitech Pay). */
export default function Abonnement() {
  const { paiement: retour } = useLocalSearchParams<{ paiement?: string }>();
  const { userId } = useSession();
  const { profil, abonnement, rafraichir } = useEquipe();
  const [formule, setFormule] = useState<FormuleAbonnement | null>(null);
  const theme = useTheme();
  // Période choisie ; sinon celle du dernier paiement réussi (renouvellement en un geste), ou le mensuel
  const [planChoisi, setPlan] = useState<PlanAbonnement | null>(null);
  // Moyen du paiement en cours de lancement (un bouton par moyen : choisir et payer en un seul geste)
  const [moyenLance, setMoyenLance] = useState<MoyenPaiementAbonnement | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'succes' | 'erreur' | 'info'; texte: string } | null>(
    retour === 'annule' ? { type: 'info', texte: 'Paiement annulé. Vous pouvez réessayer.' } : null,
  );
  const { donnees: paiements, recharger } = useDonnees(() => listerMesPaiements(supabase, userId!), [userId]);
  const enCours = paiementEnCours(paiements ?? []);
  // Pixel Meta (version navigateur seulement) : abonnement payé
  useEffect(() => { if (paiements) signalerAbonnementsMeta(paiements); }, [paiements]);
  const verification = useRef(false);

  // Vérifie auprès d'Unitech Pay (filet de secours du webhook) puis recharge l'état
  const verifier = useCallback(async (silencieux = true) => {
    if (verification.current) return;
    verification.current = true;
    try {
      const r = await verifierPaiementAbonnement(supabase);
      if (r.actif) {
        vibrerSucces();
        setQr(null);
        setMessage({ type: 'succes', texte: 'Paiement confirmé : votre abonnement est actif. Merci !' });
        await rafraichir();
      } else if (!silencieux) {
        setMessage({ type: 'info', texte: 'Paiement pas encore confirmé. Réessayez dans un instant.' });
      }
      await recharger();
    } catch (e) {
      if (!silencieux) setMessage({ type: 'erreur', texte: (e as Error).message });
    } finally {
      verification.current = false;
    }
  }, [rafraichir, recharger]);

  // Retour de la page de paiement (lien factureplus://abonnement?paiement=succes)
  useEffect(() => {
    if (retour !== 'succes') return;
    const t = setTimeout(() => void verifier(false), 0);
    return () => clearTimeout(t);
  }, [retour, verifier]);

  // Paiement en attente : vérification régulière et au retour dans l'application
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void verifier(), 8000);
    const abonnementAppli = AppState.addEventListener('change', (e) => { if (e === 'active') void verifier(); });
    return () => {
      clearInterval(minuterie);
      abonnementAppli.remove();
    };
  }, [enCours, verifier]);

  if (!profil || !abonnement || !paiements) return <ChargementPlein />;
  // Formule choisie, sinon celle en cours
  const formuleChoisie: FormuleAbonnement = formule ?? profil.abonnement_formule ?? 'solo';
  const plan: PlanAbonnement = planChoisi ?? planParDefaut(paiements);

  async function payer(moyen: MoyenPaiementAbonnement) {
    if (moyenLance) return;
    setMessage(null);
    setMoyenLance(moyen);
    try {
      // Navigateur : retour sur le site après le paiement (l'app native revient par factureplus://)
      const r = await lancerPaiementAbonnement(supabase, { plan, formule: formuleChoisie, moyen, retour: Platform.OS === 'web' ? window.location.origin : undefined });
      await recharger();
      // Max It : application ouverte en priorité ; repli sur la page de paiement si elle n'est pas installée
      let ouvert = false;
      for (const lien of liensOuverturePaiement(moyen, r)) {
        try {
          await Linking.openURL(lien);
          ouvert = true;
          break;
        } catch {
          // application absente : lien suivant
        }
      }
      if (ouvert) {
        setMessage({ type: 'info', texte: 'Terminez le paiement puis revenez ici : votre abonnement s\'activera automatiquement.' });
      } else if (r.qr_code) {
        setQr(r.qr_code);
        setMessage({ type: 'info', texte: 'Scannez ce QR code avec Max It. L\'abonnement s\'activera automatiquement.' });
      } else {
        setMessage({ type: 'erreur', texte: 'Réponse inattendue du service de paiement. Réessayez.' });
      }
    } catch (e) {
      setMessage({ type: 'erreur', texte: (e as Error).message });
    } finally {
      setMoyenLance(null);
    }
  }

  const tonEtat = abonnement.etat === 'expire' ? 'danger' : abonnement.etat === 'essai' ? 'attention' : 'succes';
  const finTexte = abonnement.fin?.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <Ecran enTete rafraichir={async () => { await rafraichir(); await recharger(); }}>
      {message && <Alerte type={message.type}>{message.texte}</Alerte>}

      <Carte>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Icone nom="abonnement" taille={22} couleur={theme.primary} />
          <ThemedText type="smallBold" style={{ flex: 1, fontSize: 17 }}>Mon accès</ThemedText>
          <Badge libelle={LIBELLES_ETATS_ACCES[abonnement.etat]} ton={tonEtat} />
        </View>
        {abonnement.etat === 'admin' && <ThemedText type="small" themeColor="textSecondary">Administrateur : accès permanent, sans abonnement.</ThemedText>}
        {abonnement.etat === 'actif' && (
          <>
            <Info libelle="Formule" valeur={`${FORMULES[profil.abonnement_formule ?? 'solo'].libelle} · ${abonnement.plan ? PLANS_ABONNEMENT[abonnement.plan].libelle : '—'}`} />
            <Info libelle="Jusqu'au" valeur={finTexte ?? '—'} fort />
          </>
        )}
        {abonnement.etat === 'essai' && <Info libelle="Essai gratuit jusqu'au" valeur={finTexte ?? '—'} fort />}
        {abonnement.etat === 'expire' && (
          <ThemedText type="small" themeColor="textSecondary">
            Vos données restent consultables, mais vous ne pouvez plus rien créer ni modifier.{PAIEMENT_DANS_APP ? ' Abonnez-vous pour tout débloquer.' : ''}
          </ThemedText>
        )}
      </Carte>

      {PAIEMENT_DANS_APP && enCours && (
        <Carte>
          <ThemedText type="smallBold">Paiement en attente de confirmation</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {PLANS_ABONNEMENT[enCours.plan].libelle} · {formaterMontant(enCours.montant)} · {LIBELLES_MOYENS_ABONNEMENT[enCours.moyen]}
          </ThemedText>
          <Bouton titre="J'ai payé, vérifier" variante="secondaire" icone="valider" onPress={() => verifier(false)} />
        </Carte>
      )}

      {PAIEMENT_DANS_APP && qr && (
        <Carte>
          <ThemedText type="smallBold">QR code Max It</ThemedText>
          <Image source={{ uri: qr.startsWith('http') || qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}` }}
            style={{ width: 220, height: 220, alignSelf: 'center' }} contentFit="contain" />
        </Carte>
      )}

      {PAIEMENT_DANS_APP && abonnement.etat !== 'admin' && (
        <Section titre={abonnement.etat === 'actif' ? 'Prolonger mon abonnement' : 'Choisir une formule'}>
          <Pastilles options={(Object.keys(PLANS_ABONNEMENT) as PlanAbonnement[]).map((code) => ({
            code, libelle: code === 'annuel' ? 'Annuel (2 mois offerts)' : PLANS_ABONNEMENT[code].libelle }))}
            valeur={plan} onChange={setPlan} />
          {ORDRE_FORMULES.map((code) => {
            const f = FORMULES[code];
            const choisi = formuleChoisie === code;
            return (
              <Pressable key={code} onPress={() => setFormule(code)} accessibilityRole="radio" accessibilityState={{ selected: choisi }}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Rayons.moyen,
                  borderWidth: choisi ? 2 : 1, borderColor: choisi ? theme.primary : theme.border, backgroundColor: theme.backgroundElement,
                }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText type="smallBold">{f.libelle}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">{f.description}</ThemedText>
                </View>
                <ThemedText style={{ fontSize: 18, fontWeight: 700 }}>{formaterMontant(f.prix[plan])}</ThemedText>
              </Pressable>
            );
          })}
          <ThemedText type="smallBold">Payer {formaterMontant(FORMULES[formuleChoisie].prix[plan])} avec</ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            {MOYENS_PAIEMENT_ABONNEMENT.map((x) => {
              const lance = moyenLance === x.code;
              return (
                <Pressable key={x.code} onPress={() => void payer(x.code)} disabled={!!moyenLance} accessibilityRole="button"
                  accessibilityLabel={`Payer ${formaterMontant(FORMULES[formuleChoisie].prix[plan])} avec ${x.libelle}`}
                  accessibilityState={{ busy: lance, disabled: !!moyenLance }}
                  style={({ pressed }) => ({
                    flex: 1, alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.three, borderRadius: Rayons.moyen,
                    borderWidth: 2, borderColor: theme.primary, backgroundColor: theme.primarySoft,
                    opacity: pressed || (moyenLance && !lance) ? 0.6 : 1,
                  })}>
                  <Image source={LOGOS_PAIEMENT[x.code]} style={{ width: 36, height: 36, borderRadius: 9 }} contentFit="cover" />
                  <ThemedText type="smallBold" style={{ color: theme.primary }}>{lance ? 'Ouverture…' : x.libelle}</ThemedText>
                </Pressable>
              );
            })}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Tout inclus dans chaque formule ; seuls changent le nombre d'utilisateurs (vous compris) et de boutiques ou dépôts. Un changement de formule s'applique dès le paiement.
          </ThemedText>
        </Section>
      )}

      {PAIEMENT_DANS_APP && paiements.length > 0 && (
        <Section titre="Historique des paiements">
          {paiements.map((p) => (
            <LigneListe key={p.id} titre={`${FORMULES[p.formule ?? 'solo'].libelle} ${PLANS_ABONNEMENT[p.plan].libelle.toLowerCase()} · ${LIBELLES_MOYENS_ABONNEMENT[p.moyen]}`}
              sousTitre={new Date(p.paye_le ?? p.created_at).toLocaleDateString('fr-FR')} droite={formaterMontant(p.montant)}
              badge={<Badge libelle={LIBELLES_STATUTS_PAIEMENT[p.statut]}
                ton={p.statut === 'paye' ? 'succes' : p.statut === 'en_attente' ? 'attention' : 'neutre'} />} />
          ))}
        </Section>
      )}
    </Ecran>
  );
}
