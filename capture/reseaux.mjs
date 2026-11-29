// Visuels de lancement pour les réseaux sociaux, à partir des captures de capture/input
// (mêmes téléphones, retouches et client fictif que les visuels App Store de generer.mjs) :
//   • carre      1080 × 1080  publication Facebook / Instagram / WhatsApp
//   • story      1080 × 1920  story Instagram / Facebook, statut WhatsApp, TikTok
//   • paysage    1200 × 630   lien partagé sur Facebook, LinkedIn, X
//   • carrousel  1080 × 1350  six visuels à publier ensemble sur Instagram / Facebook
// Rendu en double résolution par Chrome, puis réduit à la taille exacte. Usage : node capture/reseaux.mjs
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CLIENT_FICTIF, carteDocument, ici, notification, pastille, rendre, svg, telephone, travail } from "./generer.mjs";

const sortie = join(ici, "output", "reseaux");
const fichier = (...p) => pathToFileURL(join(ici, "..", ...p)).href;
const LOGO = fichier("apps", "web", "public", "logo.png");
const BADGE = fichier("apps", "web", "public", "badge-app-store.svg");
const SITE = "factureplus.kareapps.com";

const badge = (hauteur) => `<img src="${BADGE}" style="height:${hauteur}px;display:block">`;
const logo = (taille, style = "") => `<div style="position:absolute;display:flex;align-items:center;gap:${taille * 0.3}px;${style}">
  <img src="${LOGO}" style="width:${taille}px;height:${taille}px;border-radius:${taille * 0.24}px">
  <span style="font-size:${taille * 0.62}px;font-weight:700;letter-spacing:-.5px">Facture<span style="color:#9BE3AE">Plus</span></span></div>`;
const etiquette = (texte, style = "") => `<div style="position:absolute;display:inline-flex;align-items:center;gap:12px;padding:10px 22px;border-radius:999px;
  background:rgba(155,227,174,.14);border:2px solid rgba(155,227,174,.35);color:#cfe9d6;font-size:26px;font-weight:700;${style}">
  <span style="width:12px;height:12px;border-radius:50%;background:#3CCB6A"></span>${texte}</div>`;
/** Téléphone réduit : telephone() est dessiné pour une toile de 1284 px, on le met à l'échelle. */
const tel = (options, echelle, style) =>
  `<div style="position:absolute;transform-origin:0 0;transform:scale(${echelle});${style}">${telephone({ ...options, style: "position:relative" })}</div>`;
const groupe = (contenu, echelle, style) =>
  `<div style="position:absolute;transform-origin:0 0;transform:scale(${echelle});${style}">${contenu}</div>`;

