import { useEffect, useRef, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';

import { ThemedText } from '@/components/themed-text';

const LARGEUR_A4 = 794;
const HAUTEUR_A4 = 1123;
const ZOOM_MAX = 4;

/**
 * Aperçu réel d'un document HTML dans les proportions d'une page A4 (version navigateur : cadre réduit).
 * zoomable : pincer ou les boutons − / + agrandissent l'aperçu seulement (jamais toute la page du navigateur),
 * un doigt le fait glisser une fois agrandi, un double toucher revient à la taille normale.
 */
export function ApercuHtml({ html, zoomable = false, pages = 1 }: { html: string; zoomable?: boolean; pages?: number }) {
  const [largeur, setLargeur] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [decalage, setDecalage] = useState({ x: 0, y: 0 });
  const zone = useRef<HTMLDivElement | null>(null);
  const etat = useRef({ zoom: 1, x: 0, y: 0, distance: 0, zoomDepart: 1, px: 0, py: 0, dernierToucher: 0 });
  const echelle = largeur / LARGEUR_A4;
  const hauteur = (largeur * 297 * pages) / 210;

  // Décalage gardé dans la page agrandie (pas de bord blanc au-delà du document)
  const borner = (x: number, y: number, z: number) => ({
    x: Math.min(0, Math.max(largeur - largeur * z, x)),
    y: Math.min(0, Math.max(hauteur - hauteur * z, y)),
  });
  const appliquer = (z: number, x: number, y: number) => {
    const zb = Math.min(ZOOM_MAX, Math.max(1, z));
    const d = borner(x, y, zb);
    etat.current = { ...etat.current, zoom: zb, x: d.x, y: d.y };
    setZoom(zb);
    setDecalage(d);
  };

  useEffect(() => {
    const el = zone.current;
    if (!el || !zoomable) return;
    const distance = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const debut = (e: TouchEvent) => {
      const s = etat.current;
      if (e.touches.length === 2) {
        e.preventDefault();
        s.distance = distance(e.touches);
        s.zoomDepart = s.zoom;
      } else if (e.touches.length === 1) {
        const maintenant = Date.now();
        if (maintenant - s.dernierToucher < 300) appliquer(1, 0, 0); // double toucher
        s.dernierToucher = maintenant;
        s.px = e.touches[0].clientX;
        s.py = e.touches[0].clientY;
      }
    };
    const mouvement = (e: TouchEvent) => {
      const s = etat.current;
      if (e.touches.length === 2 && s.distance) {
        // Pincer : zoom de l'aperçu seulement (le navigateur ne zoome pas la page)
        e.preventDefault();
        appliquer((s.zoomDepart * distance(e.touches)) / s.distance, s.x, s.y);
      } else if (e.touches.length === 1 && s.zoom > 1) {
        // Glisser dans l'aperçu agrandi
        e.preventDefault();
        const t = e.touches[0];
        appliquer(s.zoom, s.x + t.clientX - s.px, s.y + t.clientY - s.py);
        s.px = t.clientX;
        s.py = t.clientY;
      }
    };
    const fin = (e: TouchEvent) => { if (e.touches.length < 2) etat.current.distance = 0; };
    el.addEventListener('touchstart', debut, { passive: false });
    el.addEventListener('touchmove', mouvement, { passive: false });
    el.addEventListener('touchend', fin);
    return () => {
      el.removeEventListener('touchstart', debut);
      el.removeEventListener('touchmove', mouvement);
      el.removeEventListener('touchend', fin);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gestionnaires liés une fois par taille
  }, [zoomable, largeur, hauteur]);

  const bouton = (texte: string, action: () => void, libelle: string) => (
    <Pressable onPress={action} accessibilityRole="button" accessibilityLabel={libelle}
      style={{ minWidth: 34, height: 34, paddingHorizontal: 8, borderRadius: 17, backgroundColor: 'rgba(31,41,51,0.75)', alignItems: 'center', justifyContent: 'center' }}>
      <ThemedText type="smallBold" style={{ color: '#FFFFFF' }}>{texte}</ThemedText>
    </Pressable>
  );

  return (
    <View onLayout={(e: LayoutChangeEvent) => setLargeur(e.nativeEvent.layout.width)}
      style={{ width: '100%', aspectRatio: 210 / (297 * pages), backgroundColor: '#FFFFFF', borderRadius: 6, overflow: 'hidden' }}>
      {largeur > 0 && (
        <div ref={zone} style={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: zoomable ? 'pan-y' : 'auto' }}>
          <iframe title="Aperçu du document" srcDoc={html} tabIndex={-1}
            style={{
              width: LARGEUR_A4, height: HAUTEUR_A4 * pages, border: 0, transformOrigin: 'top left', pointerEvents: 'none',
              transform: `translate(${decalage.x}px, ${decalage.y}px) scale(${echelle * zoom})`,
            }} />
        </div>
      )}
      {zoomable && largeur > 0 && (
        <View style={{ position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 6 }}>
          {bouton('−', () => appliquer(etat.current.zoom / 1.5, etat.current.x, etat.current.y), 'Réduire l’aperçu')}
          {zoom > 1 && bouton('1:1', () => appliquer(1, 0, 0), 'Taille normale')}
          {bouton('+', () => appliquer(etat.current.zoom * 1.5, etat.current.x, etat.current.y), 'Agrandir l’aperçu')}
        </View>
      )}
    </View>
  );
}
