// Vidéo de lancement en motion design, avec narration en français, en deux formats (30 images/s) :
//   • vertical  1080 × 1920  stories, Reels, TikTok, statut WhatsApp
//   • carre     1080 × 1080  publications Facebook / Instagram
// Les scènes reprennent les captures et retouches des visuels App Store (generer.mjs).
// Voix : enregistrements de capture/voix (1.mp3 … 6.mp3) s'il y en a, sinon synthèse vocale de Windows (Hortense, fr-FR) ;
// chaque scène dure le temps de sa phrase.
// Rendu image par image dans Chrome sans interface (protocole DevTools), encodage H.264 + AAC dans Chrome
// (WebCodecs) et assemblage MP4 par mp4-muxer : aucun outil externe (pas de ffmpeg).
// Usage : node capture/video.mjs  →  capture/output/video/factureplus-lancement-{vertical,carre}.mp4
//   FORMAT=carre (ou vertical) : un seul format ; SECONDES=3 : essai rapide sur le début ; EFFETS=non : sans effets sonores ; MUSIQUE=non : sans musique.
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { CLIENT_FICTIF, carteDocument, ici, notification, pastille, svg, telephone, travail } from "./generer.mjs";

const IPS = 30, FREQ = 48000;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const VOIX = "Microsoft Hortense Desktop";
const sortie = join(ici, "output", "video");
const fichier = (...p) => pathToFileURL(join(ici, "..", ...p)).href;
const LOGO = fichier("apps", "web", "public", "logo.png");
const BADGE = fichier("apps", "web", "public", "badge-app-store.svg");

// --- Narration : une phrase par scène (« Plusse » : prononciation de la marque par la synthèse vocale) ---
const SCENES = [
  { texte: "Facture Plusse est disponible !", min: 3.5, voix: 1.0 },
  { texte: "Créez vos factures et vos proformas en quelques secondes.", min: 4 },
  { texte: "Envoyez-les à vos clients sur WhatsApp.", min: 4 },
  { texte: "Soyez alerté avant la rupture de stock.", min: 4 },
  { texte: "Et pilotez toute votre boutique, d'un coup d'œil.", min: 4.5 },
  { texte: "Disponible sur l'App Store, et sur facture plusse point kareapps point com. Sept jours d'essai gratuit !", min: 5, fin: true },
];

/** Synthèse de chaque phrase en WAV (48 kHz, 16 bits, mono) par System.Speech ; renvoie les échantillons. */
function synthetiser() {
  const fichiers = SCENES.map((_, i) => join(travail, `voix-${i}.wav`));
  const ps = `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('${VOIX}')
$s.Rate = 0
$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${FREQ}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
${SCENES.map((s, i) => `$s.SetOutputToWaveFile('${fichiers[i]}', $f); $s.Speak('${s.texte.replace(/'/g, "''")}')`).join("\n")}
$s.Dispose()`;
  writeFileSync(join(travail, "voix.ps1"), "\ufeff" + ps);
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(travail, "voix.ps1")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Synthèse vocale : ${r.stderr}`);
  return fichiers.map((f) => {
    const b = readFileSync(f);
    let i = 12; // chunks RIFF : on cherche « data »
    while (b.toString("ascii", i, i + 4) !== "data") i += 8 + b.readUInt32LE(i + 4);
    const donnees = b.subarray(i + 8, i + 8 + b.readUInt32LE(i + 4));
    return new Int16Array(donnees.buffer.slice(donnees.byteOffset, donnees.byteOffset + donnees.length));
  });
}

/**
 * Voix enregistrées ou générées ailleurs (ElevenLabs…) : capture/voix/1.mp3 … 6.mp3 (ou .wav / .m4a), une par scène.
 * Décodées par Chrome en 48 kHz mono 16 bits ; sinon, synthèse vocale de Windows.
 */
