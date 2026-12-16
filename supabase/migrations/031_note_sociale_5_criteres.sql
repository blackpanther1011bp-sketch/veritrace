-- VeriTrace 031 : note sociale v2, cinq critères (docs/methode-note-sociale.md), 16 décembre 2026.
--
-- Suite à l'appel avec achACT (16 décembre 2026) : les contrôles par des organismes volontaires (Fair Wear, Fair Labor
-- Association) et la certification B Corp ne suffisent plus comme preuve, car ces organismes sont volontaires et
-- financés par les marques. La note repose désormais sur cinq critères vérifiables, chacun noté 0, 0,5 ou 1 point :
--
--   usines          liste publique des usines (format du Transparency Pledge, moins de 12 mois)   oui 1 · partiel 0,5
--   sous_traitance  politique de sous-traitance et liste des sites de transformation           oui 1 · partiel 0,5
--   salaire_vital   salaires payés publiés et comparés à une référence de salaire vital         oui 1 · partiel 0,5
--   syndicats       part des usines avec un syndicat indépendant ou une convention collective   oui 1 · partiel 0,5
--   accord          accord juridiquement contraignant signé avec des syndicats                  oui 1
--   Total sur 5 : A de 4,5 à 5 · B de 3,5 à 4 · C de 2,5 à 3 · D de 1,5 à 2 · E de 0 à 1.
--
-- « controle » et « entreprise » (anciens critères) restent affichés pour information, à 0 point.
-- Règle inchangée : pas de source, pas de note (les cinq critères doivent être vérifiés, chacun avec sa source).
--
-- Contenu : 1. critères acceptés · 2. calcul commun social_json · 3. libellé de méthode des fiches du registre ·
-- 4. six marques du registre réévaluées le 16 décembre 2026 · 5. marques d'exemple (notes inchangées) ·
-- 6. preuves envoyées par les marques fabricantes (formulaire et décisions de l'équipe).

-- 1. Critères acceptés ------------------------------------------------------------------------------------------
alter table public.brand_social_evidence drop constraint if exists brand_social_evidence_criterion_check;
alter table public.brand_social_evidence drop constraint if exists brand_social_evidence_check1;
alter table public.brand_social_evidence drop constraint if exists brand_social_evidence_sans_partiel;
alter table public.brand_social_evidence add constraint brand_social_evidence_criterion_check
  check (criterion in ('usines', 'sous_traitance', 'salaire_vital', 'syndicats', 'accord', 'controle', 'entreprise'));
alter table public.brand_social_evidence add constraint brand_social_evidence_sans_partiel
  check (status <> 'partiel' or criterion not in ('accord', 'entreprise'));
comment on table public.brand_social_evidence is
  'Note sociale VeriTrace v2 : une preuve publique datée par critère et par marque ; controle et entreprise affichés pour information (0 point). docs/methode-note-sociale.md';

-- 2. Calcul commun (marques du registre et marques fabricantes) ---------------------------------------------------
-- {"grade": "C" | null, "points": 2.5 | null, "checks": [{criterion, label, status, counts, points, detail, source…}]}
create or replace function public.social_json(p_registry_brand_id smallint, p_maker_brand_id bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with e as (
    select ev.*,
           case ev.criterion
             when 'usines' then 1 when 'sous_traitance' then 2 when 'salaire_vital' then 3
             when 'syndicats' then 4 when 'accord' then 5 when 'controle' then 6 else 7
           end as rang,
           ev.criterion in ('usines', 'sous_traitance', 'salaire_vital', 'syndicats', 'accord') as compte
      from public.brand_social_evidence ev
     where (p_registry_brand_id is not null and ev.registry_brand_id = p_registry_brand_id)
        or (p_maker_brand_id is not null and ev.maker_brand_id = p_maker_brand_id)
  ),
  p as (
    select e.*,
           (case
              when not e.compte then 0
              when e.status = 'oui' then 1
              when e.status = 'partiel' and e.criterion <> 'accord' then 0.5
              else 0
            end)::numeric as points
      from e
  ),
  t as (
    select count(distinct p.criterion) filter (where p.compte) as n,
           coalesce(sum(p.points), 0) as total
      from p
  )
  select jsonb_build_object(
           'grade', case when t.n = 5 then
                      case when t.total >= 4.5 then 'A' when t.total >= 3.5 then 'B' when t.total >= 2.5 then 'C'
                           when t.total >= 1.5 then 'D' else 'E' end
                    end,
           'points', case when t.n = 5 then t.total end,
           'checks', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'criterion', p.criterion,
                      'label', case p.criterion
                                 when 'usines' then 'Liste publique des usines'
                                 when 'sous_traitance' then 'Sous-traitance déclarée'
                                 when 'salaire_vital' then 'Salaire vital'
                                 when 'syndicats' then 'Syndicats indépendants dans les usines'
                                 when 'accord' then 'Accord contraignant signé avec des syndicats'
                                 when 'controle' then 'Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)'
                                 when 'entreprise' then 'Certification B Corp'
                               end,
                      'status', p.status,
                      'counts', p.compte,
                      'points', p.points,
                      'detail', p.detail,
                      'source_url', p.source_url,
                      'source_title', p.source_title,
                      'source_period', p.source_period,
                      'checked_at', p.checked_at) order by p.rang)
               from p), '[]'::jsonb))
    from t
