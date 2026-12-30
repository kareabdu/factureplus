import type { ModeleDocument, TypeDocument } from '@factureplus/core';
import { useState } from 'react';

import { ChoixModele } from '@/components/choix-modele';
import { EcranParametres, type OutilsParametres } from '@/components/formulaire-parametres';
import { Interrupteur, Pastilles, Section } from '@/components/ui';

/** Réglages › Entreprise et factures › Modèles de documents : modèle et couleur par type, image des produits. */
export default function Modeles() {
  return (
    <EcranParametres champs={['modele_document', 'modele_proforma', 'modele_bl', 'couleur_document', 'images_produits_document']}>
      {(o) => <Contenu {...o} />}
    </EcranParametres>
  );
}

function Contenu({ s, maj, parametres }: OutilsParametres) {
  const [typeModele, setTypeModele] = useState<TypeDocument>('facture');
  const propre = typeModele === 'proforma' ? s.modele_proforma : typeModele === 'bl' ? s.modele_bl : null;
  return (
    <>
      <Section titre="Modèle par type de document">
        <Pastilles options={[{ code: 'facture', libelle: 'Facture' }, { code: 'proforma', libelle: 'Proforma' }, { code: 'bl', libelle: 'Bon de livraison' }]}
          valeur={typeModele} onChange={setTypeModele} />
        {typeModele !== 'facture' && (
          <Interrupteur libelle="Même modèle que les factures"
            valeur={propre == null}
            onChange={(meme) => maj(typeModele === 'proforma'
              ? { modele_proforma: meme ? null : (s.modele_document ?? 'classique') }
              : { modele_bl: meme ? null : (s.modele_document ?? 'classique') })} />
        )}
        {(typeModele === 'facture' || propre != null) && (
          <ChoixModele key={typeModele} type={typeModele} sansCouleur={typeModele !== 'facture'}
            modele={(propre ?? s.modele_document ?? 'classique') as ModeleDocument}
            couleur={s.couleur_document ?? '#147A2E'} parametres={{ ...parametres, ...s } as typeof parametres}
            onChange={(c) => {
              if (c.couleur_document) maj({ couleur_document: c.couleur_document });
              if (c.modele) maj(typeModele === 'proforma' ? { modele_proforma: c.modele } : typeModele === 'bl' ? { modele_bl: c.modele } : { modele_document: c.modele });
            }} />
        )}
      </Section>
      <Section titre="Contenu des documents">
        <Interrupteur libelle="Image des produits sur les documents" valeur={!!s.images_produits_document}
          onChange={(images_produits_document) => maj({ images_produits_document })}
          aide="Colonne « Image » (photo du produit) sur les factures, proformas et bons de livraison. Vide pour un article sans photo." />
      </Section>
    </>
  );
}