const DOSSIER_VOIX = join(ici, "voix");
const enregistrements = () => {
  const f = SCENES.map((_, i) => ["mp3", "wav", "m4a"].map((x) => join(DOSSIER_VOIX, `${i + 1}.${x}`)).find(existsSync));
  return f.every(Boolean) ? f : null;
};
async function decoder(chrome, fichiers) {
  writeFileSync(join(travail, "decodeur.html"), `<!doctype html><script>
    window.decoder = async (url) => {
      const ctx = new OfflineAudioContext(1, 1, ${FREQ});
      const audio = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
      const n = audio.length, pcm = new Int16Array(n), canaux = [...Array(audio.numberOfChannels)].map((_, c) => audio.getChannelData(c));
      for (let i = 0; i < n; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(canaux.reduce((s, c) => s + c[i], 0) / canaux.length * 32767)));
      let s = ""; const b = new Uint8Array(pcm.buffer);
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return btoa(s);
    };</script>`);
  const o = await chrome.onglet(pathToFileURL(join(travail, "decodeur.html")).href, 100, 100);
  const voix = [];
  for (const f of fichiers) {
    const b = Buffer.from(await o.evaluer(`decoder(${JSON.stringify(pathToFileURL(f).href)})`), "base64");
    voix.push(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  await o.fermer();
  return voix;
}

// --- Effets sonores, synthétisés (aucun fichier ni service externe), calés sur les animations ---
const S = (d) => new Float32Array(Math.round(d * FREQ));
let graine = 1;
const bruit = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** Souffle (whoosh) : bruit filtré passe-bande dont la fréquence monte, enveloppe en cloche. */
function souffle(d = 0.55, f0 = 350, f1 = 2800) {
  const o = S(d); let b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < o.length; i++) {
    const u = i / o.length, f = f0 * Math.pow(f1 / f0, u), w = (2 * Math.PI * f) / FREQ, q = 1.4;
    const al = Math.sin(w) / (2 * q), c = Math.cos(w), n = bruit();
    const y = ((al) * n - al * b2 - (-2 * c) * a1 - (1 - al) * a2) / (1 + al);
    b2 = b1; b1 = n; a2 = a1; a1 = y;
    o[i] = y * Math.pow(Math.sin(Math.PI * u), 1.6) * 1.6;
  }
  return o;
}
/** « Pop » : sinus bref dont la hauteur chute. */
function pop(f = 900, d = 0.14) {
  const o = S(d); let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / FREQ; ph += (2 * Math.PI * f * (1 - 0.45 * (t / d))) / FREQ;
    o[i] = Math.sin(ph) * Math.exp(-t * 28) * Math.min(1, t * 2000);
  }
  return o;
}
/** Carillon : notes sinusoïdales (avec harmonique) qui s'éteignent. */
function carillon(notes, ecart = 0.11, d = 0.9) {
  const o = S(ecart * notes.length + d);
  notes.forEach((f, k) => {
    const i0 = Math.round(k * ecart * FREQ);
    for (let i = 0; i < d * FREQ && i0 + i < o.length; i++) {
      const t = i / FREQ, env = Math.exp(-t * 5) * Math.min(1, t * 800);
      o[i0 + i] += (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * env * 0.5;
    }
  });
  return o;
}
/** Envoi (message parti) : glissando montant bref. */
function envoi(d = 0.28) {
  const o = S(d); let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const u = i / o.length; ph += (2 * Math.PI * (500 + 1400 * u * u)) / FREQ;
    o[i] = Math.sin(ph) * Math.sin(Math.PI * u) * 0.8;
  }
  return o;
}
/** Impact grave (apparition du logo) : basse qui descend + attaque de bruit. */
function impact(d = 0.7) {
  const o = S(d); let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / FREQ; ph += (2 * Math.PI * (95 - 45 * (t / d))) / FREQ;
    o[i] = Math.sin(ph) * Math.exp(-t * 6) + bruit() * Math.exp(-t * 60) * 0.35;
  }
  return o;
}
/** Liste [début (s), son, gain] d'après le minutage des scènes (mêmes instants que les pistes d'animation). */
function effets(temps) {
  const [s1, s2, s3, s4, s5, s6] = temps.map(({ T, D }) => ({ T, F: T + D }));
  const DO = 523.25, MI = 659.25, SOL = 783.99;
  return [
    [0.25, impact(), 0.55], [0.75, carillon([SOL, DO * 2]), 0.22], [0.8, souffle(0.5), 0.18],
    [s2.T, souffle(), 0.22], [s2.T + 0.85, souffle(0.6, 250, 1800), 0.2], [s2.T + 1.65, pop(700), 0.25],
    [s3.T, souffle(), 0.22], [s3.T + 0.9, pop(950), 0.28], [s3.T + 1.65, envoi(), 0.22],
    [s4.T, souffle(), 0.22], [s4.T + 1.45, carillon([1318.5, 1760], 0.12, 0.7), 0.24], [s4.T + 1.9, pop(850), 0.25],
    [s5.T, souffle(), 0.22], ...[1, 2, 3, 4, 5].map((n) => [s5.T + 1.7 + n * 0.22, pop(600 + n * 90, 0.1), 0.2]),
    [s6.T + 0.1, impact(), 0.55], [s6.T + 0.6, souffle(0.5), 0.16], [s6.T + 1.25, pop(800), 0.25],
    [s6.T + 2.05, carillon([DO * 2, MI * 2, SOL * 2, DO * 4], 0.08, 1.2), 0.2],
  ];
}

