-- Documents (factures, proformas, bons de livraison) : colonne « Image » du produit sur le PDF, en option (désactivée par
-- défaut). Image = produits.image_url (lien public) ; cellule vide pour un produit sans image ou une ligne libre.

alter table public.parametres add column if not exists images_produits_document boolean not null default false;
grant update (images_produits_document) on public.parametres to authenticated;
