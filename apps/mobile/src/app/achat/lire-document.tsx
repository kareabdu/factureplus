import {
  analyserDocument, chargerProduit, creerProduit, formaterMontant, formaterQuantite, fusionnerPages, lireMontant, lireQuantite, listerFournisseurs,
  produitsRapprochables, rapprocherFournisseur, rapprocherProduit, type DocumentLu, type Fournisseur, type LigneLue,
} from '@factureplus/core';
import * as ImagePicker from 'expo-image-picker';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Alerte, Badge, Bouton, BoutonIcone, Carte, Champ, Ecran, Info, LigneListe, Section, useRevelerAuFocus } from '@/components/ui';
import { Rayons, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { signalerErreur, vibrerSucces } from '@/lib/confirmer';
import { useEquipe } from '@/lib/espace';
import { abandonner, choisirFournisseur, choisirProduit, repondre, type DocumentAchatLu } from '@/lib/selection';
import { supabase } from '@/lib/supabase';
import LectureTexte from '../../../modules/lecture-texte';

type Produit = Awaited<ReturnType<typeof produitsRapprochables>>[number];

/** Ligne lue, telle que l'utilisateur la vérifie. */
type LigneVerifiee = {
  cle: string;
  lue: LigneLue;
  produit: { id: string; nom: string; unite: string } | null;
  /** Produit proposé d'office (ressemblance du nom) : à confirmer */
  propose: boolean;
  quantite: number;
  cout_unitaire: number;
  incluse: boolean;
};

const CLE = 'document-achat';

/**
 * Lecture d'un document fournisseur (facture, reçu, bordereau de livraison) sur le téléphone, sans réseau :
 * photo d'une ou plusieurs pages → lignes lues → rapprochement avec le catalogue → vérification → achat.
 */
export default function LireDocument() {
  const { equipeId, parametres } = useEquipe();
  const theme = useTheme();
  const reveler = useRevelerAuFocus();
  const symbole = parametres?.symbole_devise ?? 'FCFA';
  const repondu = useRef(false);
  const [pages, setPages] = useState<DocumentLu[]>([]);
  const [lignes, setLignes] = useState<LigneVerifiee[]>([]);
  const [fournisseur, setFournisseur] = useState<{ id: string | null; nom: string }>({ id: null, nom: '' });
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');
  const [lecture, setLecture] = useState(false);
  const [creation, setCreation] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const catalogue = useRef<Produit[] | null>(null);
  const fournisseurs = useRef<Fournisseur[] | null>(null);

  // Écran fermé sans valider : l'achat ne reçoit rien
  useEffect(() => () => { if (!repondu.current) abandonner(CLE); }, []);

  const disponible = Platform.OS !== 'web' && LectureTexte != null;
  const document = pages.length ? fusionnerPages(pages) : null;

  async function photographier(camera: boolean) {
    setErreur(null);
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return signalerErreur('Autorisez la caméra dans les réglages du téléphone.', 'Caméra refusée');
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.9 };
    const r = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const photo = !r.canceled ? r.assets[0] : null;
    if (!photo || !LectureTexte) return;
    setLecture(true);
    try {
      const [texte, produits, tiers] = await Promise.all([
        LectureTexte.lireTexteAsync(photo.uri),
        catalogue.current ?? produitsRapprochables(supabase, equipeId),
        fournisseurs.current ?? listerFournisseurs(supabase, equipeId),
      ]);
      catalogue.current = produits;
      fournisseurs.current = tiers;
      const page = analyserDocument(texte.lignes);
      if (!page.lignes.length) {
        setErreur('Aucune ligne d’article trouvée sur cette photo. Cadrez le tableau des articles, bien à plat et éclairé, puis réessayez.');
        return;
      }
      // En-tête : repris de la première page lue
      if (!pages.length) {
        const connu = rapprocherFournisseur(page.fournisseur, tiers);
        setFournisseur(connu ? { id: connu.id, nom: connu.nom } : { id: null, nom: page.fournisseur ?? '' });
        setReference(page.reference ?? '');
        setDate(page.date ?? '');
      }
      setPages((ps) => [...ps, page]);
      setLignes((ls) => [...ls, ...page.lignes.map((l, i) => preparer(l, produits, `${pages.length}-${i}`))]);
      vibrerSucces();
    } catch (e) {
      setErreur((e as Error).message || 'Lecture impossible');
    } finally {
      setLecture(false);
    }
  }

  function preparer(l: LigneLue, produits: Produit[], cle: string): LigneVerifiee {
    const r = rapprocherProduit(l, produits);
    const p = r ? produits.find((x) => x.id === r.produit_id) ?? null : null;
    return {
      cle, lue: l, produit: p ? { id: p.id, nom: p.nom, unite: p.unite } : null, propose: r?.par === 'nom',
      quantite: l.quantite, cout_unitaire: l.cout_unitaire, incluse: true,
    };
  }

  const maj = (cle: string, champs: Partial<LigneVerifiee>) => setLignes((ls) => ls.map((x) => (x.cle === cle ? { ...x, ...champs } : x)));

  async function changerProduit(l: LigneVerifiee) {
    const p = await choisirProduit();
    if (p) maj(l.cle, { produit: { id: p.id, nom: p.nom, unite: p.unite }, propose: false, incluse: true });
  }

  async function creer(l: LigneVerifiee) {
    setCreation(l.cle);
    try {
      const nom = l.lue.designation.slice(0, 200);
      const id = await creerProduit(supabase, equipeId, { nom, prix_achat: l.cout_unitaire, code_barres: /^\d{8,14}$/.test(l.lue.code ?? '') ? l.lue.code : null });
      const p = await chargerProduit(supabase, id);
      maj(l.cle, { produit: { id, nom: p.nom, unite: p.unite }, propose: false, incluse: true });
      catalogue.current = null; // rechargé à la prochaine page
    } catch (e) {
      signalerErreur(e);
    } finally {
      setCreation(null);
    }
  }

  async function fournisseurConnu() {
    const f = await choisirFournisseur();
    if (f) setFournisseur({ id: f.id, nom: f.nom });
  }

  const retenues = lignes.filter((l) => l.incluse);
  const sansProduit = retenues.filter((l) => !l.produit).length;
  const total = retenues.reduce((s, l) => s + Math.round(l.quantite * l.cout_unitaire), 0);
  const ecart = document?.total != null && total !== document.total;

  function verser() {
    if (!retenues.length) return setErreur('Gardez au moins une ligne.');
    if (sansProduit) return setErreur(`Choisissez ou créez le produit de ${sansProduit > 1 ? `${sansProduit} lignes` : 'une ligne'}, ou ignorez-la.`);
    if (retenues.some((l) => !(l.quantite > 0))) return setErreur('Chaque ligne gardée doit avoir une quantité.');
    // Un même produit lu sur plusieurs lignes : quantités additionnées, coût moyen
    const parProduit = new Map<string, DocumentAchatLu['lignes'][number]>();
    for (const l of retenues) {
      const p = l.produit!;
      const deja = parProduit.get(p.id);
      if (deja) {
        const quantite = deja.quantite + l.quantite;
        deja.cout_unitaire = Math.round((deja.quantite * deja.cout_unitaire + l.quantite * l.cout_unitaire) / quantite);
        deja.quantite = quantite;
      } else {
        parProduit.set(p.id, { produit_id: p.id, nom: p.nom, unite: p.unite, quantite: l.quantite, cout_unitaire: l.cout_unitaire });
      }
    }
    repondu.current = true;
    repondre(CLE, {
      fournisseur_id: fournisseur.id, fournisseur_nom: fournisseur.nom.trim() || null,
      reference: reference.trim() || null, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
      lignes: [...parProduit.values()],
    } satisfies DocumentAchatLu);
  }

  if (!disponible) {
    return (
      <Ecran enTete>
        <Alerte type="info">
          {Platform.OS === 'web'
            ? 'La lecture des documents se fait dans l’application iPhone ou Android.'
            : 'Mettez à jour FacturePlus pour lire les documents fournisseurs avec l’appareil photo.'}
        </Alerte>
      </Ecran>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Lire un document' }} />
      <Ecran enTete pied={lignes.length ? (
        <Bouton titre={`Ajouter ${retenues.length} ligne${retenues.length > 1 ? 's' : ''} à l’achat`} icone="valider" onPress={verser}
          desactive={lecture || !retenues.length} />
      ) : undefined}>
        {erreur && <Alerte>{erreur}</Alerte>}

        {!pages.length ? (
          <Carte>
            <ThemedText type="smallBold">Facture, reçu ou bordereau de livraison</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Photographiez le document bien à plat, sans reflet, avec tout le tableau des articles. La lecture se fait sur le
              téléphone, sans connexion. Vous vérifiez chaque ligne avant de l’ajouter à l’achat.
            </ThemedText>
          </Carte>
        ) : (
          <Section titre={pages.length > 1 ? `Document (${pages.length} pages)` : 'Document'}>
            {fournisseur.id
              ? <LigneListe icone="fournisseur" titre={fournisseur.nom} sousTitre="Fournisseur reconnu" onPress={fournisseurConnu} />
              : (
                <>
                  <Champ libelle="Fournisseur lu" value={fournisseur.nom} onChangeText={(nom) => setFournisseur({ id: null, nom })} />
                  <Bouton titre="Choisir un fournisseur enregistré" icone="fournisseur" variante="secondaire" onPress={fournisseurConnu} />
                </>
              )}
            <Champ libelle="N° du document" value={reference} onChangeText={setReference} />
            <Champ libelle="Date" value={date} onChangeText={setDate} placeholder="AAAA-MM-JJ" />
          </Section>
        )}

        {lignes.length > 0 && (
          <Section titre={`Lignes lues (${lignes.length})`}>
            {lignes.map((l) => (
              <View key={l.cle} style={[styles.ligne, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: l.incluse ? 1 : 0.55 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                  <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }} numberOfLines={2}>Lu : {l.lue.designation}</ThemedText>
                  {!l.lue.coherente && l.incluse && <Badge libelle="À vérifier" ton="attention" />}
                  <BoutonIcone icone={l.incluse ? 'annuler' : 'ajouter'} libelle={l.incluse ? 'Ignorer la ligne' : 'Garder la ligne'}
                    couleur={l.incluse ? theme.textSecondary : theme.primary} onPress={() => maj(l.cle, { incluse: !l.incluse })} />
                </View>
                {l.incluse && (
                  <>
                    {l.produit
                      ? <LigneListe icone="produits" titre={l.produit.nom} sousTitre={l.propose ? 'Produit proposé : touchez pour changer' : 'Touchez pour changer'}
                          onPress={() => changerProduit(l)} />
                      : (
                        <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                          <View style={{ flex: 1 }}><Bouton titre="Choisir" icone="produits" variante="secondaire" onPress={() => changerProduit(l)} /></View>
                          <View style={{ flex: 1 }}><Bouton titre="Créer" icone="ajouter" variante="secondaire" onPress={() => creer(l)} chargement={creation === l.cle} /></View>
                        </View>
                      )}
                    <View style={{ flexDirection: 'row', gap: Spacing.two, alignItems: 'center' }}>
                      <TextInput defaultValue={formaterQuantite(l.quantite)} keyboardType="decimal-pad" selectTextOnFocus onFocus={reveler} accessibilityLabel="Quantité"
                        onChangeText={(t) => { const q = lireQuantite(t); if (q) maj(l.cle, { quantite: q }); }}
                        style={[styles.saisie, { width: 80, color: theme.text, borderColor: theme.border }]} />
                      <ThemedText type="small" themeColor="textSecondary">{l.produit?.unite ?? ''} × coût</ThemedText>
                      <TextInput defaultValue={formaterMontant(l.cout_unitaire, null)} keyboardType="number-pad" selectTextOnFocus onFocus={reveler} accessibilityLabel="Coût unitaire"
                        onChangeText={(t) => maj(l.cle, { cout_unitaire: lireMontant(t) ?? 0 })}
                        style={[styles.saisie, { flex: 1, textAlign: 'right', color: theme.text, borderColor: theme.border }]} />
                    </View>
                    <ThemedText type="smallBold" style={{ alignSelf: 'flex-end' }}>{formaterMontant(Math.round(l.quantite * l.cout_unitaire), symbole)}</ThemedText>
                  </>
                )}
              </View>
            ))}
          </Section>
        )}

        {lignes.length > 0 && (
          <Carte>
            <Info libelle="Total des lignes gardées" valeur={formaterMontant(total, symbole)} fort />
            {document?.total != null && <Info libelle="Total lu sur le document" valeur={formaterMontant(document.total, symbole)} />}
            {ecart && <Alerte type="attention">Les deux totaux diffèrent : vérifiez les quantités et les coûts, ou une ligne mal lue.</Alerte>}
          </Carte>
        )}

        {lecture ? (
          <View style={{ alignItems: 'center', gap: Spacing.two, padding: Spacing.three }}>
            <ActivityIndicator />
            <ThemedText type="small" themeColor="textSecondary">Lecture du document…</ThemedText>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            <View style={{ flex: 1 }}>
              <Bouton titre={pages.length ? 'Page suivante' : 'Photographier'} icone="photo" variante={pages.length ? 'secondaire' : 'primaire'} onPress={() => photographier(true)} />
            </View>
            <View style={{ flex: 1 }}><Bouton titre="Galerie" variante="secondaire" onPress={() => photographier(false)} /></View>
          </View>
        )}
      </Ecran>
    </>
  );
}

const styles = StyleSheet.create({
  ligne: { borderWidth: 1, borderRadius: Rayons.moyen, padding: Spacing.three, gap: Spacing.two },
  saisie: { height: 42, borderWidth: 1, borderRadius: Rayons.petit, paddingHorizontal: Spacing.two, fontSize: 16 },
});
