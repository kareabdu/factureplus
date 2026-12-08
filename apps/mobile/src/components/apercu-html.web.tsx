import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';

const LARGEUR_A4 = 794;
const HAUTEUR_A4 = 1123;

/**
 * Aperçu réel d'un document HTML dans les proportions d'une page A4 (version navigateur : cadre réduit).
 * zoomable : la page défile dans le cadre ; le navigateur permet de zoomer.
 */
export function ApercuHtml({ html, zoomable = false, pages = 1 }: { html: string; zoomable?: boolean; pages?: number }) {
  const [largeur, setLargeur] = useState(0);
  const echelle = largeur / LARGEUR_A4;
  return (
    <View onLayout={(e: LayoutChangeEvent) => setLargeur(e.nativeEvent.layout.width)}
      style={{ width: '100%', aspectRatio: 210 / (297 * pages), backgroundColor: '#FFFFFF', borderRadius: 6, overflow: zoomable ? 'scroll' : 'hidden' }}>
      {largeur > 0 && (
        <iframe title="Aperçu du document" srcDoc={html} tabIndex={zoomable ? 0 : -1}
          style={{
            width: LARGEUR_A4, height: HAUTEUR_A4 * pages, border: 0, transformOrigin: 'top left', transform: `scale(${echelle})`,
            pointerEvents: zoomable ? 'auto' : 'none',
          }} />
      )}
    </View>
  );
}