// --- Musique instrumentale, composée et synthétisée ici (aucun fichier ni droit d'auteur) ---
// 108 BPM, do majeur, grille do – sol – la mineur – fa (une mesure chacun) : nappe, basse, marimba en arpèges,
// percussions légères (grosse caisse, claquements, charleston, shaker) à partir de la 2e scène.
const BPM = 108, TEMPS = 60 / BPM, MESURE = 4 * TEMPS;
const GRILLE = [
  { basse: 65.41, notes: [261.63, 329.63, 392.0] },  // do
  { basse: 49.0, notes: [196.0, 246.94, 293.66] },   // sol
  { basse: 55.0, notes: [220.0, 261.63, 329.63] },   // la mineur
  { basse: 43.65, notes: [174.61, 220.0, 261.63] },  // fa
];
/** Ajoute à `o` un son de durée d, à l'instant t, produit par gen(temps local) (en échantillons). */
function jouer(o, t, d, gen) {
  const i0 = Math.round(t * FREQ), n = Math.round(d * FREQ);
  for (let i = 0; i < n && i0 + i < o.length; i++) if (i0 + i >= 0) o[i0 + i] += gen(i / FREQ);
}
function musique(total, debutRythme) {
  const o = new Float32Array(Math.ceil(total * FREQ));
  const mesures = Math.ceil(total / MESURE);
  for (let m = 0; m < mesures; m++) {
    const t0 = m * MESURE, { basse, notes } = GRILLE[m % 4];
    // Nappe : accord tenu, quelques harmoniques douces, légère désaccordée, attaque et relâche lentes
    jouer(o, t0, MESURE + 0.4, (t) => {
      const env = Math.min(1, t / 0.35) * Math.min(1, Math.max(0, (MESURE + 0.4 - t) / 0.5));
      return notes.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 1.003 * 2 * t)
        + 0.12 * Math.sin(2 * Math.PI * f * 3 * t), 0) * env * 0.045;
    });
    // Marimba : arpège en croches, une octave au-dessus, temps forts plus appuyés
    [0, 1, 2, 1, 2, 1, 0, 2].forEach((k, c) => {
      const f = notes[k] * 2, v = c % 2 ? 0.55 : 0.85;
      jouer(o, t0 + c * TEMPS / 2, 0.5, (t) =>
        (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-t * 30)) * Math.exp(-t * 9) * Math.min(1, t * 900) * 0.11 * v);
    });
    if (t0 + 0.01 < debutRythme) continue;
    // Basse : temps 1, « et » de 2, temps 3 et « et » de 4 (rythme chaloupé)
    for (const [b, d] of [[0, 0.7], [1.5, 0.35], [2, 0.7], [3.5, 0.35]]) {
      jouer(o, t0 + b * TEMPS, d * TEMPS * 2, (t) =>
        (Math.sin(2 * Math.PI * basse * t) + 0.3 * Math.sin(4 * Math.PI * basse * t)) * Math.exp(-t * 2.5) * Math.min(1, t * 300) * 0.22);
    }
    for (let b = 0; b < 4; b++) {
      // Grosse caisse sur chaque temps, claquement sur 2 et 4
      jouer(o, t0 + b * TEMPS, 0.3, (t) => Math.sin(2 * Math.PI * (48 + 90 * Math.exp(-t * 40)) * t) * Math.exp(-t * 14) * 0.3);
      if (b % 2) { let p = 0; jouer(o, t0 + b * TEMPS, 0.18, (t) => { const n = bruit(), y = n - p; p = n; return y * Math.exp(-t * 28) * 0.07; }); }
      // Charleston sur les contretemps, shaker en doubles croches
      for (let q = 0; q < 4; q++) {
        let p = 0; const fort = q === 2;
        jouer(o, t0 + (b + q / 4) * TEMPS, 0.06, (t) => { const n = bruit(), y = n - p; p = n; return y * Math.exp(-t * (fort ? 55 : 90)) * (fort ? 0.05 : 0.022); });
      }
    }
  }
  // Fondu d'entrée bref, fondu de sortie sur les 2,5 dernières secondes
  for (let i = 0; i < o.length; i++) {
    const t = i / FREQ;
    o[i] *= Math.min(1, t / 0.4) * Math.min(1, Math.max(0, (total - t) / 2.5));
  }
  return o;
}

