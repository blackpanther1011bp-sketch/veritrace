-- Alternatives mieux notées : index adapté, quel que soit le poids du vêtement (1er décembre 2026).
--
-- La migration 020 limitait la lecture aux 1 500 articles les moins polluants avant le filtre de poids : rapide,
-- mais pour un vêtement de poids peu courant (t-shirt de 85 g, pantalon de 36 g) aucun de ces 1 500 n'avait un poids
-- proche, et la fiche n'affichait plus d'alternatives.
--
-- Nouvel index (catégorie, coût pour 100 g) qui contient aussi le coût total et le code-barres : le filtre de poids
-- (coût ÷ coût pour 100 g) se calcule dans l'index, sans lire la table, dans l'ordre du moins polluant, jusqu'aux
-- 400 premiers de poids proche. Mêmes résultats que la recherche complète d'origine ; la marque et la référence ne
-- sont lues que pour ces 400 articles. Il remplace l'ancien index (catégorie, coût pour 100 g), devenu inutile.

create index if not exists registry_products_alt_cover_idx
  on public.registry_products (category_id, eco_cost_100g) include (eco_cost, gtin);
drop index if exists public.registry_products_alt_idx;
analyze public.registry_products;

create or replace function public.get_alternatives_json(p_ean text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_cur jsonb;
  v_eco text;
  v_grade text;
  v_mass numeric;
  v_ref numeric;
  v_bound double precision;
  v_out jsonb;
begin
  v_cur := public.get_product(p_ean);
  if v_cur is null then
    return '[]'::jsonb;
  end if;

  if v_cur->>'data_source' = 'demo' then
    select coalesce(jsonb_agg(public.get_product(a.ean) order by a.global_grade, a.name), '[]'::jsonb)
      into v_out
      from public.get_alternatives(p_ean) a;
    return v_out;
  end if;

  -- Type Ecobalyse, note environnement et poids de l'article actuel
  if v_cur ? 'eco_product' then
    -- étiquette lue ou passeport : poids déclaré, sinon poids type
    v_eco := v_cur->>'eco_product';
    v_mass := coalesce((v_cur->>'mass_kg')::numeric, public.eco_ref_mass(v_eco));
  elsif v_cur->>'data_source' = 'registre' then
    select c.eco_product,
           case when p.eco_cost_100g > 0 then p.eco_cost / p.eco_cost_100g / 10 end
      into v_eco, v_mass
      from public.registry_products p join public.registry_categories c on c.id = p.category_id
     where p.gtin = case when length(p_ean) < 13 then lpad(p_ean, 13, '0') else p_ean end;
  else
    select coalesce(d.eco_product, (d.eco_query->>'product')), (d.eco_query->>'mass')::numeric
      into v_eco, v_mass
      from public.product_drafts d where d.ean = p_ean;
  end if;
  v_grade := coalesce(v_cur->>'env_grade', v_cur->>'global_grade');
  if v_eco is null or v_grade is null or v_grade = 'A' then
    return '[]'::jsonb;
  end if;

  -- Seuil (à poids égal) de la note juste au-dessus, converti en coût pour 100 g
  select case v_grade when 'B' then t.a_max when 'C' then t.b_max when 'D' then t.c_max else t.d_max end
    into v_bound
    from public.grade_thresholds t where t.eco_product = v_eco and t.metric = 'ecs';
  v_ref := public.eco_ref_mass(v_eco);
  if v_bound is null or v_ref is null then
    return '[]'::jsonb;
  end if;

  with cand as (
    -- pour chaque catégorie du registre : les 400 moins polluants de poids proche, lus dans l'index seul
    select x.gtin, x.eco_cost_100g
      from public.registry_categories cat
     cross join lateral (
       select p.gtin, p.eco_cost_100g
         from public.registry_products p
        where p.category_id = cat.id
          and p.eco_cost_100g > 0
          and p.eco_cost_100g <= v_bound / (10 * v_ref)
          -- poids proche de l'article actuel (± 40 %)
          and (v_mass is null or (p.eco_cost / p.eco_cost_100g / 10) between v_mass * 0.6 and v_mass * 1.4)
        order by p.eco_cost_100g
        limit 400
     ) x
     where cat.eco_product = v_eco
     order by x.eco_cost_100g
     limit 400
  ),
  info as (
    -- marque et référence des 400 candidats seulement (pour ne garder qu'un article par modèle)
    select c.gtin, c.eco_cost_100g, p.brand_id, p.reference
      from cand c join public.registry_products p on p.gtin = c.gtin
  ),
  uniq as (
    select distinct on (brand_id, coalesce(reference, gtin)) gtin, eco_cost_100g
      from info
     order by brand_id, coalesce(reference, gtin), eco_cost_100g
  ),
  best as (
    select gtin, eco_cost_100g from uniq order by eco_cost_100g limit 8
  )
  select coalesce(jsonb_agg(j order by b.eco_cost_100g), '[]'::jsonb)
    into v_out
    from best b
    cross join lateral public.registry_product_json(b.gtin) j
   where j is not null;
  return v_out;
end;
$function$;
