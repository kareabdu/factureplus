// Adresse cliquable du site web de l'entreprise sur les PDF. Lancer : pnpm test:core
import assert from "node:assert/strict";
import { test } from "node:test";

import { adresseSiteWeb } from "../src/site-web.ts";

test("site web : adresse à ouvrir", () => {
  assert.equal(adresseSiteWeb("www.maboutique.sn"), "https://www.maboutique.sn");
  assert.equal(adresseSiteWeb("  maboutique.com/contact  "), "https://maboutique.com/contact");
  assert.equal(adresseSiteWeb("https://maboutique.sn"), "https://maboutique.sn");
  assert.equal(adresseSiteWeb("HTTP://maboutique.sn/a?b=1"), "http://maboutique.sn/a?b=1");
  assert.equal(adresseSiteWeb("//maboutique.sn"), "https://maboutique.sn");
  assert.equal(adresseSiteWeb("maboutique.sn:8080"), "https://maboutique.sn:8080");
  // Pas une adresse : reste en texte
  for (const s of [null, undefined, "", "   ", "ma boutique", "maboutique", "javascript:alert(1)", "mailto:a@b.sn",
    "ftp://maboutique.sn", "nom@maboutique.sn", "https://", ".sn", "a..sn"]) {
    assert.equal(adresseSiteWeb(s), null, String(s));
  }
});