/** Début et durée de chaque scène d'après la longueur de sa phrase ; piste audio mixée (WAV mono). */
function minuter(voix) {
  let t = 0;
  const temps = SCENES.map((s, i) => {
    const decalage = s.voix ?? 0.45, duree = voix[i].length / FREQ;
    const D = Math.max(s.min, decalage + duree + (s.fin ? 1.5 : 0.55));
    const r = { T: t, D, voixA: t + decalage };
    t += D;
    return r;
  });
  const total = t;
  // Mixage en flottant : voix + effets sonores, puis limiteur doux (tanh) contre la saturation
  const mix = new Float32Array(Math.ceil(total * FREQ));
  const poser = (debut, son, gain = 1) => {
    const i0 = Math.round(debut * FREQ);
    for (let i = 0; i < son.length && i0 + i < mix.length; i++) if (i0 + i >= 0) mix[i0 + i] += son[i] * gain;
  };
  temps.forEach(({ voixA }, i) => poser(voixA, Float32Array.from(voix[i], (v) => v / 32768)));
  if (process.env.MUSIQUE !== "non") {
    // Musique baissée sous la voix (compression « sidechain » : suiveur d'enveloppe de la narration)
    const fond = musique(total, temps[1].T);
    let env = 0;
    const attaque = Math.exp(-1 / (0.01 * FREQ)), relache = Math.exp(-1 / (0.35 * FREQ));
    for (let i = 0; i < mix.length; i++) {
      const a = Math.abs(mix[i]);
      env = a > env ? attaque * env + (1 - attaque) * a : relache * env + (1 - relache) * a;
      mix[i] += fond[i] * (1 - 0.5 * Math.min(1, env * 8)) * 0.3;
    }
  }
  if (process.env.EFFETS !== "non") for (const [debut, son, gain] of effets(temps)) poser(debut, son, gain);
  const pcm = Int16Array.from(mix, (v) => Math.round(Math.tanh(v * 1.1) * 32000));
  const entete = Buffer.alloc(44);
  entete.write("RIFF", 0); entete.writeUInt32LE(36 + pcm.byteLength, 4); entete.write("WAVEfmt ", 8);
  entete.writeUInt32LE(16, 16); entete.writeUInt16LE(1, 20); entete.writeUInt16LE(1, 22); entete.writeUInt32LE(FREQ, 24);
  entete.writeUInt32LE(FREQ * 2, 28); entete.writeUInt16LE(2, 32); entete.writeUInt16LE(16, 34); entete.write("data", 36);
  entete.writeUInt32LE(pcm.byteLength, 40);
  writeFileSync(join(travail, "narration.wav"), Buffer.concat([entete, Buffer.from(pcm.buffer)]));
  // AUDIO=oui : copie de la bande-son mixée à côté des vidéos (écoute ou contrôle des niveaux)
  if (process.env.AUDIO === "oui") { mkdirSync(sortie, { recursive: true }); copyFileSync(join(travail, "narration.wav"), join(sortie, "bande-son.wav")); }
  return { temps, total };
}

// --- Mises en page ---
const FORMATS = {
  vertical: {
    l: 1080, h: 1920, b: 150, span: 72, titre: 200,
    tel: { e: 0.62, x: 261, y: 640, x2: 400 }, doc: { x: 70, y: 820, e: 0.56 },
    bulle: { x: 330, y: 1560 }, past3: [760, 560], notif: { x: 63, y: 700 }, past4: [80, 1250],
    puces: [[40, 900], [520, 1060], [40, 1220], [480, 1380], [120, 1540]],
    o: { logo: [420, 620, 240], nom: [910, 120], slogan: [1080, 54] },
    f: { logo: [440, 330, 200], titre: 600, badge: [960, 150], site: [1190, 48], essai: [1340, 46] },
  },
  carre: {
    l: 1080, h: 1080, b: 104, span: 50, titre: 50,
    tel: { e: 0.44, x: 342, y: 330, x2: 560 }, doc: { x: 50, y: 400, e: 0.42 },
    bulle: { x: 420, y: 880 }, past3: [700, 280], notif: { x: 63, y: 380 }, past4: [90, 720],
    puces: [[40, 380], [520, 500], [40, 620], [480, 740], [120, 860]],
    o: { logo: [450, 240, 180], nom: [470, 110], slogan: [620, 48] },
    f: { logo: [460, 80, 160], titre: 290, badge: [560, 120], site: [740, 42], essai: [850, 40] },
  },
};

const tel = (id, options, F, gauche = F.tel.x) =>
  `<div id="${id}" class="a" style="left:${gauche}px;top:${F.tel.y}px"><div style="transform-origin:0 0;transform:scale(${F.tel.e})">${telephone({ ...options, style: "position:relative" })}</div></div>`;
const bloc = (id, contenu, style) => `<div id="${id}" class="a" style="${style}">${contenu}</div>`;
const titre = (id, gras, suite, F) => bloc(id, `<b>${gras}</b><span>${suite}</span>`, `left:40px;right:40px;top:${F.titre}px;text-align:center`);
const puce = (id, icone, texte, [gauche, haut]) => bloc(id, `<span class="ico">${svg(icone, 40, "#fff", 2)}</span>${texte}`,
  `left:${gauche}px;top:${haut}px;display:flex;align-items:center;gap:20px;padding:18px 34px 18px 18px;border-radius:999px;
   background:rgba(17,35,26,.9);border:2px solid rgba(155,227,174,.45);box-shadow:0 20px 50px rgba(0,0,0,.4);font-size:40px;font-weight:700;white-space:nowrap`);
const echelle = (id, contenu, e, gauche, haut) =>
  bloc(id, `<div style="transform-origin:0 0;transform:scale(${e})">${contenu}</div>`, `left:${gauche}px;top:${haut}px`);

