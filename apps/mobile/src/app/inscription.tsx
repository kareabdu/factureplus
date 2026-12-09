import { inscriptionCompteExistant, MESSAGE_COMPTE_EXISTANT, traduireErreur } from '@factureplus/core';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';

import { ConnexionSociale } from '@/components/connexion-sociale';
import { BoutonAideWhatsApp } from '@/components/aide-whatsapp';
import { ThemedText } from '@/components/themed-text';
import { Alerte, Bouton, Champ, Ecran, Lien } from '@/components/ui';
import { BandeauPixelMeta } from '@/lib/pixel-meta';
import { supabase } from '@/lib/supabase';

export default function Inscription() {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoye, setEnvoye] = useState(false);
  const [code, setCode] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [chargement, setChargement] = useState(false);

  async function creerCompte() {
    // Pas de nom demandé : il se complète plus tard dans « Mon compte »
    if (!email.trim()) return setErreur('Indiquez votre e-mail.');
    if (motDePasse.length < 8) return setErreur('Le mot de passe doit contenir au moins 8 caractères.');
    setErreur(null);
    setChargement(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password: motDePasse,
      options: { emailRedirectTo: Linking.createURL('/') },
    });
    setChargement(false);
    if (error) return setErreur(traduireErreur(error));
    // E-mail déjà utilisé par un compte confirmé : on le dit au lieu d'attendre un code qui n'arrivera pas
    if (inscriptionCompteExistant(data)) return setErreur(MESSAGE_COMPTE_EXISTANT);
    // Confirmation d'e-mail activée : pas de session tant que le code n'est pas saisi
    if (!data.session) setEnvoye(true);
  }

  async function confirmer() {
    if (!code.trim()) return setErreur('Saisissez le code reçu.');
    setErreur(null);
    setInfo(null);
    setChargement(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' });
    setChargement(false);
    // En cas de succès, la navigation bascule d'elle-même (Stack.Protected)
    if (error) setErreur('Code invalide ou expiré.');
  }

  async function renvoyer() {
    setErreur(null);
    setInfo(null);
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    if (error) setErreur(traduireErreur(error));
    else setInfo('Nouveau code envoyé.');
  }

  if (envoye) {
    return (
      <Ecran>
        <ThemedText type="subtitle">Confirmez votre e-mail</ThemedText>
        <Alerte type="info">
          E-mail envoyé à {email.trim()} : saisissez le code reçu ou ouvrez le lien qu&apos;il contient sur ce téléphone
          (pensez aux courriers indésirables).
        </Alerte>
        {erreur && <Alerte>{erreur}</Alerte>}
        {info && <Alerte type="succes">{info}</Alerte>}
        <Champ libelle="Code reçu" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code"
          textContentType="oneTimeCode" maxLength={8} autoFocus />
        <Bouton titre="Confirmer" onPress={confirmer} chargement={chargement} />
        <Lien titre="Renvoyer un code" onPress={renvoyer} />
        <Lien titre="Aller à la connexion" onPress={() => router.replace('/connexion')} />
        <BoutonAideWhatsApp enLigne />
      <BandeauPixelMeta />
    </Ecran>
    );
  }

  return (
    <Ecran>
      <ThemedText type="subtitle">Créer un compte</ThemedText>
      <ThemedText themeColor="textSecondary">7 jours d&apos;essai gratuit, sans engagement.</ThemedText>
      {erreur && <Alerte>{erreur}</Alerte>}
      <ConnexionSociale onErreur={setErreur} />
      <Champ libelle="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email"
        keyboardType="email-address" textContentType="emailAddress" />
      <Champ libelle="Mot de passe" value={motDePasse} onChangeText={setMotDePasse} secureTextEntry
        autoComplete="new-password" textContentType="newPassword" aide="8 caractères minimum" />
      <Bouton titre="Créer mon compte" onPress={creerCompte} chargement={chargement} />
      <Lien titre="J'ai déjà un compte" onPress={() => router.back()} />
      <BoutonAideWhatsApp enLigne />
      <BandeauPixelMeta />
    </Ecran>
  );
}
