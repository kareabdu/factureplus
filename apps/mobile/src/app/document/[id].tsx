import {
  annulerDocument, avoirsDeFacture, chargerDocument, creditsClient, creerAvoir, htmlDocument, dateModifiable, documentModifiable, convertirProforma, formaterMontant, formaterQuantite,
  LIBELLES_MODE_PAIEMENT, LIBELLES_TYPE_DOCUMENT, libelleRemise, modifierDateDocument, refuserProforma, remiseDuDocument, resteAPayer, statutAffiche, supprimerReglement,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ChampDate } from '@/components/champ-date';
import { ThemedText } from '@/components/themed-text';
import { ApercuHtml } from '@/components/apercu-html';
import { Badge, Bouton, BoutonIcone, Carte, ChargementPlein, Ecran, ErreurChargement, Info, LigneListe, Section } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { confirmer, signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useNomEmplacement } from '@/components/emplacements';
import { useEquipe } from '@/lib/espace';
import { envoyerSurWhatsApp, imprimer, partagerPdf, prechargerPdf } from '@/lib/pdf';
import { supabase } from '@/lib/supabase';

/** Document validé : consultation, règlements, PDF, BL, conversion, annulation. */
export default function VoirDocument() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { parametres, multiEmplacements, peut } = useEquipe();
  const nomEmplacement = useNomEmplacement();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const m = (v: number) => formaterMontant(v, symbole);
  const [occupe, setOccupe] = useState<string | null>(null);
  const { donnees, erreur, recharger } = useDonnees(async () => {
    const doc = await chargerDocument(supabase, id);
    const f = doc.document;
    // Facture : ses avoirs et le crédit disponible du client (acomptes, avoirs)
    const [avoirs, credits] = f.type === 'facture'
      ? await Promise.all([avoirsDeFacture(supabase, f.id), f.client_id ? creditsClient(supabase, f.client_id) : Promise.resolve([])])
      : [[], []];
    return { ...doc, avoirs, creditDisponible: credits.reduce((s, c) => s + c.disponible, 0) };
  }, [id]);
  // Aperçu du document tel qu'imprimé (pincer pour zoomer)
  const [apercu, setApercu] = useState(false);
  useFocusEffect(useCallback(() => { void recharger(); }, [recharger]));
  // Version navigateur : PDF préparé à l'affichage du document (partage immédiat) ; rien dans l'application installée
  useFocusEffect(useCallback(() => { if (id) prechargerPdf(id); }, [id]));

  if (erreur && !donnees) return <Ecran enTete><ErreurChargement message={erreur} reessayer={recharger} /></Ecran>;
  if (!donnees || !parametres) return <ChargementPlein />;
  const { document: d, lignes, reglements, avoirs, creditDisponible } = donnees;
  const s = statutAffiche(d);
  const reste = resteAPayer(d);
  const libelle = LIBELLES_TYPE_DOCUMENT[d.type];

  async function executer(cle: string, fn: () => Promise<unknown>) {
    setOccupe(cle);
    try {
      await fn();
    } catch (e) {
      signalerErreur(e);
    } finally {
      setOccupe(null);
    }
  }

  const annuler = () => executer('annuler', async () => {
    const msg = d.type === 'facture' ? 'Le stock des articles sera réintégré. Cette action est définitive.'
      : d.type === 'avoir' ? 'Son imputation sur la facture est retirée et le stock retourné ressort. Cette action est définitive.'
      : 'Cette action est définitive.';
    if (!(await confirmer(`Annuler ${d.numero}`, msg, 'Annuler le document', true))) return;
    await annulerDocument(supabase, d.id);
    vibrerSucces();
    await recharger();
  });

  const convertir = () => executer('convertir', async () => {
    const factureId = await convertirProforma(supabase, d.id);
    router.replace({ pathname: '/document/editer', params: { id: factureId, type: 'facture' } });
  });

  return (
    <>
      <Stack.Screen options={{
        title: d.numero ?? libelle,
        headerRight: documentModifiable(d) && (d.statut === 'brouillon' || peut('modifier_valide')) ? () => (
          <BoutonIcone icone="modifier" libelle="Modifier"
            onPress={() => router.push({ pathname: '/document/editer', params: { id: d.id, type: d.type } })} />
        ) : undefined,
      }} />
      <Ecran enTete rafraichir={recharger}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
            <ThemedText type="small" themeColor="textSecondary">{libelle} · {new Date(`${d.date}T00:00:00`).toLocaleDateString('fr-FR')}</ThemedText>
            <Badge libelle={s.libelle} ton={s.ton} />
          </View>
          <ThemedText type="smallBold" style={{ fontSize: 22, lineHeight: 28 }}>{d.client_nom}</ThemedText>
          {d.client_telephone && <ThemedText type="small" themeColor="textSecondary">{d.client_telephone}</ThemedText>}
        </View>
        <Bouton titre={apercu ? "Masquer l'aperçu" : 'Aperçu du document'} icone="document" variante="secondaire"
          onPress={() => setApercu((v) => !v)} />
        {apercu && parametres && <ApercuHtml html={htmlDocument({ document: d, lignes, reglements, parametres })} zoomable />}

        {d.type !== 'bl' && (
          <Carte>
            <Info libelle="Total" valeur={m(d.total)} fort />
            {d.type === 'facture' && (
              <>
                <Info libelle="Payé" valeur={m(d.montant_paye)} />
                <Info libelle="Reste à payer" valeur={m(reste)} fort={reste > 0} />
              </>
            )}
          </Carte>
        )}

        <View style={{ gap: Spacing.two }}>
          {d.type === 'facture' && d.statut === 'emis' && (
            <Bouton titre={`Encaisser ${m(reste)}`} icone="paiement" onPress={() => router.push({ pathname: '/document/reglement', params: { id: d.id } })} />
          )}
          {d.type === 'facture' && d.statut === 'emis' && creditDisponible > 0 && (
            <Bouton titre={`Utiliser un crédit (${m(creditDisponible)})`} variante="secondaire"
              onPress={() => router.push({ pathname: '/document/credit', params: { id: d.id } })} />
          )}
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <Bouton titre="Partager PDF" icone="partager" variante="secondaire" chargement={occupe === 'pdf'}
              onPress={() => executer('pdf', () => partagerPdf(d.id, parametres))} />
            <Bouton titre="Imprimer" icone="imprimer" variante="secondaire" onPress={() => executer('imprimer', () => imprimer(d.id, parametres))} />
          </View>
          {documentModifiable(d) && (d.statut === 'brouillon' || peut('modifier_valide')) && (
            <Bouton titre={`Modifier la ${libelle.toLowerCase()}`} icone="modifier" variante="secondaire"
              onPress={() => router.push({ pathname: '/document/editer', params: { id: d.id, type: d.type } })} />
          )}
          {d.client_telephone && (
            <Bouton titre="Envoyer sur WhatsApp" variante="secondaire" chargement={occupe === 'wa'}
              onPress={() => executer('wa', () => envoyerSurWhatsApp(d.id, parametres))} />
          )}
          {d.type === 'proforma' && d.statut === 'emis' && (
            <View style={{ flexDirection: 'row', gap: Spacing.two }}>
              <Bouton titre="Accepté → facture" icone="valider" onPress={convertir} chargement={occupe === 'convertir'} />
              <Bouton titre="Refusé" variante="secondaire" onPress={() => executer('refuser', async () => { await refuserProforma(supabase, d.id); await recharger(); })} />
            </View>
          )}
          {d.type === 'facture' && (d.statut === 'emis' || d.statut === 'paye') && (
            <Bouton titre="Créer le bon de livraison" icone="livraison" variante="secondaire"
              onPress={() => router.push({ pathname: '/document/livraison', params: { id: d.id } })} />
          )}
          {d.type === 'facture' && (d.statut === 'emis' || d.statut === 'paye') && peut('annuler') && (
            <Bouton titre="Créer un avoir" icone="annuler" variante="secondaire" chargement={occupe === 'avoir'}
              onPress={() => executer('avoir', async () => {
                const avoirId = await creerAvoir(supabase, d.id);
                router.push({ pathname: '/document/editer', params: { id: avoirId, type: 'avoir' } });
              })} />
          )}
        </View>

        <Section titre={`Articles (${lignes.length})`}>
          {lignes.map((l, i) => (
            <LigneListe key={l.id ?? i} titre={l.designation}
              sousTitre={`${d.type === 'bl' ? `${formaterQuantite(l.quantite)} ${l.unite ?? ''}` : `${formaterQuantite(l.quantite)} × ${m(l.prix_unitaire)}`}${multiEmplacements && l.emplacement_id ? ` · ${nomEmplacement(l.emplacement_id)}` : ''}`}
              droite={d.type === 'bl' ? undefined : m(l.total ?? 0)}
              onPress={l.produit_id ? () => router.push(`/produit/${l.produit_id}`) : undefined} />
          ))}
        </Section>

        {d.type !== 'bl' && (d.montant_taxe !== 0 || !!d.montant_remise) && (
          <Carte>
            <Info libelle="Sous-total" valeur={m(d.sous_total)} />
            {!!d.montant_remise && <Info libelle={libelleRemise(remiseDuDocument(d))} valeur={`- ${m(d.montant_remise)}`} />}
            {d.montant_taxe !== 0 && <Info libelle={`${d.taxe_nom} ${d.taxe_taux} %${d.taxe_incluse ? ' (incluse)' : ''}`} valeur={m(d.montant_taxe)} />}
            <Info libelle="Total" valeur={m(d.total)} fort />
          </Carte>
        )}

        {reglements.length > 0 && (
          <Section titre="Règlements">
            {reglements.map((r) => (
              <LigneListe key={r.id} icone="paiement" titre={LIBELLES_MODE_PAIEMENT[r.mode]}
                sousTitre={`${new Date(`${r.date}T00:00:00`).toLocaleDateString('fr-FR')}${r.reference ? ` · ${r.reference}` : ''}`}
                droite={m(r.montant)}
                onPress={d.statut === 'annule' || !peut('supprimer') ? undefined : async () => {
                  if (await confirmer('Supprimer le règlement', `Supprimer le règlement de ${m(r.montant)} ?`, 'Supprimer', true)) {
                    await executer('reg', async () => { await supprimerReglement(supabase, r.id); await recharger(); });
                  }
                }} />
            ))}
          </Section>
        )}

        {d.type === 'bl' && d.livreur && <Carte><Info libelle="Livreur" valeur={d.livreur} /></Carte>}
        {/* Bon de livraison : date modifiable même validé (vendeur : brouillon seulement) */}
        {dateModifiable(d) && (d.statut === 'brouillon' || peut('modifier_valide')) && (
          <Carte>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two }}>
              <ThemedText type="smallBold">Date du bon</ThemedText>
              <ChampDate libelle="Date du bon de livraison" valeur={d.date}
                onChange={(date) => executer('date', async () => { await modifierDateDocument(supabase, d.id, date); await recharger(); vibrerSucces(); })} />
            </View>
          </Carte>
        )}
        {d.type === 'facture' && multiEmplacements && <Carte><Info libelle="Emplacement" valeur={nomEmplacement(d.emplacement_id)} /></Carte>}
        {d.type === 'avoir' && (
          <Carte>
            <Info libelle="Nature" valeur={d.retour_stock === false ? 'Remise (sans retour en stock)' : 'Retour de marchandises'} />
            <ThemedText type="small" themeColor="textSecondary">
              Imputé d’office sur la facture d’origine ; le reste éventuel est un crédit du client, utilisable sur ses autres factures.
            </ThemedText>
          </Carte>
        )}
        {avoirs.length > 0 && (
          <Section titre="Avoirs">
            {avoirs.map((a) => {
              const sa = statutAffiche(a);
              return (
                <LigneListe key={a.id} icone="document" titre={a.numero ?? 'Brouillon'} droite={m(a.total)} badge={<Badge libelle={sa.libelle} ton={sa.ton} />}
                  onPress={() => router.push(a.statut === 'brouillon' ? { pathname: '/document/editer', params: { id: a.id, type: 'avoir' } } : `/document/${a.id}`)} />
              );
            })}
          </Section>
        )}
        {d.source_id && (
          <LigneListe icone="document" titre={d.type === 'facture' ? 'Proforma d’origine' : 'Facture d’origine'} onPress={() => router.push(`/document/${d.source_id}`)} />
        )}
        {d.notes && <Carte titre="Notes"><ThemedText type="small">{d.notes}</ThemedText></Carte>}

        {d.statut !== 'annule' && d.statut !== 'refuse' && d.statut !== 'accepte' && peut('annuler') && (
          <Bouton titre={`Annuler ${d.type === 'bl' ? 'le bon' : d.type === 'avoir' ? 'l’avoir' : 'la ' + libelle.toLowerCase()}`} icone="annuler" variante="danger"
            onPress={annuler} chargement={occupe === 'annuler'} />
        )}
      </Ecran>
    </>
  );
}
