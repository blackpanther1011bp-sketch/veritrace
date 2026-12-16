-- VeriTrace 032 : la note sociale des marques passées par le formulaire s'affiche pour les visiteurs.
--
-- Constat (test du formulaire des marques, 16/12/2026) : maker_social lisait brand_social_evidence avec les droits
-- du visiteur (clé « anon »), table fermée au public depuis 027. L'appel échouait (permission refusée) : le passeport
-- d'une marque aux preuves validées affichait « Non évaluée », sur sa page comme au scan (passport_product_json).
-- Les marques du registre n'étaient pas touchées (note stockée dans brands.social_checks).
--
-- Correction : maker_social s'exécute avec les droits de son propriétaire. Elle ne renvoie que les preuves d'une
-- marque, destinées à être publiées sur ses passeports ; la table brand_social_evidence reste fermée au public.
alter function public.maker_social(bigint) security definer;
alter function public.maker_social(bigint) set search_path = '';
