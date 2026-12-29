import { requireOptionalNativeModule } from 'expo';

/** Ligne de texte reconnue, position en pixels (origine en haut à gauche). */
export interface LigneReconnue {
  texte: string;
  gauche: number;
  haut: number;
  droite: number;
  bas: number;
}

export interface TexteImage {
  largeur: number;
  hauteur: number;
  lignes: LigneReconnue[];
}

interface ModuleLectureTexte {
  lireTexteAsync(uri: string): Promise<TexteImage>;
}

/** Module natif (Apple Vision sur iOS, ML Kit sur Android) ; null dans un build qui ne l'a pas encore. */
export default requireOptionalNativeModule<ModuleLectureTexte>('LectureTexte');
