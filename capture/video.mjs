// Vidéo de lancement en motion design (format vertical 1080 × 1920, 30 images/s, sans son) :
// stories, Reels, TikTok, statut WhatsApp. Les scènes reprennent les captures et retouches des visuels App Store.
// Rendu image par image dans Chrome sans interface (protocole DevTools), encodage H.264 dans Chrome (WebCodecs)
// et assemblage MP4 par mp4-muxer : aucun outil externe (pas de ffmpeg).
// Usage : node capture/video.mjs   →  capture/output/video/factureplus-lancement.mp4
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { CLIENT_FICTIF, carteDocument, ici, notification, pastille, svg, telephone, travail } from "./generer.mjs";

const L = 1080, H = 1920, IPS = 30;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sortie = join(ici, "output", "video");
const fichier = (...p) => pathToFileURL(join(ici, "..", ...p)).href;
const LOGO = fichier("apps", "web", "public", "logo.png");
const BADGE = fichier("apps", "web", "public", "badge-app-store.svg");

// --- Éléments ---
const tel = (id, options, echelle, gauche, haut) =>
  `<div id="${id}" class="a" style="left:${gauche}px;top:${haut}px"><div style="transform-origin:0 0;transform:scale(${echelle})">${telephone({ ...options, style: "position:relative" })}</div></div>`;
const bloc = (id, contenu, style) => `<div id="${id}" class="a" style="${style}">${contenu}</div>`;
const titre = (id, gras, suite, haut = 200) =>
  bloc(id, `<b>${gras}</b><span>${suite}</span>`, `left:60px;right:60px;top:${haut}px;text-align:center`);
const puce = (id, icone, texte, gauche, haut) => bloc(id, `<span class="ico">${svg(icone, 40, "#fff", 2)}</span>${texte}`,
  `left:${gauche}px;top:${haut}px;display:flex;align-items:center;gap:20px;padding:18px 34px 18px 18px;border-radius:999px;
   background:rgba(17,35,26,.9);border:2px solid rgba(155,227,174,.45);box-shadow:0 20px 50px rgba(0,0,0,.4);font-size:40px;font-weight:700;white-space:nowrap`);