/** Page de la toile l × h : même fond vert sombre et mêmes pointillés que les visuels App Store. */
function page(corps, l, h) {
  const points = Array.from({ length: Math.round((l * h) / 5200) }, (_, i) => {
    const x = (i * 97.3) % l, y = h * 0.5 + ((i * 53.7) % (h * 0.5));
    const p = Math.min(1, (y - h * 0.5) / (h * 0.5));
    const c = i % 11 === 0 ? "#9BE3AE" : i % 17 === 0 ? "#3CCB6A" : "#ffffff";
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 11 === 0 ? 3.5 : 2}" fill="${c}" opacity="${(0.05 + p * 0.2).toFixed(2)}"/>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=block" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0}
  html,body{width:${l}px;height:${h}px;overflow:hidden}
  body{font-family:Quicksand,sans-serif;color:#fff;position:relative;
    background:radial-gradient(120% 80% at 50% 0%,#1d3a26 0%,#11231a 45%,#0a150f 100%)}
  em{font-style:normal;color:#9BE3AE}
  .t{position:absolute;letter-spacing:-1px}
  .t b{display:block;font-weight:700;line-height:1.02}
  .t span{display:block;font-weight:600;line-height:1.15;color:#e6f3ea}
  .tel{position:absolute;background:#0d0d0f;border-radius:110px;padding:22px;
    box-shadow:0 0 0 4px #3a3d40,0 0 0 7px #17181a,0 60px 120px rgba(0,0,0,.55)}
  .ecran{position:relative;border-radius:90px;overflow:hidden;background:#F4F6F4}
  .ecran>img{display:block}
  .ilot{position:absolute;left:50%;transform:translateX(-50%);background:#000;border-radius:999px}
  .barre{height:150px;display:flex;align-items:center;justify-content:space-between;padding:22px 92px 0 140px;
    font-family:-apple-system,"SF Pro Text","Segoe UI",sans-serif}
  .barre .heure{font-size:52px;font-weight:600}
  .barre .droite{display:flex;gap:14px;align-items:center;transform:scale(1.25);transform-origin:right center}
  .pastille{position:absolute;width:210px;height:210px;border-radius:50%;background:linear-gradient(145deg,#2fb45a,#147A2E);
    display:grid;place-items:center;box-shadow:0 24px 60px rgba(0,0,0,.45),inset 0 2px 0 rgba(255,255,255,.25)}
  .carte{position:absolute;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 50px 110px rgba(0,0,0,.55)}
</style></head><body><svg style="position:absolute;inset:0" width="${l}" height="${h}">${points}</svg>${corps}</body></html>`;
}

const FACTURES = { image: "IMG_5995", largeur: 900 };
const WHATSAPP = { image: "IMG_5996", largeur: 900, sombre: true };
const TABLEAU = { image: "IMG_5990", largeur: 900 };
const ALERTES = { image: "IMG_5982", largeur: 900, masque: 165, retouche: CLIENT_FICTIF };

const visuels = [
  {
    nom: "lancement-carre", l: 1080, h: 1080,
    corps: `${logo(64, "left:64px;top:60px")}
      ${etiquette("Nouveau sur l'App Store", "left:64px;top:190px")}
      <div class="t" style="left:64px;top:262px;width:600px"><b style="font-size:84px">FacturePlus est <em>disponible</em></b>
        <span style="font-size:32px;margin-top:26px;width:500px">Factures, proformas et stock pour les commerçants, sur iPhone, iPad et ordinateur.</span></div>
      <div style="position:absolute;left:64px;top:770px">${badge(76)}</div>
      <div style="position:absolute;left:64px;top:880px;font-size:28px;font-weight:600;color:#cfe9d6">et sur ${SITE}</div>
      ${tel(FACTURES, 0.48, "left:680px;top:150px;transform:rotate(6deg) scale(.48)")}
      ${groupe(pastille("facture", ""), 0.55, "left:560px;top:640px")}`,
  },
  {
    nom: "lancement-story", l: 1080, h: 1920,
    corps: `${logo(80, "left:50%;top:120px;transform:translateX(-50%)")}
      ${etiquette("Nouveau sur l'App Store", "left:50%;top:270px;transform:translateX(-50%);white-space:nowrap")}
      <div class="t" style="left:60px;right:60px;top:350px;text-align:center"><b style="font-size:104px">FacturePlus<br>est <em>disponible</em></b>
        <span style="font-size:40px;margin-top:28px">Vos factures et votre stock,<br>simplement.</span></div>
      <div style="position:absolute;left:50%;top:790px;transform:translateX(-50%)">${badge(96)}</div>
      ${tel(FACTURES, 0.66, "left:243px;top:960px")}
      ${groupe(notification("width:1164px"), 0.7, "left:133px;top:1180px")}
      <div style="position:absolute;left:0;right:0;bottom:0;height:260px;background:linear-gradient(transparent,#0a150f 75%)"></div>
      <div style="position:absolute;left:0;right:0;bottom:90px;text-align:center;font-size:36px;font-weight:700;color:#cfe9d6">Aussi sur ${SITE}</div>`,
  },
  {
    nom: "lancement-paysage", l: 1200, h: 630,
    corps: `${logo(56, "left:60px;top:52px")}
      <div class="t" style="left:60px;top:160px;width:600px"><b style="font-size:72px">FacturePlus est <em>disponible</em></b>
        <span style="font-size:30px;margin-top:20px">Factures, proformas et stock pour les commerçants d'Afrique de l'Ouest.</span></div>
      <div style="position:absolute;left:60px;top:470px;display:flex;align-items:center;gap:26px">${badge(66)}
        <span style="font-size:26px;font-weight:600;color:#cfe9d6">et sur ${SITE}</span></div>
      ${tel(WHATSAPP, 0.4, "left:900px;top:70px;transform:rotate(7deg) scale(.4)")}
      ${tel(FACTURES, 0.42, "left:700px;top:120px;transform:rotate(-4deg) scale(.42)")}`,
  },
  // --- Carrousel ---
  {
    nom: "carrousel-1-lancement", l: 1080, h: 1350,
    corps: `${logo(72, "left:50%;top:90px;transform:translateX(-50%)")}
      ${etiquette("Nouveau sur l'App Store", "left:50%;top:220px;transform:translateX(-50%);white-space:nowrap")}
      <div class="t" style="left:60px;right:60px;top:300px;text-align:center"><b style="font-size:96px">FacturePlus<br>est <em>disponible</em></b>
        <span style="font-size:38px;margin-top:24px">L'appli de facturation et de stock<br>des commerçants</span></div>
      ${tel(TABLEAU, 0.6, "left:270px;top:760px")}
      ${groupe(pastille("eclair", ""), 0.7, "left:700px;top:720px")}
      <div style="position:absolute;right:56px;bottom:56px;font-size:30px;font-weight:700;color:#cfe9d6">Glissez →</div>`,
  },
  {
    nom: "carrousel-2-factures", l: 1080, h: 1350,
    corps: `<div class="t" style="left:70px;top:90px"><b style="font-size:104px">Créez</b>
        <span style="font-size:52px;margin-top:8px">vos factures en<br>quelques secondes</span></div>
      ${tel(FACTURES, 0.6, "left:470px;top:430px;transform:rotate(4deg) scale(.6)")}
      ${groupe(carteDocument("", 900), 0.56, "left:60px;top:560px;transform:rotate(-6deg) scale(.56)")}
      <div style="position:absolute;left:70px;top:350px;font-size:30px;font-weight:600;color:#9BE3AE">Factures, proformas, bons de livraison</div>`,
  },
  {
    nom: "carrousel-3-whatsapp", l: 1080, h: 1350,
    corps: `<div class="t" style="left:60px;right:60px;top:90px;text-align:center"><b style="font-size:104px">Envoyez-les</b>
        <span style="font-size:52px;margin-top:8px">à vos clients sur <em>WhatsApp</em></span></div>
      ${tel(WHATSAPP, 0.62, "left:261px;top:400px")}
      ${groupe(pastille("envoyer", ""), 0.7, "left:700px;top:350px")}`,
  },
  {
    nom: "carrousel-4-alertes", l: 1080, h: 1350,
    corps: `<div class="t" style="left:60px;right:60px;top:90px;text-align:center"><b style="font-size:104px">Soyez alerté</b>
        <span style="font-size:52px;margin-top:8px">avant la <em>rupture</em> de stock</span></div>
      ${tel(ALERTES, 0.62, "left:261px;top:440px")}
      ${groupe(notification("width:1164px"), 0.78, "left:86px;top:520px")}
      ${groupe(pastille("cloche", ""), 0.7, "left:90px;top:900px")}`,
  },
  {
    nom: "carrousel-5-tableau-de-bord", l: 1080, h: 1350,
    corps: `<div class="t" style="left:60px;right:60px;top:90px;text-align:center"><b style="font-size:104px">Pilotez</b>
        <span style="font-size:52px;margin-top:8px">votre boutique d'un coup d'œil</span></div>
      ${tel(TABLEAU, 0.62, "left:261px;top:400px")}
      ${groupe(pastille("graphique", ""), 0.7, "left:700px;top:350px")}`,
  },
  {
    nom: "carrousel-6-telecharger", l: 1080, h: 1350,
    corps: `${logo(96, "left:50%;top:200px;transform:translateX(-50%)")}
      <div class="t" style="left:60px;right:60px;top:400px;text-align:center"><b style="font-size:96px">Essayez-la<br><em>gratuitement</em></b>
        <span style="font-size:42px;margin-top:28px">7 jours d'essai, sans carte bancaire</span></div>
      <div style="position:absolute;left:50%;top:800px;transform:translateX(-50%)">${badge(110)}</div>
      <div style="position:absolute;left:0;right:0;top:960px;text-align:center;font-size:40px;font-weight:700">ou sur <em>${SITE}</em></div>
      <div style="position:absolute;left:0;right:0;top:1100px;display:flex;justify-content:center;gap:36px;font-size:28px;font-weight:600;color:#cfe9d6">
        ${["iPhone", "iPad", "Ordinateur"].map((t) => `<span style="display:flex;align-items:center;gap:10px">${svg("eclair", 28, "#9BE3AE", 2.4)}${t}</span>`).join("")}</div>`,
  },
];

if (existsSync(travail)) rmSync(travail, { recursive: true, force: true });
mkdirSync(join(travail, "brut"), { recursive: true });
mkdirSync(sortie, { recursive: true });
const pnpm = join(ici, "..", "node_modules", ".pnpm");
const sharp = createRequire(import.meta.url)(join(pnpm, readdirSync(pnpm).find((d) => d.startsWith("sharp@")), "node_modules", "sharp"));
for (const v of visuels) {
  rendre(v.nom, page(v.corps, v.l, v.h), join(travail, "brut"), v.l, v.h, 2);
  const cible = join(sortie, `${v.nom}.png`);
  await sharp(join(travail, "brut", `${v.nom}.png`)).resize(v.l, v.h).png().toFile(cible);
  console.log("✓", cible);
}
rmSync(travail, { recursive: true, force: true });
