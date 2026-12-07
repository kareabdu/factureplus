import { ImageResponse } from "next/og";

// Image de partage (WhatsApp, Facebook, LinkedIn, Google) des pages du site
export const alt = "FacturePlus — factures, stock et caisse pour les commerçants";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function ImageDePartage() {
  return new ImageResponse(
    (
      <div style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center",
        padding: "72px 88px", background: "linear-gradient(135deg, #0b3d18 0%, #147A2E 60%, #1f9a40 100%)", color: "white",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 24, background: "white", color: "#147A2E", display: "flex",
            alignItems: "center", justifyContent: "center", fontSize: 64, fontWeight: 700 }}>F</div>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700 }}>Facture<span style={{ color: "#9BE37B" }}>Plus</span></div>
        </div>
        <div style={{ display: "flex", marginTop: 48, fontSize: 56, fontWeight: 700, lineHeight: 1.15, maxWidth: 1000 }}>
          Vos factures, votre stock et votre caisse, simplement.
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 32, opacity: 0.9 }}>
          Envoi par WhatsApp · Wave et Orange Money · FCFA · 7 jours gratuits
        </div>
      </div>
    ),
    size,
  );
}