const scenes = `
  <!-- 1. Ouverture -->
  ${bloc("s1-logo", `<img src="${LOGO}" style="width:240px;height:240px;border-radius:58px;box-shadow:0 30px 80px rgba(0,0,0,.5)">`, "left:420px;top:620px")}
  ${bloc("s1-nom", `Facture<em>Plus</em>`, "left:0;right:0;top:910px;text-align:center;font-size:120px;font-weight:700;letter-spacing:-2px")}
  ${bloc("s1-slogan", `Vos factures et votre stock,<br>simplement.`, "left:0;right:0;top:1080px;text-align:center;font-size:54px;font-weight:600;color:#cfe9d6;line-height:1.25")}

  <!-- 2. Factures -->
  ${titre("s2-titre", "Créez", "vos factures en<br>quelques secondes")}
  ${tel("s2-tel", { image: "IMG_5995", largeur: 900 }, 0.62, 400, 640)}
  ${bloc("s2-doc", carteDocument("position:relative", 900), "left:70px;top:820px;transform-origin:0 0")}

  <!-- 3. WhatsApp -->
  ${titre("s3-titre", "Envoyez-les", "à vos clients<br>sur <em>WhatsApp</em>")}
  ${tel("s3-tel", { image: "IMG_5996", largeur: 900, sombre: true }, 0.62, 261, 640)}
  ${bloc("s3-bulle", `<span style="font-size:44px;font-weight:700">Facture envoyée</span><span style="font-size:34px;opacity:.85;margin-left:14px">✓✓</span>`,
    "left:330px;top:1560px;padding:28px 40px;border-radius:40px 40px 8px 40px;background:#1f8f4e;box-shadow:0 30px 70px rgba(0,0,0,.45);white-space:nowrap")}
  ${bloc("s3-pastille", pastille("envoyer", "position:relative"), "left:760px;top:560px")}

  <!-- 4. Alertes de stock -->
  ${titre("s4-titre", "Soyez alerté", "avant la <em>rupture</em><br>de stock")}
  ${tel("s4-tel", { image: "IMG_5982", largeur: 900, masque: 165, retouche: CLIENT_FICTIF }, 0.62, 261, 640)}
  ${bloc("s4-notif", `<div style="transform-origin:0 0;transform:scale(.82)">${notification("position:relative;width:1164px")}</div>`, "left:63px;top:700px")}
  ${bloc("s4-pastille", pastille("cloche", "position:relative"), "left:80px;top:1250px")}

  <!-- 5. Tableau de bord et fonctions -->
  ${titre("s5-titre", "Pilotez", "votre boutique<br>d'un coup d'œil")}
  ${tel("s5-tel", { image: "IMG_5990", largeur: 900 }, 0.62, 261, 640)}
  ${puce("s5-p1", "facture", "Factures et proformas", 40, 900)}
  ${puce("s5-p2", "camion", "Bons de livraison", 520, 1060)}
  ${puce("s5-p3", "stock", "Stock et inventaires", 40, 1220)}
  ${puce("s5-p4", "achats", "Achats et dépenses", 480, 1380)}
  ${puce("s5-p5", "excel", "Import Excel", 120, 1540)}

  <!-- 6. Fin -->
  ${bloc("s6-logo", `<img src="${LOGO}" style="width:200px;height:200px;border-radius:48px;box-shadow:0 30px 80px rgba(0,0,0,.5)">`, "left:440px;top:330px")}
  ${bloc("s6-titre", `<b>Disponible</b><span><em>maintenant</em></span>`, "left:0;right:0;top:600px;text-align:center")}
  ${bloc("s6-badge", `<img src="${BADGE}" style="height:150px;display:block">`, "left:50%;top:960px;margin-left:-237px")}
  ${bloc("s6-site", `et sur <em>factureplus.kareapps.com</em>`, "left:0;right:0;top:1190px;text-align:center;font-size:48px;font-weight:700")}
  ${bloc("s6-essai", `<span style="display:inline-block;padding:20px 44px;border-radius:999px;background:#3CCB6A;color:#06140a;font-size:46px;font-weight:700">7 jours d'essai gratuit</span>`, "left:0;right:0;top:1340px;text-align:center")}
