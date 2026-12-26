import {
  annulerAcompte, chargerClient, creditsClient, creerClient, formaterMontant, LIBELLES_MODE_PAIEMENT, listerAcomptes, listerDocuments,
  modifierClient, resteAPayer, statutAffiche, supprimerClient,
} from '@factureplus/core';
import { useDonnees } from '@factureplus/core/react';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { FicheContact } from '@/components/fiche-contact';
import { Badge, Bouton, ChargementPlein, Info, LigneListe, Section } from '@/components/ui';
import { confirmer, signalerErreur } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { supabase } from '@/lib/supabase';

export default function FicheClient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const nouveau = id === 'nouveau';
  const { equipeId, parametres, peut } = useEquipe();
  const m = (v: number) => formaterMontant(v, parametres?.symbole_devise);
  const { donnees, recharger } = useDonnees(
    () => (nouveau ? Promise.resolve(null) : Promise.all([
      chargerClient(supabase, id), listerDocuments(supabase, equipeId, 'facture', { clientId: id, limite: 50 }),
      listerAcomptes(supabase, equipeId, id), creditsClient(supabase, id),
    ])),
    [id, equipeId],
  );
  // Retour d'un acompte ou d'une facture : soldes à jour
  useFocusEffect(useCallback(() => { if (!nouveau) void recharger(); }, [nouveau, recharger]));

  if (!nouveau && !donnees) return <ChargementPlein />;
  const [client, factures, acomptes, credits] = donnees ?? [null, [], [], []];
  const creditDisponible = credits.reduce((s, c) => s + c.disponible, 0);
  const disponible = (acompteId: string) => credits.find((c) => c.id === acompteId)?.disponible ?? 0;
  const du = factures.filter((f) => f.statut === 'emis').reduce((s, f) => s + resteAPayer(f), 0);

  return (
    <>
      <Stack.Screen options={{ title: nouveau ? 'Nouveau client' : client?.nom }} />
      <FicheContact
        initial={client ?? { nom: '' }}
        enregistrer={(s) => (nouveau ? creerClient(supabase, equipeId, s) : modifierClient(supabase, id, s))}
        supprimer={nouveau || !peut('supprimer') ? undefined : () => supprimerClient(supabase, id)}>
        {!nouveau && (
          <Section titre="Factures">
            {du > 0 && <Info libelle="Reste à encaisser" valeur={m(du)} fort />}
            <Bouton titre="Nouvelle facture pour ce client" icone="ventes" variante="secondaire"
              onPress={() => router.push({ pathname: '/document/editer', params: { type: 'facture', client_id: id } })} />
            {factures.map((f) => {
              const s = statutAffiche(f);
              return (
                <LigneListe key={f.id} titre={f.numero ?? 'Brouillon'} sousTitre={new Date(`${f.date}T00:00:00`).toLocaleDateString('fr-FR')}
                  droite={m(f.total)} badge={<Badge libelle={s.libelle} ton={s.ton} />}
                  onPress={() => router.push(f.statut === 'brouillon' ? { pathname: '/document/editer', params: { id: f.id } } : `/document/${f.id}`)} />
              );
            })}
          </Section>
        )}
        {!nouveau && (
          <Section titre="Acomptes et avoirs">
            {creditDisponible > 0 && <Info libelle="Crédit disponible" valeur={m(creditDisponible)} fort />}
            <Bouton titre="Enregistrer un acompte" icone="paiement" variante="secondaire"
              onPress={() => router.push({ pathname: '/client/acompte', params: { client: id } })} />
            {acomptes.map((a) => (
              <LigneListe key={a.id} titre={a.numero}
                sousTitre={`${new Date(`${a.date}T00:00:00`).toLocaleDateString('fr-FR')} · ${LIBELLES_MODE_PAIEMENT[a.mode]}${a.statut === 'valide' ? ` · reste ${m(disponible(a.id))}` : ''}`}
                droite={m(a.montant)} badge={a.statut === 'annule' ? <Badge libelle="Annulé" ton="danger" /> : undefined}
                onPress={a.statut === 'valide' && peut('annuler') && disponible(a.id) === a.montant ? async () => {
                  if (!(await confirmer("Annuler l'acompte", `${a.numero} sortira de la trésorerie.`, 'Annuler l’acompte', true))) return;
                  try { await annulerAcompte(supabase, a.id); await recharger(); } catch (e) { signalerErreur(e); }
                } : undefined} />
            ))}
            {credits.filter((c) => c.type === 'avoir').map((c) => (
              <LigneListe key={c.id} titre={`Avoir ${c.numero}`} sousTitre={`Reste ${m(c.disponible)}`} droite={m(c.montant)}
                onPress={() => router.push(`/document/${c.id}`)} />
            ))}
          </Section>
        )}
      </FicheContact>
    </>
  );
}