$$;

-- 3. Fiche d'un vêtement du registre : définition de la migration 017, seul le libellé de méthode change -----------
create or replace function public.registry_product_json(p_gtin text, p_ean text default null::text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  with r as (
    select p.*, b.name as brand_name, c.label as category_label, c.eco_product,
           -- facteur pour ramener l'article au poids type (à poids égal) : coût/100 g × 10 × poids type
           case when p.eco_cost_100g > 0 then public.eco_ref_mass(c.eco_product) * 10 * p.eco_cost_100g / p.eco_cost end as k
      from public.registry_products p
      join public.registry_brands b on b.id = p.brand_id
      join public.registry_categories c on c.id = p.category_id
     where p.gtin = p_gtin and c.eco_product is not null
  ),
  g as (
    select r.*,
           public.grade_for(r.eco_cost * coalesce(r.k, 1), r.eco_product, 'ecs') as env_grade,
           public.grade_for(r.climate_kg * coalesce(r.k, 1), r.eco_product, 'cch') as carbon_grade,
           public.registry_social(r.brand_id) as social
      from r
  )
  select jsonb_build_object(
           'ean', coalesce(p_ean, g.gtin),
           -- nom lisible : le type de vêtement (« Jean », « T-shirt / Polo »…) ; la référence interne de la marque à part
           'name', regexp_replace(g.category_label, '\s*\(.*\)\s*$', ''),
           'reference', nullif(g.reference, ''),
           'category', public.vt_category(g.eco_product),
           'origin_country', 'Non publié',
           'composition', 'Non publiée par le registre',
           'transport', 'Non publié',
           'carbon_grade', g.carbon_grade,
           'env_grade', g.env_grade,
           'social_grade', g.social->>'grade',
           'global_grade', public.combine_global(g.env_grade, g.social->>'grade'),
           'carbon_breakdown', public.registry_breakdown(g.stages),
           'is_sample', false,
           'data_source', 'registre',
           'confidence', null,
           'source_ref', 'Registre officiel de l''affichage environnemental (data.gouv.fr)',
           'source_date', g.declared_at,
           'eco_cost', round(g.eco_cost::numeric, 1),
           'climate_kg', round(g.climate_kg::numeric, 2),
           'eco_web_url', 'https://affichage-environnemental.ecobalyse.beta.gouv.fr/produits/' || g.gtin,
           'assumptions', '[]'::jsonb,
           'methodology', 'Coût déclaré par la marque au registre officiel (méthode Ecobalyse) · VeriTrace notes v2'
                          || case when g.social->>'grade' is not null then ' · note sociale VeriTrace v2 (5 critères, sources publiques)' else '' end,
           'scored_at', g.declared_at,
           'brand', jsonb_build_object(
             'id', 'registre-' || g.brand_id, 'name', g.brand_name, 'kind', 'non_classee',
             'country', '', 'social_checks', g.social->'checks'))
    from g
   where g.env_grade is not null and g.carbon_grade is not null
$function$;

-- 4. Six marques du registre réévaluées le 16 décembre 2026 (sources publiques ouvertes ce jour-là) ----------------
-- Les preuves « usines » remplacent celles du 5 novembre ; contrôle et entreprise restent, pour information.
insert into public.brand_social_evidence
  (registry_brand_id, criterion, status, detail, source_url, source_title, source_period, checked_at)
select b.id, v.criterion, v.status, v.detail, v.source_url, v.source_title, v.source_period, date '2026-12-16'
  from (values
    ('ARMEDANGELS', 'usines', 'partiel',
     'Le rapport d''impact 2025 nomme les fabricants de rang 1 et leurs sous-traitants par pays, sans adresse, maison mère ni effectifs ; Fair Wear indique 97 % des sites publiés sur son portail de transparence.',
     'https://impactreport25.armedangels.com/?p=12',
     'ARMEDANGELS Impact Report 2025 – Traceability & Transparency', '2025'),
    ('ARMEDANGELS', 'sous_traitance', 'oui',
     'Fair Wear confirme une politique contre la sous-traitance non autorisée (indicateur 1.5) ; le rapport d''impact 2025 liste nommément les sous-traitants, dont des sites de lavage, teinture et broderie.',
     'https://api.fairwear.org/wp-content/uploads/2025/12/ARMEDANGELS-Performance-Check-2024.pdf',
     'Fair Wear – Brand Performance Check ARMEDANGELS 2024 (publié avril 2025)', '2025-04'),
    ('ARMEDANGELS', 'salaire_vital', 'partiel',
     'Engagement public et projet pilote salaire vital ; comparaison usine par usine aux repères (WageIndicator, Türk-İş) sans montants de salaires publiés ; actions datées T1 2026.',
     'https://impactreport25.armedangels.com/social-impact/',
     'ARMEDANGELS Impact Report 2025 – Social Impact', '2025'),
    ('ARMEDANGELS', 'syndicats', 'partiel',
     'Politique de diligence raisonnable publique et cartographie des risques liberté syndicale (Fair Wear) ; plainte possible via la ligne Fair Wear (2 plaintes en 2025). Aucune part d''usines couvertes par syndicat/CCT publiée.',
     'https://impactreport25.armedangels.com/social-impact/',
     'ARMEDANGELS Impact Report 2025 – Social Impact', '2025'),
    ('ARMEDANGELS', 'accord', 'non_demontre',
     'ARMEDANGELS n''apparaît pas dans la liste complète des signataires de l''International Accord (liste au 9 décembre 2026).',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09'),
    ('ODLO FRANCE', 'usines', 'partiel',
     'Selon le Brand Performance Check Fair Wear (mars 2026), Odlo publie 100 % de ses sites de production sur le portail Fair Wear et sur son site ; format Transparency Pledge complet non vérifié.',
     'https://api.fairwear.org/wp-content/uploads/2026/04/BPC-Odlo-International-AG-2025-1.pdf',
     'Fair Wear – Brand Performance Check Odlo International AG 2025 (publié mars 2026)', '2026-03'),
    ('ODLO FRANCE', 'sous_traitance', 'partiel',
     'Les contrats d''Odlo interdisent la sous-traitance non autorisée (Fair Wear 1.5 et 2.11) ; aucune liste publique de sites de transformation (teinture, impression…) trouvée.',
     'https://api.fairwear.org/wp-content/uploads/2026/04/BPC-Odlo-International-AG-2025-1.pdf',
     'Fair Wear – Brand Performance Check Odlo International AG 2025 (publié mars 2026)', '2026-03'),
    ('ODLO FRANCE', 'salaire_vital', 'partiel',
     'Repères Anker (GLWC) ou WageIndicator ; 43 % de la production (usine propre en Roumanie) à salaire vital selon Fair Wear ; feuille de route STS 2030 : 50 % des usines vietnamiennes d''ici 2030.',
     'https://api.fairwear.org/wp-content/uploads/2026/04/BPC-Odlo-International-AG-2025-1.pdf',
     'Fair Wear – Brand Performance Check Odlo International AG 2025 (publié mars 2026)', '2026-03'),
    ('ODLO FRANCE', 'syndicats', 'partiel',
     'Politique de diligence raisonnable publique, politique liberté syndicale avec un fournisseur turc, et plaintes traitées via la ligne Fair Wear (2 plaintes) ; aucune part d''usines syndiquées publiée.',
     'https://api.fairwear.org/wp-content/uploads/2026/04/BPC-Odlo-International-AG-2025-1.pdf',
     'Fair Wear – Brand Performance Check Odlo International AG 2025 (publié mars 2026)', '2026-03'),
    ('ODLO FRANCE', 'accord', 'non_demontre',
     'Odlo n''apparaît pas dans la liste complète des signataires de l''International Accord (liste au 9 décembre 2026).',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09'),
    ('GILDAN ACTIVEWEAR', 'usines', 'partiel',
     'Gildan publie une carte et un fichier Excel de ses usines (mise à jour oct. 2026), limité aux usines d''avant le rachat de HanesBrands ; champs du fichier non vérifiables.',
     'https://gildancorp.com/en/company/our-factories/',
     'Gildan – Our factories', '2026-10'),
    ('GILDAN ACTIVEWEAR', 'sous_traitance', 'partiel',
     'Gildan mentionne des politiques sur la sous-traitance non autorisée dans ses exigences fournisseurs, mais ne publie pas de liste des sites de transformation (impression, teinture…).',
     'https://gildancorp.com/en/responsibility/respect-for-people/human-rights/supply-chain-and-contractor-standards/',
     'Gildan – Supply chain and contractor standards', '2026'),
    ('GILDAN ACTIVEWEAR', 'salaire_vital', 'partiel',
     'Définition alignée sur la Global Living Wage Coalition et la FLA ; seule comparaison chiffrée publiée : Bangladesh vs GLWC (données 2016) ; actions prévues en 2026, sans salaires publiés. Fashion Checker (2026) : engagement public oui, plan d''action non, salaire vital payé non démontré.',
     'https://gildancorp.com/media/uploads/sustainability_reports/bgildan_sustainability_report_13may2026_4sq5ruM.pdf',
     'Gildan – Sustainability Report 2025 (publié mai 2026)', '2026-05'),
    ('GILDAN ACTIVEWEAR', 'syndicats', 'partiel',
     'Environ 55 % des employés de Gildan couverts par une convention collective fin 2025 : c''est une part des employés du groupe, pas des usines, sous-traitants exclus.',
     'https://gildancorp.com/media/uploads/sustainability_reports/bgildan_performance_tables_13may2026.pdf',
     'Gildan – Performance tables 2025 (publiées mai 2026)', '2026-05'),
    ('GILDAN ACTIVEWEAR', 'accord', 'oui',
     'Gildan figure parmi les signataires de l''International Accord (liste au 9 décembre 2026) ; son rapport 2025 confirme l''adhésion.',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09'),
    ('NOBODY''S CHILD LIMITED', 'usines', 'partiel',
     'Liste de 85 usines de rang 1 (nom, adresse, pays, effectifs exacts, audit), mise à jour mars 2026 ; sans maison mère ni type de produit.',
     'https://docs.google.com/spreadsheets/d/1nHuEmuN66TfEAK3DeTRHsx6kdjZ7IKOk/edit',
     'Nobody''s Child – liste complète des fournisseurs (Google Sheet)', '2026-03'),
    ('NOBODY''S CHILD LIMITED', 'sous_traitance', 'partiel',
     'Le manuel fournisseurs interdit la sous-traitance sans accord écrit et impose sa déclaration ; aucune liste publique des sous-traitants ou sites de transformation (23 sites connus selon la déclaration 2026).',
     'https://cdn.shopify.com/s/files/1/0640/7005/8155/files/Nobody_s_Child_-_Ethics_and_Environment_Manual_Aug_2025.pdf?v=1757674313',
     'Nobody''s Child – Ethics & Environment Manual (août 2025)', '2025-08'),
    ('NOBODY''S CHILD LIMITED', 'salaire_vital', 'partiel',
     'Méthode Anker appliquée aux salaires d''audit : 47 % des fournisseurs de rang 1 atteignent le repère, 52 % non ; plan sans échéance précise, salaires non publiés.',
     'https://cdn.shopify.com/s/files/1/0640/7005/8155/files/Nobody_s_Child_-_Modern_Slavery_Statement_2026.pdf?v=1790154628',
     'Nobody''s Child – Modern Slavery Statement 2026 (mai 2025–avril 2026)', '2026'),
    ('NOBODY''S CHILD LIMITED', 'syndicats', 'partiel',
     'Le manuel fournisseurs garantit le droit d''adhérer à un syndicat ; formulaire de plainte anonyme ouvert à tous, formation annuelle des salariés. Aucune part d''usines syndiquées publiée.',
     'https://cdn.shopify.com/s/files/1/0640/7005/8155/files/Nobody_s_Child_-_Ethics_and_Environment_Manual_Aug_2025.pdf?v=1757674313',
     'Nobody''s Child – Ethics & Environment Manual (août 2025)', '2025-08'),
    ('NOBODY''S CHILD LIMITED', 'accord', 'non_demontre',
     'Nobody''s Child n''apparaît pas dans la liste complète des signataires de l''International Accord (liste au 9 décembre 2026).',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09'),
    ('PICTURE ORGANIC CLOTHING', 'usines', 'partiel',
     'Page fournisseurs avec nom, adresse, ville, type de produit et effectifs pour certaines usines (environ 20 sites), non datée ; dernier contrôle Fair Wear trouvé : 2022.',
     'https://eco.picture-organic-clothing.com/en/suppliers',
     'Picture – Where are our products made? Who makes them?', null),
    ('PICTURE ORGANIC CLOTHING', 'sous_traitance', 'non_demontre',
     'Fair Wear (2022) : pas de contrôle systématique de la sous-traitance non autorisée, et le principal fournisseur chinois refuse de nommer ses sous-traitants (broderie, impression). Aucune liste publique.',
     'https://api.fairwear.org/wp-content/uploads/2022/09/BPC-Picture-Organic-Clothing-2022.pdf',
     'Fair Wear – Brand Performance Check Picture Organic Clothing 2022', '2022-08'),
    ('PICTURE ORGANIC CLOTHING', 'salaire_vital', 'non_demontre',
     'Fair Wear (2022) : stratégie salaire vital en brouillon, aucun salaire cible fixé, 0 % de la production ; aucune mention sur le site actuel.',
     'https://api.fairwear.org/wp-content/uploads/2022/09/BPC-Picture-Organic-Clothing-2022.pdf',
     'Fair Wear – Brand Performance Check Picture Organic Clothing 2022', '2022-08'),
    ('PICTURE ORGANIC CLOTHING', 'syndicats', 'non_demontre',
     'Aucune politique publique de liberté syndicale trouvée ; Fair Wear (2022) note l''absence de dialogue social chez le fournisseur principal et des fiches d''information travailleurs incomplètes.',
     'https://api.fairwear.org/wp-content/uploads/2022/09/BPC-Picture-Organic-Clothing-2022.pdf',
     'Fair Wear – Brand Performance Check Picture Organic Clothing 2022', '2022-08'),
    ('PICTURE ORGANIC CLOTHING', 'accord', 'non_demontre',
     'Picture n''apparaît pas dans la liste complète des signataires de l''International Accord (liste au 9 décembre 2026).',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09'),
    ('VEJA FAIR TRADE S.A.R.L.', 'usines', 'partiel',
     'VEJA décrit ses usines par région (Nord-Est et Sud du Brésil, Portugal) et part de production, sans nom, adresse ni effectifs.',
     'https://project.veja-store.com/en/single/production',
     'VEJA Project – Production', null),
    ('VEJA FAIR TRADE S.A.R.L.', 'sous_traitance', 'non_demontre',
     'Les pages Production et Transparence de VEJA ne mentionnent ni politique de sous-traitance ni liste de sites de transformation.',
     'https://project.veja-store.com/en/single/transparency',
     'VEJA Project – Transparency', null),
    ('VEJA FAIR TRADE S.A.R.L.', 'salaire_vital', 'non_demontre',
     'VEJA publie un salaire moyen de 2 015 R$ (2024) sur ses lignes de production et 1 150 € au Portugal, mais sans repère de salaire vital ni plan.',
     'https://project.veja-store.com/en/single/production',
     'VEJA Project – Production', '2024'),
    ('VEJA FAIR TRADE S.A.R.L.', 'syndicats', 'partiel',
     'Critère fournisseur « liberté de se regrouper pour défendre ses droits », environ 12 % des ouvriers syndiqués, procédure de plainte prévue dans le code de conduite ; pas de part d''usines couvertes par une CCT.',
     'https://project.veja-store.com/en/single/production',
     'VEJA Project – Production', '2024'),
    ('VEJA FAIR TRADE S.A.R.L.', 'accord', 'non_demontre',
     'VEJA n''apparaît pas dans la liste complète des signataires de l''International Accord (liste au 9 décembre 2026).',
     'https://docs.google.com/spreadsheets/d/1TXqPmhwfFuhupTm2DqKfF_TsAq14FztTMPIxTwVTgx4/edit',
     'International Accord – liste complète des signataires (Google Sheet liée depuis internationalaccord.org/signatories)', '2026-12-09')
  ) as v (brand_name, criterion, status, detail, source_url, source_title, source_period)
  join public.registry_brands b on b.name = v.brand_name
on conflict (registry_brand_id, criterion) where registry_brand_id is not null
do update set status = excluded.status, detail = excluded.detail, source_url = excluded.source_url,
              source_title = excluded.source_title, source_period = excluded.source_period,
              checked_at = excluded.checked_at;

-- Picture : l'évaluation Fair Wear la plus récente trouvée date de 2022, pas de 2019 (pour information, 0 point)
update public.brand_social_evidence ev
   set detail = 'Dernière évaluation Fair Wear trouvée : 2022 (« Needs Improvement ») ; adhésion actuelle non confirmée. Pour information, ne compte pas dans la note.',
       source_url = 'https://api.fairwear.org/wp-content/uploads/2022/09/BPC-Picture-Organic-Clothing-2022.pdf',
       source_title = 'Fair Wear – Brand Performance Check Picture Organic Clothing 2022',
       source_period = '2022-08',
       checked_at = date '2026-12-16'
  from public.registry_brands b
 where ev.registry_brand_id = b.id and b.name = 'PICTURE ORGANIC CLOTHING' and ev.criterion = 'controle';

-- 5. Marques d'exemple (fictives, sans source) : cinq critères, même lettre qu'avant ------------------------------
--   atelier-oued 5 (A) · seconde-vie 4,5 (A) · sable-coton 3,5 (B) · pulse-co 3 (C) · nova-street 2 (D) ·
--   trendo 1,5 (D) · urbanline 1 (E) · flashwear 0 (E). Les deux anciens critères restent affichés, à 0 point.
update public.brands b
   set social_checks = v.checks
  from (values
    ('urbanline', '[{"criterion":"usines","label":"Liste publique des usines","status":"partiel"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"partiel"},{"criterion":"salaire_vital","label":"Salaire vital","status":"non_demontre"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"non_demontre"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"non_demontre"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('trendo', '[{"criterion":"usines","label":"Liste publique des usines","status":"partiel"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"partiel"},{"criterion":"salaire_vital","label":"Salaire vital","status":"partiel"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"non_demontre"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"non_demontre"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"partiel"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('nova-street', '[{"criterion":"usines","label":"Liste publique des usines","status":"oui"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"partiel"},{"criterion":"salaire_vital","label":"Salaire vital","status":"non_demontre"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"partiel"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"non_demontre"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('flashwear', '[{"criterion":"usines","label":"Liste publique des usines","status":"non_demontre"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"non_demontre"},{"criterion":"salaire_vital","label":"Salaire vital","status":"non_demontre"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"non_demontre"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"non_demontre"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('pulse-co', '[{"criterion":"usines","label":"Liste publique des usines","status":"partiel"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"partiel"},{"criterion":"salaire_vital","label":"Salaire vital","status":"partiel"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"partiel"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"oui"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"oui"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('atelier-oued', '[{"criterion":"usines","label":"Liste publique des usines","status":"oui"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"oui"},{"criterion":"salaire_vital","label":"Salaire vital","status":"oui"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"oui"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"oui"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"oui"},{"criterion":"entreprise","label":"Certification B Corp","status":"oui"}]'::jsonb),
    ('sable-coton', '[{"criterion":"usines","label":"Liste publique des usines","status":"oui"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"oui"},{"criterion":"salaire_vital","label":"Salaire vital","status":"partiel"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"oui"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"non_demontre"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"oui"},{"criterion":"entreprise","label":"Certification B Corp","status":"non_demontre"}]'::jsonb),
    ('seconde-vie', '[{"criterion":"usines","label":"Liste publique des usines","status":"oui"},{"criterion":"sous_traitance","label":"Sous-traitance déclarée","status":"oui"},{"criterion":"salaire_vital","label":"Salaire vital","status":"partiel"},{"criterion":"syndicats","label":"Syndicats indépendants dans les usines","status":"oui"},{"criterion":"accord","label":"Accord contraignant signé avec des syndicats","status":"oui"},{"criterion":"controle","label":"Contrôle par un organisme volontaire (Fair Wear, Fair Labor Association)","status":"oui"},{"criterion":"entreprise","label":"Certification B Corp","status":"oui"}]'::jsonb)
  ) as v(id, checks)
 where b.id = v.id;

-- 6. Marques fabricantes : preuves envoyées pour les cinq critères (et, pour information, contrôle et B Corp) -------
alter table public.social_submissions
  add column if not exists sous_traitance_url text check (sous_traitance_url is null or (sous_traitance_url ~ '^https://' and length(sous_traitance_url) <= 500)),
  add column if not exists sous_traitance_note text check (sous_traitance_note is null or length(sous_traitance_note) <= 300),
  add column if not exists salaire_vital_url text check (salaire_vital_url is null or (salaire_vital_url ~ '^https://' and length(salaire_vital_url) <= 500)),
  add column if not exists salaire_vital_note text check (salaire_vital_note is null or length(salaire_vital_note) <= 300),
  add column if not exists syndicats_url text check (syndicats_url is null or (syndicats_url ~ '^https://' and length(syndicats_url) <= 500)),
  add column if not exists syndicats_note text check (syndicats_note is null or length(syndicats_note) <= 300),
  add column if not exists accord_url text check (accord_url is null or (accord_url ~ '^https://' and length(accord_url) <= 500)),
  add column if not exists accord_note text check (accord_note is null or length(accord_note) <= 300);
-- au moins une preuve pour un des cinq critères notés (contrôle et B Corp seuls ne suffisent plus)
alter table public.social_submissions drop constraint if exists social_submissions_check;
alter table public.social_submissions drop constraint if exists social_submissions_une_preuve;
alter table public.social_submissions add constraint social_submissions_une_preuve
  check (num_nonnulls(usines_url, sous_traitance_url, salaire_vital_url, syndicats_url, accord_url) >= 1);

create or replace function public.controles_preuves_sociales(p_id bigint)
returns table (niveau text, controle text, detail text)
language plpgsql
stable
set search_path = ''
as $$
declare
  s public.social_submissions;
  v_domain text;
  v_site text;
  v_maker bigint;
  v_name text;
  v_host text;
  u record;
begin
  select * into s from public.social_submissions where id = p_id;
  if not found then
    raise exception 'Dépôt de preuves sociales % introuvable', p_id;
  end if;
  v_domain := lower(split_part(s.email, '@', 2));
  v_site := public.domaine_url(s.website);

  -- Contact : l'adresse appartient-elle à la marque ?
  if public.messagerie_personnelle(v_domain) then
    return query select 'attention', 'Contact',
      format('adresse de messagerie personnelle (%s) : demander une réponse depuis une adresse au nom de la marque', v_domain);
  elsif v_domain = v_site or v_domain like '%.' || v_site or v_site like '%.' || v_domain then
    return query select 'ok', 'Contact', format('e-mail au nom du site de la marque (%s)', v_site);
  elsif public.meme_marque(regexp_replace(v_domain, '(\.(co|com|org|net|ac|gov))?\.[a-z]{2,}$', ''), s.company) then
    return query select 'ok', 'Contact', format('domaine %s cohérent avec le nom de la marque', v_domain);
  else
    return query select 'attention', 'Contact',
      format('domaine %s différent du site %s : vérifier que l''adresse appartient bien à « %s »', v_domain, v_site, s.company);
  end if;

  -- Numéro d'entreprise
  return query select x.niveau, 'Numéro d''entreprise', x.detail from public.numero_entreprise_info(s.company_number) x;

  -- Marque déjà connue : ses preuves seront remplacées
  v_maker := public.marque_du_contact(s.email, s.company_number);
  if v_maker is not null then
    select m.name into v_name from public.maker_brands m where m.id = v_maker;
    return query select 'info', 'Marque', format('marque déjà connue (%s) : ses preuves seront remplacées par celles-ci', v_name);
  end if;

  -- Preuves : où mène chaque lien ?
  for u in
    select * from (values
      (1, 'usines', 'Liste publique des usines', s.usines_url),
      (2, 'sous_traitance', 'Sous-traitance', s.sous_traitance_url),
      (3, 'salaire_vital', 'Salaire vital', s.salaire_vital_url),
      (4, 'syndicats', 'Syndicats dans les usines', s.syndicats_url),
      (5, 'accord', 'Accord avec des syndicats', s.accord_url),
      (6, 'controle', 'Contrôle volontaire (information)', s.controle_url),
      (7, 'entreprise', 'B Corp (information)', s.entreprise_url)) v(rang, crit, libelle, url)
    order by rang
  loop
    if u.url is null then
      if u.crit not in ('controle', 'entreprise') then
        return query select 'info', u.libelle, 'aucun lien : sera « non démontré » (0 point)';
      end if;
    else
      v_host := public.domaine_url(u.url);
      if u.crit = 'accord' and v_host ~ '(^|\.)internationalaccord\.org$' then
        return query select 'ok', u.libelle, format('lien vers %s (signataires de l''Accord international) : vérifier que la marque y figure', v_host);
      elsif u.crit = 'usines' and v_host ~ '(^|\.)(opensupplyhub\.org|transparencypledge\.org)$' then
        return query select 'ok', u.libelle, format('lien vers %s : vérifier que la liste de la marque y est complète et datée de moins de 12 mois', v_host);
      elsif u.crit in ('salaire_vital', 'syndicats') and v_host ~ '(^|\.)fashionchecker\.org$' then
        return query select 'ok', u.libelle, format('lien vers %s (Clean Clothes Campaign) : lire l''indicateur de la marque', v_host);
      elsif u.crit = 'controle' and v_host ~ '(^|\.)(fairwear\.org|fairlabor\.org)$' then
        return query select 'info', u.libelle, format('lien vers %s : affiché pour information, 0 point', v_host);
      elsif u.crit = 'entreprise' and v_host ~ '(^|\.)bcorporation\.net$' then
        return query select 'info', u.libelle, format('lien vers %s : affiché pour information, 0 point', v_host);
      elsif u.crit = 'accord' and (v_host = v_site or v_host like '%.' || v_site) then
        return query select 'attention', u.libelle,
          format('lien vers le site de la marque (%s) : chercher la marque dans la liste des signataires', v_host);
      else
        return query select 'info', u.libelle, format('lien vers %s : à ouvrir', v_host);
      end if;
    end if;
  end loop;
end;
$$;

-- Décision : un statut par critère notés (null = non démontré quand la marque n'a pas donné de lien, obligatoire
-- sinon) ; contrôle et entreprise : publiés pour information seulement s'il y a un lien.
drop function if exists public.valider_preuves_sociales(bigint, text, text, text, text);
create or replace function public.valider_preuves_sociales(
  p_id bigint,
  p_usines text default null, p_sous_traitance text default null, p_salaire_vital text default null,
  p_syndicats text default null, p_accord text default null,
  p_controle text default null, p_entreprise text default null,
  p_motif text default null)
returns text
language plpgsql
set search_path = ''
as $$
declare
  s public.social_submissions;
  v_maker bigint;
  v_domain text;
  v_pro_domain text;
  c record;
  v_status text;
  v_url text;
  v_title text;
  v_detail text;
  v_n int;
  v_soc jsonb;
begin
  select * into s from public.social_submissions where id = p_id for update;
  if not found then
    raise exception 'Dépôt de preuves sociales % introuvable', p_id;
  end if;
  if s.statut <> 'en_attente' then
    raise exception 'Dépôt % déjà traité (%)', p_id, s.statut;
  end if;

  -- contrôle des choix avant toute écriture
  for c in
    select * from (values
      ('usines', 'Liste publique des usines', s.usines_url, p_usines, true),
      ('sous_traitance', 'Sous-traitance déclarée', s.sous_traitance_url, p_sous_traitance, true),
      ('salaire_vital', 'Salaire vital', s.salaire_vital_url, p_salaire_vital, true),
      ('syndicats', 'Syndicats indépendants dans les usines', s.syndicats_url, p_syndicats, true),
      ('accord', 'Accord contraignant signé avec des syndicats', s.accord_url, p_accord, true),
      ('controle', 'Contrôle par un organisme volontaire', s.controle_url, p_controle, false),
      ('entreprise', 'Certification B Corp', s.entreprise_url, p_entreprise, false)
    ) v(crit, libelle, url, choix, note)
  loop
    v_status := coalesce(c.choix, case when c.url is null then 'non_demontre' end);
    if v_status is null then
      raise exception 'La marque a donné un lien pour « % » : indiquez oui, partiel ou non_demontre', c.crit;
    elsif v_status not in ('oui', 'partiel', 'non_demontre') then
      raise exception 'Statut « % » inconnu pour « % » : oui, partiel ou non_demontre', v_status, c.crit;
    elsif v_status = 'partiel' and c.crit in ('accord', 'entreprise') then
      raise exception '« % » est oui ou non_demontre (pas de partiel)', c.crit;
    elsif c.url is null and v_status <> 'non_demontre' then
      raise exception 'Sans lien de la marque, « % » ne peut être que non_demontre', c.crit;
    end if;
  end loop;

  -- marque : déjà connue (même numéro ou même domaine professionnel) ou nouvelle
  v_domain := lower(split_part(s.email, '@', 2));
  v_pro_domain := case when public.messagerie_personnelle(v_domain) then null else v_domain end;
  v_maker := public.marque_du_contact(s.email, s.company_number);
  if v_maker is null then
    insert into public.maker_brands (name, company_number, email_domain, website)
    values (s.company, nullif(trim(s.company_number), ''), v_pro_domain, s.website)
    returning id into v_maker;
  else
    update public.maker_brands
       set website = s.website,
           company_number = coalesce(company_number, nullif(trim(s.company_number), '')),
           email_domain = coalesce(email_domain, v_pro_domain)
     where id = v_maker;
  end if;

  -- les preuves de ce dépôt remplacent toutes les précédentes de la marque
  delete from public.brand_social_evidence where maker_brand_id = v_maker;
  for c in
    select * from (values
      ('usines', 'Liste publique des usines', s.usines_url, p_usines, true),
      ('sous_traitance', 'Sous-traitance déclarée', s.sous_traitance_url, p_sous_traitance, true),
      ('salaire_vital', 'Salaire vital', s.salaire_vital_url, p_salaire_vital, true),
      ('syndicats', 'Syndicats indépendants dans les usines', s.syndicats_url, p_syndicats, true),
      ('accord', 'Accord contraignant signé avec des syndicats', s.accord_url, p_accord, true),
      ('controle', 'Contrôle par un organisme volontaire', s.controle_url, p_controle, false),
      ('entreprise', 'Certification B Corp', s.entreprise_url, p_entreprise, false)
    ) v(crit, libelle, url, choix, note)
  loop
    continue when not c.note and c.url is null;  -- information : rien à afficher sans lien
    v_status := coalesce(c.choix, 'non_demontre');
    if c.url is not null then
      v_url := c.url;
      v_title := left(public.domaine_url(c.url) || ' – page indiquée par la marque', 200);
    else
      -- non démontré sans lien : là où VeriTrace a cherché
      v_url := case c.crit when 'salaire_vital' then 'https://fashionchecker.org/'
                           when 'accord' then 'https://internationalaccord.org/'
                           else s.website end;
      v_title := case c.crit when 'salaire_vital' then 'Fashion Checker (Clean Clothes Campaign)'
                             when 'accord' then 'Accord international – signataires'
                             else 'Site de la marque' end;
    end if;
    v_detail := case
      when v_status = 'oui' then c.libelle || ' : démontré (lien envoyé par la marque, vérifié par VeriTrace).'
      when v_status = 'partiel' then c.libelle || ' : démontré en partie (lien envoyé par la marque, vérifié par VeriTrace).'
      when c.url is not null then c.libelle || ' : la page envoyée par la marque ne le démontre pas.'
      else c.libelle || ' : aucune preuve publique démontrée.'
    end;
    if not c.note then
      v_detail := v_detail || ' Pour information, ne compte pas dans la note.';
    end if;
    insert into public.brand_social_evidence
      (maker_brand_id, criterion, status, detail, source_url, source_title, source_period, checked_at)
    values (v_maker, c.crit, v_status, v_detail, v_url, v_title, null, current_date);
  end loop;

  update public.social_submissions
     set statut = 'validee', motif = nullif(trim(p_motif), ''), maker_brand_id = v_maker, decided_at = now()
   where id = p_id;
  v_n := public.relier_passeports(v_maker);
  v_soc := public.maker_social(v_maker);
  return format('Preuves de %s validées : note sociale %s (%s sur 5) ; %s passeport(s) vérifié(s) relié(s) à la marque',
                s.company, coalesce(v_soc ->> 'grade', 'non évaluée'), coalesce(replace(regexp_replace(v_soc ->> 'points', '\.0+$', ''), '.', ','), '–'), v_n);
end;
$$;

revoke all on function public.controles_preuves_sociales(bigint) from public, anon, authenticated;
revoke all on function public.valider_preuves_sociales(bigint, text, text, text, text, text, text, text, text) from public, anon, authenticated;