`;

// --- Minutage : clés [temps (s), {o: opacité, x, y: décalage px, s: échelle, r: rotation°}] ---
const E = { o: 0 }, V = { o: 1, x: 0, y: 0, s: 1, r: 0 };
const entreSort = (debut, fin, depuis, vers = depuis, duree = 0.6) =>
  [[debut, { ...V, ...depuis, o: 0 }], [debut + duree, V], [fin - 0.45, V], [fin, { ...V, ...vers, o: 0 }]];
const pistes = {
  "s1-logo": [[0.2, { ...E, s: 0.3, r: -20 }], [0.9, { ...V, s: 1.08 }], [1.15, V], [3.0, V], [3.5, { o: 0, s: 1.4 }]],
  "s1-nom": entreSort(0.8, 3.5, { y: 60 }, { y: -40 }),
  "s1-slogan": entreSort(1.3, 3.5, { y: 50 }, { y: -40 }),

  "s2-titre": entreSort(3.5, 7.5, { y: -60 }, { y: -60 }),
  "s2-tel": entreSort(3.7, 7.5, { y: 500 }, { x: 300 }, 0.8),
  "s2-doc": [[4.4, { ...E, x: -500, r: -20, s: 0.5 }], [5.2, { ...V, r: -6, s: 0.56 }], [7.05, { ...V, r: -6, s: 0.56 }], [7.5, { o: 0, x: -400, r: -12, s: 0.56 }]],

  "s3-titre": entreSort(7.5, 11.5, { y: -60 }, { y: -60 }),
  "s3-tel": entreSort(7.6, 11.5, { y: 500 }, { x: -300 }, 0.8),
  "s3-pastille": entreSort(8.4, 11.5, { s: 0.2, r: -90 }, { s: 0.2 }, 0.5),
  "s3-bulle": entreSort(9.2, 11.5, { y: 80, s: 0.6 }, { y: 40 }, 0.45),

  "s4-titre": entreSort(11.5, 15.5, { y: -60 }, { y: -60 }),
  "s4-tel": entreSort(11.6, 15.5, { y: 500 }, { y: 300 }, 0.8),
  "s4-notif": [[12.8, { ...E, y: -260, s: 0.9 }], [13.25, { ...V, y: 18 }], [13.45, V], [15.05, V], [15.5, { o: 0, y: -200 }]],
  "s4-pastille": entreSort(13.4, 15.5, { s: 0.2, r: 60 }, { s: 0.2 }, 0.5),

  "s5-titre": entreSort(15.5, 20, { y: -60 }, { y: -60 }),
  "s5-tel": [[15.6, { ...E, y: 500 }], [16.4, V], [17.0, V], [17.6, { o: 0.35, y: 0, s: 0.94 }], [19.55, { o: 0.35, s: 0.94 }], [20, { o: 0, s: 0.9 }]],
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`s5-p${n}`, entreSort(17.2 + n * 0.22, 20, { x: n % 2 ? -200 : 200, s: 0.7 }, { y: 30 }, 0.45)])),

  "s6-logo": [[20.1, { ...E, s: 0.3, r: 20 }], [20.8, { ...V, s: 1.08 }], [21.05, V], [25, V]],
  "s6-titre": [[20.5, { ...E, y: 60 }], [21.1, V], [25, V]],
  "s6-badge": [[21.2, { ...E, y: 60, s: 0.8 }], [21.8, V], [25, V]],
  "s6-site": [[21.6, { ...E, y: 40 }], [22.1, V], [25, V]],
  "s6-essai": [[22.0, { ...E, s: 0.5 }], [22.4, { ...V, s: 1.08 }], [22.6, V], [23.3, V], [23.55, { ...V, s: 1.06 }], [23.8, V], [25, V]],
};
const DUREE = 25;

const page = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&display=block" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0}
  html,body{width:${L}px;height:${H}px;overflow:hidden}
  body{font-family:Quicksand,sans-serif;color:#fff;position:relative;background:#0a150f}
  #fond{position:absolute;inset:-200px;background:radial-gradient(70% 45% at 50% 30%,#1f4029 0%,#11231a 50%,#0a150f 100%)}
  em{font-style:normal;color:#9BE3AE}
  .a{position:absolute;opacity:0;will-change:transform,opacity}
  .a>b{display:block;font-size:150px;font-weight:700;line-height:1.02;letter-spacing:-2px}
  .a>span{display:block;font-size:72px;font-weight:600;line-height:1.12;margin-top:10px;color:#e6f3ea}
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
<div id="fond"></div><svg id="points" style="position:absolute;inset:0" width="${L}" height="${H}"></svg>
${scenes}
<script>
  const PISTES = ${JSON.stringify(pistes)};
  const N = 160, points = document.getElementById("points");
  points.innerHTML = Array.from({ length: N }, (_, i) => '<circle r="' + (i % 9 === 0 ? 4 : 2.4) + '" fill="' + (i % 9 === 0 ? "#9BE3AE" : "#fff") + '"/>').join("");
  const cercles = [...points.children];
  const lisse = (u) => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  const val = (p, k, d) => (p[k] === undefined ? d : p[k]);
  const DEF = { o: 1, x: 0, y: 0, s: 1, r: 0 };
  window.dessiner = (t) => {
    // Fond : lueur qui dérive lentement, points qui montent
    document.getElementById("fond").style.transform = "translate(" + (Math.sin(t / 4) * 80) + "px," + (Math.cos(t / 5) * 60) + "px)";
    cercles.forEach((c, i) => {
      const x = (i * 97.3) % ${L}, v = 18 + (i % 7) * 6;
      const y = ${H} - ((i * 211.7 + t * v) % (${H} + 40));
      c.setAttribute("cx", (x + Math.sin(t / 2 + i) * 10).toFixed(1));
      c.setAttribute("cy", y.toFixed(1));
      c.setAttribute("opacity", (0.04 + (y / ${H}) * 0.2).toFixed(2));
    });
    for (const [id, cles] of Object.entries(PISTES)) {
      const el = document.getElementById(id);
      let a = cles[0], b = cles[0];
      if (t <= cles[0][0]) { a = b = cles[0]; }
      else if (t >= cles[cles.length - 1][0]) { a = b = cles[cles.length - 1]; }
      else for (let i = 0; i < cles.length - 1; i++) if (t >= cles[i][0] && t <= cles[i + 1][0]) { a = cles[i]; b = cles[i + 1]; break; }
      const u = a === b ? 0 : lisse((t - a[0]) / (b[0] - a[0]));
      const m = (k) => val(a[1], k, DEF[k]) + (val(b[1], k, DEF[k]) - val(a[1], k, DEF[k])) * u;
      el.style.opacity = Math.max(0, Math.min(1, m("o")));
      el.style.transform = "translate(" + m("x") + "px," + m("y") + "px) rotate(" + m("r") + "deg) scale(" + m("s") + ")";
    }
  };
  dessiner(0);
</script></body></html>`;

