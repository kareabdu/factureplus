-- Fonctions internes du schéma prive : plus d'exécution par « public » (appliquée en production le 23/12/2026,
-- recopiée ici pour que le dépôt corresponde à la base).
revoke execute on function prive.recalculer_document(uuid) from public;
revoke execute on function prive.synchroniser_stock_document(uuid) from public;
revoke execute on function prive.synchroniser_alerte(uuid) from public;
