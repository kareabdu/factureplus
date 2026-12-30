import { useState } from 'react';
import { Linking, View, type LayoutChangeEvent } from 'react-native';
import { WebView } from 'react-native-webview';

/** Largeur CSS d'une page A4 à 96 ppp : le document est mis à l'échelle de l'écran, comme une page. */
const LARGEUR_A4 = 794;

/** Un lien du document (site web de l'entreprise) s'ouvre dans le navigateur, jamais dans l'aperçu. */
const ouvrirDehors = (url: string) => {
  if (/^https?:\/\//i.test(url)) Linking.openURL(url).catch(() => {});
};

/**
 * Aperçu réel d'un document HTML (facture, proforma, bon) dans les proportions d'une page A4.
 * zoomable : pincer pour agrandir et faire défiler ; sinon miniature figée.
 * Version navigateur (/app) : apercu-html.web.tsx.
 */
export function ApercuHtml({ html, zoomable = false, pages = 1 }: { html: string; zoomable?: boolean; pages?: number }) {
  const [largeur, setLargeur] = useState(0);
  const viewport = `<meta name="viewport" content="width=${LARGEUR_A4}, initial-scale=${largeur ? largeur / LARGEUR_A4 : 0.4}, `
    + `minimum-scale=${largeur ? largeur / LARGEUR_A4 : 0.4}, maximum-scale=${zoomable ? 4 : largeur ? largeur / LARGEUR_A4 : 0.4}, `
    + `user-scalable=${zoomable ? 'yes' : 'no'}">`;
  const source = html.replace(/<meta name="viewport"[^>]*>/, viewport);
  return (
    <View onLayout={(e: LayoutChangeEvent) => setLargeur(e.nativeEvent.layout.width)}
      style={{ width: '100%', aspectRatio: 210 / (297 * pages), backgroundColor: '#FFFFFF', borderRadius: 6, overflow: 'hidden' }}
      pointerEvents={zoomable ? 'auto' : 'none'}>
      {largeur > 0 && (
        <WebView key={Math.round(largeur)} originWhitelist={['*']} source={{ html: source }} scrollEnabled={zoomable}
          scalesPageToFit={false} setBuiltInZoomControls={zoomable} setDisplayZoomControls={false}
          showsVerticalScrollIndicator={zoomable} style={{ flex: 1, backgroundColor: '#FFFFFF' }}
          onShouldStartLoadWithRequest={(r) => {
            if (!/^https?:\/\//i.test(r.url)) return true; // chargement du HTML lui-même (about:blank, data:)
            ouvrirDehors(r.url);
            return false;
          }}
          onOpenWindow={(e) => ouvrirDehors(e.nativeEvent.targetUrl)} />
      )}
    </View>
  );
}