const encodeur = `<script src="mp4-muxer.js"></script><script>
  let muxer, enc, n = 0;
  window.demarrer = async (l, h, ips) => {
    muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: "avc", width: l, height: h, frameRate: ips }, fastStart: "in-memory" });
    enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { window.erreur = String(e); } });
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42002a"]) {
      const config = { codec, width: l, height: h, bitrate: 10_000_000, framerate: ips, avc: { format: "avc" } };
      if ((await VideoEncoder.isConfigSupported(config)).supported) { enc.configure(config); window.ips = ips; return codec; }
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
</script>`;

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
  const onglet = async (url, l, h) => {
    const { targetId } = await envoyer("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await envoyer("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => envoyer(m, p, sessionId);
    await s("Page.enable");
    if (l) await s("Emulation.setDeviceMetricsOverride", { width: l, height: h, deviceScaleFactor: 1, mobile: false });
    await s("Page.navigate", { url });
    const evaluer = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    for (let i = 0; i < 200 && (await evaluer("document.readyState")) !== "complete"; i++) await new Promise((r) => setTimeout(r, 50));
    return { s, evaluer };
  };
  return { onglet, fermer: () => { socket.close(); proc.kill(); } };
}

if (existsSync(travail)) rmSync(travail, { recursive: true, force: true });
mkdirSync(travail, { recursive: true });
mkdirSync(sortie, { recursive: true });
// Un seul onglet (animation et encodeur) : un onglet en arrière-plan serait ralenti par Chrome
writeFileSync(join(travail, "video.html"), page.replace("</body></html>", `${encodeur}</body></html>`));
copyFileSync(join(dirname(createRequire(import.meta.url).resolve("mp4-muxer")), "mp4-muxer.js"), join(travail, "mp4-muxer.js"));

const chrome = await ouvrirChrome();
try {
  const anim = await chrome.onglet(pathToFileURL(join(travail, "video.html")).href, L, H);
  await anim.evaluer("document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))).then(() => true)");
  const enc = anim;
  console.log("Codec :", await enc.evaluer(`demarrer(${L}, ${H}, ${IPS})`));
  const total = Math.round((Number(process.env.SECONDES) || DUREE) * IPS); // SECONDES=3 : essai rapide
  const debut = Date.now();
  for (let i = 0; i < total; i++) {
    await anim.evaluer(`dessiner(${i / IPS})`);
    const { data } = await anim.s("Page.captureScreenshot", { format: "jpeg", quality: 95 });
    await enc.evaluer(`ajouter(${JSON.stringify(data)})`);
    if (i % 30 === 0) console.log(`${i}/${total} images (${((Date.now() - debut) / 1000).toFixed(0)} s)`);
  }
  const taille = await enc.evaluer("terminer()");
  const morceaux = [];
  for (let d = 0; d < taille; d += 4 << 20) morceaux.push(Buffer.from(await enc.evaluer(`morceau(${d}, ${4 << 20})`), "base64"));
  const cible = join(sortie, "factureplus-lancement.mp4");
  writeFileSync(cible, Buffer.concat(morceaux));
  console.log(`\n✓ ${cible} (${(taille / 1e6).toFixed(1)} Mo, ${(total / IPS).toFixed(1)} s)`);
} finally {
  chrome.fermer();
  await new Promise((r) => setTimeout(r, 500));
  rmSync(travail, { recursive: true, force: true });
}