function scenes(F) {
  const { o, f } = F;
  const sauf2 = F.h > F.l ? "<br>" : " ";
  return `
  ${bloc("s1-logo", `<img src="${LOGO}" style="width:${o.logo[2]}px;height:${o.logo[2]}px;border-radius:${o.logo[2] * 0.24}px;box-shadow:0 30px 80px rgba(0,0,0,.5)">`, `left:${o.logo[0]}px;top:${o.logo[1]}px`)}
  ${bloc("s1-nom", `Facture<em>Plus</em>`, `left:0;right:0;top:${o.nom[0]}px;text-align:center;font-size:${o.nom[1]}px;font-weight:700;letter-spacing:-2px`)}
  ${bloc("s1-slogan", `Vos factures et votre stock,<br>simplement.`, `left:0;right:0;top:${o.slogan[0]}px;text-align:center;font-size:${o.slogan[1]}px;font-weight:600;color:#cfe9d6;line-height:1.25`)}

  ${titre("s2-titre", "Créez", `vos factures en${sauf2}quelques secondes`, F)}
  ${tel("s2-tel", { image: "IMG_5995", largeur: 900 }, F, F.tel.x2)}
  ${echelle("s2-doc", carteDocument("position:relative", 900), F.doc.e, F.doc.x, F.doc.y)}

  ${titre("s3-titre", "Envoyez-les", `à vos clients${sauf2}sur <em>WhatsApp</em>`, F)}
  ${tel("s3-tel", { image: "IMG_5996", largeur: 900, sombre: true }, F)}
  ${bloc("s3-bulle", `<span style="font-size:44px;font-weight:700">Facture envoyée</span><span style="font-size:34px;opacity:.85;margin-left:14px">✓✓</span>`,
    `left:${F.bulle.x}px;top:${F.bulle.y}px;padding:28px 40px;border-radius:40px 40px 8px 40px;background:#1f8f4e;box-shadow:0 30px 70px rgba(0,0,0,.45);white-space:nowrap`)}
  ${bloc("s3-pastille", pastille("envoyer", "position:relative"), `left:${F.past3[0]}px;top:${F.past3[1]}px`)}

  ${titre("s4-titre", "Soyez alerté", `avant la <em>rupture</em>${sauf2}de stock`, F)}
  ${tel("s4-tel", { image: "IMG_5982", largeur: 900, masque: 165, retouche: CLIENT_FICTIF }, F)}
  ${echelle("s4-notif", notification("position:relative;width:1164px"), 0.82, F.notif.x, F.notif.y)}
  ${bloc("s4-pastille", pastille("cloche", "position:relative"), `left:${F.past4[0]}px;top:${F.past4[1]}px`)}

  ${titre("s5-titre", "Pilotez", `votre boutique${sauf2}d'un coup d'œil`, F)}
  ${tel("s5-tel", { image: "IMG_5990", largeur: 900 }, F)}
  ${puce("s5-p1", "facture", "Factures et proformas", F.puces[0])}
  ${puce("s5-p2", "camion", "Bons de livraison", F.puces[1])}
  ${puce("s5-p3", "stock", "Stock et inventaires", F.puces[2])}
  ${puce("s5-p4", "achats", "Achats et dépenses", F.puces[3])}
  ${puce("s5-p5", "excel", "Import Excel", F.puces[4])}

  ${bloc("s6-logo", `<img src="${LOGO}" style="width:${f.logo[2]}px;height:${f.logo[2]}px;border-radius:${f.logo[2] * 0.24}px;box-shadow:0 30px 80px rgba(0,0,0,.5)">`, `left:${f.logo[0]}px;top:${f.logo[1]}px`)}
  ${bloc("s6-titre", `<b>Disponible</b><span><em>maintenant</em></span>`, `left:0;right:0;top:${f.titre}px;text-align:center`)}
  ${bloc("s6-badge", `<img src="${BADGE}" style="height:${f.badge[1]}px;display:block">`, `left:50%;top:${f.badge[0]}px;margin-left:-${Math.round((f.badge[1] * 126.5) / 80)}px`)}
  ${bloc("s6-site", `et sur <em>factureplus.kareapps.com</em>`, `left:0;right:0;top:${f.site[0]}px;text-align:center;font-size:${f.site[1]}px;font-weight:700`)}
  ${bloc("s6-essai", `<span style="display:inline-block;padding:20px 44px;border-radius:999px;background:#3CCB6A;color:#06140a;font-size:${f.essai[1]}px;font-weight:700">7 jours d'essai gratuit</span>`, `left:0;right:0;top:${f.essai[0]}px;text-align:center`)}`;
}

// --- Minutage : clés [temps (s), {o: opacité, x, y: décalage px, s: échelle, r: rotation°}], relatives à chaque scène ---
const E = { o: 0 }, V = { o: 1, x: 0, y: 0, s: 1, r: 0 };
const entreSort = (debut, fin, depuis, vers = depuis, duree = 0.6) =>
  [[debut, { ...V, ...depuis, o: 0 }], [debut + duree, V], [fin - 0.45, V], [fin, { ...V, ...vers, o: 0 }]];
function pistes(temps) {
  const [s1, s2, s3, s4, s5, s6] = temps.map(({ T, D }) => ({ T, F: T + D }));
  return {
    "s1-logo": [[0.2, { ...E, s: 0.3, r: -20 }], [0.9, { ...V, s: 1.08 }], [1.15, V], [s1.F - 0.5, V], [s1.F, { o: 0, s: 1.4 }]],
    "s1-nom": entreSort(0.8, s1.F, { y: 60 }, { y: -40 }),
    "s1-slogan": entreSort(1.3, s1.F, { y: 50 }, { y: -40 }),

    "s2-titre": entreSort(s2.T, s2.F, { y: -60 }),
    "s2-tel": entreSort(s2.T + 0.2, s2.F, { y: 500 }, { x: 300 }, 0.8),
    "s2-doc": [[s2.T + 0.9, { ...E, x: -500, r: -20, s: 0.9 }], [s2.T + 1.7, { ...V, r: -6 }], [s2.F - 0.45, { ...V, r: -6 }], [s2.F, { o: 0, x: -400, r: -12 }]],

    "s3-titre": entreSort(s3.T, s3.F, { y: -60 }),
    "s3-tel": entreSort(s3.T + 0.1, s3.F, { y: 500 }, { x: -300 }, 0.8),
    "s3-pastille": entreSort(s3.T + 0.9, s3.F, { s: 0.2, r: -90 }, { s: 0.2 }, 0.5),
    "s3-bulle": entreSort(s3.T + 1.7, s3.F, { y: 80, s: 0.6 }, { y: 40 }, 0.45),

    "s4-titre": entreSort(s4.T, s4.F, { y: -60 }),
    "s4-tel": entreSort(s4.T + 0.1, s4.F, { y: 500 }, { y: 300 }, 0.8),
    "s4-notif": [[s4.T + 1.3, { ...E, y: -260, s: 0.9 }], [s4.T + 1.75, { ...V, y: 18 }], [s4.T + 1.95, V], [s4.F - 0.45, V], [s4.F, { o: 0, y: -200 }]],
    "s4-pastille": entreSort(s4.T + 1.9, s4.F, { s: 0.2, r: 60 }, { s: 0.2 }, 0.5),

    "s5-titre": entreSort(s5.T, s5.F, { y: -60 }),
    "s5-tel": [[s5.T + 0.1, { ...E, y: 500 }], [s5.T + 0.9, V], [s5.T + 1.5, V], [s5.T + 2.1, { o: 0.35, s: 0.94 }], [s5.F - 0.45, { o: 0.35, s: 0.94 }], [s5.F, { o: 0, s: 0.9 }]],
    ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`s5-p${n}`, entreSort(s5.T + 1.7 + n * 0.22, s5.F, { x: n % 2 ? -200 : 200, s: 0.7 }, { y: 30 }, 0.45)])),

    "s6-logo": [[s6.T + 0.1, { ...E, s: 0.3, r: 20 }], [s6.T + 0.8, { ...V, s: 1.08 }], [s6.T + 1.05, V], [s6.F, V]],
    "s6-titre": [[s6.T + 0.5, { ...E, y: 60 }], [s6.T + 1.1, V], [s6.F, V]],
    "s6-badge": [[s6.T + 1.2, { ...E, y: 60, s: 0.8 }], [s6.T + 1.8, V], [s6.F, V]],
    "s6-site": [[s6.T + 1.6, { ...E, y: 40 }], [s6.T + 2.1, V], [s6.F, V]],
    "s6-essai": [[s6.T + 2.0, { ...E, s: 0.5 }], [s6.T + 2.4, { ...V, s: 1.08 }], [s6.T + 2.6, V], [s6.F - 1.6, V], [s6.F - 1.35, { ...V, s: 1.06 }], [s6.F - 1.1, V], [s6.F, V]],
  };
}

const page = (F, temps) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=block" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0}
  html,body{width:${F.l}px;height:${F.h}px;overflow:hidden}
  body{font-family:Quicksand,sans-serif;color:#fff;position:relative;background:#0a150f}
  #fond{position:absolute;inset:-200px;background:radial-gradient(70% 45% at 50% 30%,#1f4029 0%,#11231a 50%,#0a150f 100%)}
  em{font-style:normal;color:#9BE3AE}
  .a{position:absolute;opacity:0;will-change:transform,opacity}
  .a>b{display:block;font-size:${F.b}px;font-weight:700;line-height:1.02;letter-spacing:-2px}
  .a>span{display:block;font-size:${F.span}px;font-weight:600;line-height:1.12;margin-top:10px;color:#e6f3ea}
  .ico{width:72px;height:72px;border-radius:50%;background:linear-gradient(145deg,#2fb45a,#147A2E);display:grid;place-items:center}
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
</style></head><body>
<div id="fond"></div><svg id="points" style="position:absolute;inset:0" width="${F.l}" height="${F.h}"></svg>
${scenes(F)}
<script>
  const PISTES = ${JSON.stringify(pistes(temps))};
  const N = Math.round(${F.l * F.h} / 13000), points = document.getElementById("points");
  points.innerHTML = Array.from({ length: N }, (_, i) => '<circle r="' + (i % 9 === 0 ? 4 : 2.4) + '" fill="' + (i % 9 === 0 ? "#9BE3AE" : "#fff") + '"/>').join("");
  const cercles = [...points.children];
  const lisse = (u) => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  const val = (p, k, d) => (p[k] === undefined ? d : p[k]);
  const DEF = { o: 1, x: 0, y: 0, s: 1, r: 0 };
  window.dessiner = (t) => {
    // Fond : lueur qui dérive lentement, points qui montent
    document.getElementById("fond").style.transform = "translate(" + (Math.sin(t / 4) * 80) + "px," + (Math.cos(t / 5) * 60) + "px)";
    cercles.forEach((c, i) => {
      const x = (i * 97.3) % ${F.l}, v = 18 + (i % 7) * 6;
      const y = ${F.h} - ((i * 211.7 + t * v) % (${F.h} + 40));
      c.setAttribute("cx", (x + Math.sin(t / 2 + i) * 10).toFixed(1));
      c.setAttribute("cy", y.toFixed(1));
      c.setAttribute("opacity", (0.04 + (y / ${F.h}) * 0.2).toFixed(2));
    });
    for (const [id, cles] of Object.entries(PISTES)) {
      const el = document.getElementById(id);
      let a = cles[0], b = cles[0];
      if (t >= cles[cles.length - 1][0]) a = b = cles[cles.length - 1];
      else if (t > cles[0][0]) for (let i = 0; i < cles.length - 1; i++) if (t >= cles[i][0] && t <= cles[i + 1][0]) { a = cles[i]; b = cles[i + 1]; break; }
      const u = a === b ? 0 : lisse((t - a[0]) / (b[0] - a[0]));
      const m = (k) => val(a[1], k, DEF[k]) + (val(b[1], k, DEF[k]) - val(a[1], k, DEF[k])) * u;
      el.style.opacity = Math.max(0, Math.min(1, m("o")));
      el.style.transform = "translate(" + m("x") + "px," + m("y") + "px) rotate(" + m("r") + "deg) scale(" + m("s") + ")";
    }
  };
  dessiner(0);
</script>
<script src="mp4-muxer.js"></script><script>
  let muxer, enc, n = 0;
  window.demarrer = async (l, h, ips, freq) => {
    let audio = { codec: "mp4a.40.2", sampleRate: freq, numberOfChannels: 1, bitrate: 128000 }, codecAudio = "aac";
    if (!(await AudioEncoder.isConfigSupported(audio)).supported) { audio = { ...audio, codec: "opus" }; codecAudio = "opus"; }
    window.configAudio = audio;
    muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), fastStart: "in-memory",
      video: { codec: "avc", width: l, height: h, frameRate: ips }, audio: { codec: codecAudio, numberOfChannels: 1, sampleRate: freq } });
    enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { window.erreur = String(e); } });
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42002a"]) {
      const config = { codec, width: l, height: h, bitrate: 10_000_000, framerate: ips, avc: { format: "avc" } };
      if ((await VideoEncoder.isConfigSupported(config)).supported) { enc.configure(config); window.ips = ips; return codec + " + " + audio.codec; }
    }
    throw new Error("Encodage H.264 indisponible");
  };
  window.ajouter = async (b64) => {
    const img = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + b64)).blob());
    const f = new VideoFrame(img, { timestamp: Math.round(n * 1e6 / ips), duration: Math.round(1e6 / ips) });
    enc.encode(f, { keyFrame: n % 60 === 0 });
    f.close(); img.close(); n++;
    while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    if (window.erreur) throw new Error(window.erreur);
  };
  // Narration : WAV 16 bits mono (en-tête de 44 octets) encodé par blocs de 1024 échantillons
  window.sonoriser = async (url, duree) => {
    const pcm = new Int16Array(await (await fetch(url)).arrayBuffer(), 44);
    const freq = window.configAudio.sampleRate, fin = Math.min(pcm.length, Math.round(duree * freq));
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { window.erreur = String(e); } });
    aenc.configure(window.configAudio);
    for (let i = 0; i < fin; i += 1024) {
      const k = Math.min(1024, fin - i), f = new Float32Array(k);
      for (let j = 0; j < k; j++) f[j] = pcm[i + j] / 32768;
      const d = new AudioData({ format: "f32-planar", sampleRate: freq, numberOfFrames: k, numberOfChannels: 1, timestamp: Math.round(i * 1e6 / freq), data: f });
      aenc.encode(d); d.close();
    }
    await aenc.flush();
    if (window.erreur) throw new Error(window.erreur);
  };
  window.terminer = async () => {
    await enc.flush(); muxer.finalize();
    window.sortie = new Uint8Array(muxer.target.buffer);
    return window.sortie.length;
  };
  window.morceau = (debut, taille) => {
    let s = ""; const b = window.sortie.subarray(debut, debut + taille);
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  };
</script></body></html>`;

// --- Pilotage de Chrome par le protocole DevTools ---
async function ouvrirChrome() {
  const profil = join(travail, "profil");
  const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profil}`, "--allow-file-access-from-files",
    "--hide-scrollbars", "--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const ws = await new Promise((ok, ko) => {
    let tampon = "";
    proc.stderr.on("data", (d) => { tampon += d; const m = tampon.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]); });
    proc.on("exit", () => ko(new Error("Chrome s'est arrêté")));
  });
  const socket = new WebSocket(ws);
  await new Promise((ok) => socket.addEventListener("open", ok, { once: true }));
  let id = 0; const attente = new Map();
  socket.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && attente.has(m.id)) { const { ok, ko } = attente.get(m.id); attente.delete(m.id); m.error ? ko(new Error(m.error.message)) : ok(m.result); }
  });
  const envoyer = (method, params = {}, sessionId) => new Promise((ok, ko) => {
    const n = ++id; attente.set(n, { ok, ko }); socket.send(JSON.stringify({ id: n, method, params, sessionId }));
  });
  // Un seul onglet à la fois (animation et encodeur dans la même page) : un onglet en arrière-plan serait ralenti
  const onglet = async (url, l, h) => {
    const { targetId } = await envoyer("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await envoyer("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => envoyer(m, p, sessionId);
    await s("Page.enable");
    await s("Emulation.setDeviceMetricsOverride", { width: l, height: h, deviceScaleFactor: 1, mobile: false });
    await s("Page.navigate", { url });
    const evaluer = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    for (let i = 0; i < 200 && (await evaluer("document.readyState")) !== "complete"; i++) await new Promise((r) => setTimeout(r, 50));
    return { s, evaluer, fermer: () => envoyer("Target.closeTarget", { targetId }) };
  };
  return { onglet, fermer: () => { socket.close(); proc.kill(); } };
}

if (existsSync(travail)) rmSync(travail, { recursive: true, force: true });
mkdirSync(travail, { recursive: true });
mkdirSync(sortie, { recursive: true });
copyFileSync(join(dirname(createRequire(import.meta.url).resolve("mp4-muxer")), "mp4-muxer.js"), join(travail, "mp4-muxer.js"));

const formats = process.env.FORMAT ? [process.env.FORMAT] : Object.keys(FORMATS);
const chrome = await ouvrirChrome();
try {
  const fichiersVoix = enregistrements();
  console.log("Voix :", fichiersVoix ? "enregistrements de capture/voix" : VOIX);
  const { temps, total: DUREE } = minuter(fichiersVoix ? await decoder(chrome, fichiersVoix) : synthetiser());
  console.log("Scènes :", temps.map(({ T, D }) => `${T.toFixed(1)} s (+${D.toFixed(1)})`).join(", "), `→ ${DUREE.toFixed(1)} s`);
  for (const nom of formats) {
    const F = FORMATS[nom];
    writeFileSync(join(travail, `${nom}.html`), page(F, temps));
    const o = await chrome.onglet(pathToFileURL(join(travail, `${nom}.html`)).href, F.l, F.h);
    await o.evaluer("document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))).then(() => true)");
    console.log(`${nom} : ${await o.evaluer(`demarrer(${F.l}, ${F.h}, ${IPS}, ${FREQ})`)}`);
    const images = Math.round((Number(process.env.SECONDES) || DUREE) * IPS);
    const debut = Date.now();
    for (let i = 0; i < images; i++) {
      await o.evaluer(`dessiner(${i / IPS})`);
      const { data } = await o.s("Page.captureScreenshot", { format: "jpeg", quality: 95 });
      await o.evaluer(`ajouter(${JSON.stringify(data)})`);
      if (i % 150 === 0) console.log(`  ${i}/${images} images (${((Date.now() - debut) / 1000).toFixed(0)} s)`);
    }
    await o.evaluer(`sonoriser("narration.wav", ${images / IPS})`);
    const taille = await o.evaluer("terminer()");
    const morceaux = [];
    for (let d = 0; d < taille; d += 4 << 20) morceaux.push(Buffer.from(await o.evaluer(`morceau(${d}, ${4 << 20})`), "base64"));
    const cible = join(sortie, `factureplus-lancement-${nom}.mp4`);
    writeFileSync(cible, Buffer.concat(morceaux));
    console.log(`✓ ${cible} (${(taille / 1e6).toFixed(1)} Mo, ${(images / IPS).toFixed(1)} s)`);
    await o.fermer();
  }
} finally {
  chrome.fermer();
  await new Promise((r) => setTimeout(r, 500));
  rmSync(travail, { recursive: true, force: true });
}
