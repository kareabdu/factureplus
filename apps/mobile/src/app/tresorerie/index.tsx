import {
  formaterMontant, LIBELLES_ORIGINE_TRESORERIE, LIBELLES_TYPE_COMPTE, listerComptes, mouvementsTresorerie, soldesTresorerie,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, Carte, Ecran, Info, LigneListe, Pastilles, Section, Vide } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

/**
 * Trésorerie : solde de chaque compte (caisse, Wave, Orange Money, banque), derniers mouvements, apports,
 * retraits, transferts et clôture de caisse.
 */
export default function Tresorerie() {
  const { equipeId, parametres } = useEquipe();
  const theme = useTheme();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const m = (v: number) => formaterMontant(v, symbole);
  const [filtre, setFiltre] = useState('');
  const comptes = useDonnees(async () => {
    const [liste, soldes] = await Promise.all([listerComptes(supabase, equipeId), soldesTresorerie(supabase, equipeId)]);
    return liste.map((c) => ({ ...c, solde: soldes.get(c.id) ?? 0 }));
  }, [equipeId]);
  const mouvements = useDonnees(() => mouvementsTresorerie(supabase, equipeId, { compteId: filtre || null, limite: 60 }), [equipeId, filtre]);
  const { recharger: rc } = comptes;
  const { recharger: rm } = mouvements;
  const rafraichir = useCallback(() => Promise.all([rc(), rm()]), [rc, rm]);
  useFocusEffect(useCallback(() => { void rafraichir(); }, [rafraichir]));

  const liste = comptes.donnees ?? [];
  const actifs = liste.filter((c) => c.actif);
  const total = actifs.reduce((s, c) => s + c.solde, 0);
  const nomCompte = (id: string) => liste.find((c) => c.id === id)?.nom ?? '';
  const ouvrir = (type: 'operation' | 'transfert' | 'cloture') =>
    router.push({ pathname: '/tresorerie/operation', params: { type, compte: filtre || undefined } });

  return (
    <Ecran enTete rafraichir={rafraichir}>
      {comptes.erreur && <Alerte>{comptes.erreur}</Alerte>}
      <Carte>
        <Info libelle="Disponible (tous les comptes)" valeur={m(total)} fort />
        {actifs.map((c) => <Info key={c.id} libelle={c.nom} valeur={m(c.solde)} />)}
      </Carte>
      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <View style={{ flex: 1 }}><Bouton titre="Apport / retrait" variante="secondaire" onPress={() => ouvrir('operation')} desactive={!actifs.length} /></View>
        <View style={{ flex: 1 }}><Bouton titre="Transfert" variante="secondaire" onPress={() => ouvrir('transfert')} desactive={actifs.length < 2} /></View>
      </View>
      <Bouton titre="Clôturer la caisse" icone="tresorerie" onPress={() => ouvrir('cloture')} desactive={!actifs.length} />

      <Section titre="Mouvements">
        <Pastilles options={[{ code: '', libelle: 'Tous' }, ...liste.map((c) => ({ code: c.id, libelle: c.nom }))]} valeur={filtre} onChange={setFiltre} />
        {mouvements.erreur && <Alerte>{mouvements.erreur}</Alerte>}
        {mouvements.donnees?.length === 0 && (
          <Vide icone="tresorerie" titre="Aucun mouvement" texte="Encaissements, dépenses, achats payés et opérations de caisse apparaissent ici." />
        )}
        {(mouvements.donnees ?? []).map((x, i) => (
          <LigneListe key={`${x.origine}-${x.operation_id ?? x.document_id ?? x.achat_id ?? x.depense_id}-${i}`}
            titre={x.libelle || LIBELLES_ORIGINE_TRESORERIE[x.origine]}
            sousTitre={[new Date(`${x.date}T00:00:00`).toLocaleDateString('fr-FR'), LIBELLES_ORIGINE_TRESORERIE[x.origine], filtre ? null : nomCompte(x.compte_id)].filter(Boolean).join(' · ')}
            sousDroite={<ThemedText type="smallBold" style={{ fontSize: 15, color: x.montant < 0 ? theme.danger : theme.primary }}>
              {x.montant > 0 ? '+' : ''}{m(x.montant)}
            </ThemedText>}
            onPress={x.document_id ? () => router.push(`/document/${x.document_id}`)
              : x.achat_id ? () => router.push(`/achat/${x.achat_id}`)
              : x.depense_id ? () => router.push({ pathname: '/depense/editer', params: { id: x.depense_id! } }) : undefined} />
        ))}
      </Section>

      <Section titre="Comptes" action={<Bouton titre="Nouveau" variante="secondaire" icone="ajouter" onPress={() => router.push('/tresorerie/compte')} />}>
        {liste.map((c) => (
          <LigneListe key={c.id} icone="tresorerie" titre={c.nom} sousTitre={LIBELLES_TYPE_COMPTE[c.type]} droite={m(c.solde)}
            badge={!c.actif ? <Badge libelle="Désactivé" /> : undefined}
            onPress={() => router.push({ pathname: '/tresorerie/compte', params: { id: c.id } })} />
        ))}
      </Section>
    </Ecran>
  );
}
