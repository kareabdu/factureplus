// Compile l'application mobile (Expo) pour le navigateur dans apps/web/public/app :
// sur téléphone, le site sert cette version (même présentation que l'app), à l'adresse /app.
// Lancé avant « next build » (en local comme sur Vercel). Variables Supabase : celles de l'app mobile
// (apps/mobile/.env) ou, à défaut, celles du site (NEXT_PUBLIC_*), identiques.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const mobile = fileURLToPath(new URL("../apps/mobile", import.meta.url));
const sortie = fileURLToPath(new URL("../apps/web/public/app", import.meta.url));

const env = { ...process.env, EXPO_NO_TELEMETRY: "1", CI: process.env.CI ?? "1" };
env.EXPO_PUBLIC_SUPABASE_URL ??= process.env.NEXT_PUBLIC_SUPABASE_URL;
env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
for (const cle of ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) {
  if (!env[cle]) delete env[cle]; // laisse Expo lire apps/mobile/.env en local
}

if (existsSync(sortie)) rmSync(sortie, { recursive: true, force: true });
const r = spawnSync("pnpm", ["exec", "expo", "export", "--platform", "web", "--output-dir", sortie], {
  cwd: mobile, env, stdio: "inherit", shell: process.platform === "win32",
});
if (r.status !== 0) {
  console.error(`Export web de l'application mobile échoué (code ${r.status}).`);
  process.exit(r.status ?? 1);
}
// En-tête de la page : langue, bannière App Store (Safari iOS), manifeste d'installation (Android) et icône
// d'écran d'accueil, les mêmes que sur le site (apps/web/app/layout.tsx et manifest.ts)
const page = join(sortie, "index.html");
const html = readFileSync(page, "utf8");
const entete = [
  '<meta name="apple-itunes-app" content="app-id=6836078001" />',
  '<link rel="manifest" href="/manifest.webmanifest" />',
  '<link rel="apple-touch-icon" href="/apple-icon.png" />',
  '<meta name="apple-mobile-web-app-title" content="FacturePlus" />',
  '<meta name="theme-color" content="#f4f6f4" />',
].join("\n    ");
if (!html.includes("</title>")) throw new Error("index.html de /app sans <title> : en-tête non ajouté");
writeFileSync(page, html.replace('<html lang="en">', '<html lang="fr">').replace("</title>", `</title>\n    ${entete}`));
console.log(`Application mobile pour le navigateur : ${sortie.replace(racine, "")}`);
