// Rattrapage des produits créés dans l'ancienne application (base44) depuis l'import, pour les seules entreprises
// abonnées : celles dont un utilisateur a au moins un paiement « paid » dans SubscriptionPayment_export.csv.
//
// Entrée : un dossier contenant Product_export.csv, SubscriptionPayment_export.csv et, si présent, Category_export.csv.
//   node scripts/import-base44-produits.mjs <dossier>
// Sortie dans <dossier> : produits-traitement.sql (bloc SQL, remplacer __DONNEES__ par le contenu d'un lot JSON,
// apostrophes doublées) et produits-NN.json (lots de 250 produits). À exécuter sur la base, sans clé de service.
//
// - Entreprise : team_id du paiement, sinon user_id, sinon e-mail de l'utilisateur, retrouvé dans
//   exports/base44/import-etat.json ; un utilisateur payant sans entreprise importée est signalé (avec son e-mail)
//   et ses produits ignorés : s'il a un compte FacturePlus, l'ajouter à import-etat.json (equipe_id, email, le).
// - Produit retenu s'il a été créé après l'import de son entreprise ; côté base, ignoré s'il existe déjà
//   (même date de création, ou même nom : recréé à la main dans FacturePlus).
// - Référence ou code-barres déjà pris dans l'entreprise : laissé vide.
// - Catégorie (si Category_export.csv est fourni) : retrouvée par son nom dans l'entreprise, créée si besoin.
// - Quantité : entrée de stock « Stock initial (ancienne application) » par prive.mouvementer.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [dossier] = process.argv.slice(2);
if (!dossier) throw new Error("Usage : node scripts/import-base44-produits.mjs <dossier>");

function lireCsv(chemin) {
  const texte = readFileSync(chemin, "utf8").replace(/^\uFEFF/, "");
  const lignes = [];
  let ligne = [], champ = "", guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      if (ligne.length > 1 || ligne[0] !== "") lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  const [entete, ...reste] = lignes;
  return reste.map((l) => Object.fromEntries(entete.map((k, i) => [k, l[i] ?? ""])));
}

// Mêmes règles de nettoyage que scripts/import-base44.mjs
const texte = (v, max) => {
  const s = String(v ?? "").replace(/[‪‬]/g, "").trim().replace(/^'+(?=\s*[+=\-@0-9])/, "").trim();
  return s ? s.slice(0, max) : null;
};
const nombre = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const entier = (v) => Math.max(0, Math.round(nombre(v)));
const QUANTITE_MAX = 1e9;
const horodatage = (v) => new Date(v.endsWith("Z") || /[+-]\d\d:\d\d$/.test(v) ? v : `${v}Z`).toISOString();

const produits = lireCsv(join(dossier, "Product_export.csv"));
const paiements = lireCsv(join(dossier, "SubscriptionPayment_export.csv"));
const fichierCategories = join(dossier, "Category_export.csv");
const categories = new Map((existsSync(fichierCategories) ? lireCsv(fichierCategories) : []).map((c) => [c.id, texte(c.name, 100)]));
const etat = JSON.parse(readFileSync(new URL("../exports/base44/import-etat.json", import.meta.url), "utf8")).faites;

// Entreprise abonnée : clé import-etat retrouvée par team_id, user_id ou e-mail d'un paiement « paid »
const parEmail = new Map(Object.entries(etat).map(([cle, e]) => [e.email.toLowerCase(), cle]));
const versCle = new Map(), sansEntreprise = new Map();
for (const p of paiements.filter((x) => x.status === "paid")) {
  const cle = [p.team_id, p.user_id].find((id) => id && etat[id]) ?? parEmail.get(p.user_email.toLowerCase());
  if (cle) for (const id of [cle, p.team_id, p.user_id]) { if (id) versCle.set(id, cle); }
  else sansEntreprise.set(p.user_email.toLowerCase(), p.team_id || p.user_id);
}
const lots = [], parEntreprise = new Map();
for (const p of produits) {
  const team = p.team_id || p.created_by_id;
  const cle = versCle.get(team) ?? versCle.get(p.created_by_id);
  if (!cle || p.is_sample === "true") continue;
  const e = etat[cle];
  if (new Date(horodatage(p.created_date)) <= new Date(e.le)) continue;
  const nom = texte(p.name, 200);
  if (!nom) continue;
  const quantite = nombre(p.quantity) >= QUANTITE_MAX ? 0 : Math.max(0, Math.round(nombre(p.quantity) * 1000) / 1000);
  const seuil = nombre(p.reorder_level) >= QUANTITE_MAX ? 0 : Math.max(0, nombre(p.reorder_level));
  // [équipe, nom, référence, code-barres, description, unité, prix vente, prix achat, seuil, quantité, image, création, catégorie]
  lots.push([e.equipe_id, nom, texte(p.sku, 60), texte(p.barcode, 64), texte(p.description, 2000), texte(p.unit, 20) ?? "Pcs",
    entier(p.unit_price), entier(p.cost_price), seuil, quantite, texte(p.image_url, 2000), horodatage(p.created_date), categories.get(p.category_id) ?? null]);
  parEntreprise.set(e.email, (parEntreprise.get(e.email) ?? 0) + 1);
}

const traitement = `-- Rattrapage des produits base44 (les données du lot sont insérées dans le jsonb ci-dessous)
do $$
declare
  p jsonb; v_id uuid; v_ref text; v_code text; v_cat uuid;
  v_ajoutes int := 0; v_existants int := 0; v_stock int := 0;
begin
  for p in select * from jsonb_array_elements('__DONNEES__'::jsonb) loop
    -- Déjà présent : même date de création (importé) ou même nom (recréé dans FacturePlus)
    if exists (select 1 from public.produits where equipe_id = (p->>0)::uuid
               and (created_at = (p->>11)::timestamptz or lower(trim(nom)) = lower(trim(p->>1)))) then
      v_existants := v_existants + 1; continue;
    end if;
    v_ref := p->>2; v_code := p->>3;
    if v_ref is not null and exists (select 1 from public.produits where equipe_id = (p->>0)::uuid and lower(reference) = lower(v_ref)) then v_ref := null; end if;
    if v_code is not null and exists (select 1 from public.produits where equipe_id = (p->>0)::uuid and code_barres = v_code) then v_code := null; end if;
    -- Catégorie : même nom dans l'entreprise, sinon créée
    v_cat := null;
    if p->>12 is not null then
      select id into v_cat from public.categories where equipe_id = (p->>0)::uuid and lower(trim(nom)) = lower(trim(p->>12)) limit 1;
      if v_cat is null then
        insert into public.categories (equipe_id, nom) values ((p->>0)::uuid, trim(p->>12)) returning id into v_cat;
      end if;
    end if;
    insert into public.produits (equipe_id, nom, reference, code_barres, description, unite, prix_vente, prix_achat,
      seuil_alerte, image_url, created_at, categorie_id)
    values ((p->>0)::uuid, p->>1, v_ref, v_code, p->>4, p->>5, (p->>6)::bigint, (p->>7)::bigint, (p->>8)::numeric,
      p->>10, (p->>11)::timestamptz, v_cat)
    returning id into v_id;
    v_ajoutes := v_ajoutes + 1;
    if (p->>9)::numeric > 0 then
      perform prive.mouvementer(v_id, 'entree'::public.type_mouvement, (p->>9)::numeric, 'Stock initial (ancienne application)');
      v_stock := v_stock + 1;
    end if;
  end loop;
  raise notice 'ajoutés : %, déjà présents : %, avec stock : %', v_ajoutes, v_existants, v_stock;
end $$;
`;
writeFileSync(join(dossier, "produits-traitement.sql"), traitement);
const TAILLE = 250;
let n = 0;
for (let i = 0; i < lots.length; i += TAILLE)
  writeFileSync(join(dossier, `produits-${String(++n).padStart(2, "0")}.json`), JSON.stringify(lots.slice(i, i + TAILLE)));

console.log(`${lots.length} produit(s) à importer, ${n} lot(s)`);
for (const [email, k] of parEntreprise) console.log(`  ${email} : ${k}`);
for (const [email, id] of sansEntreprise) console.log(`  abonné sans entreprise importée (produits ignorés) : ${email} (${id})`);
