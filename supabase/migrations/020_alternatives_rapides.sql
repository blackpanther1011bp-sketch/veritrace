-- Alternatives mieux notées : recherche rapide (30 novembre 2026).
--
-- Pour un vêtement du registre (970 000 articles), la recherche lisait jusqu'à 130 000 lignes (tous les vêtements du
-- même type moins polluants que la note suivante), triées ensuite : 6 700 pages de la base. Données hors du cache,
-- elle dépassait le délai de 3 s accordé aux visiteurs : erreur 500, bouton « alternatives » absent de la fiche et
-- écran « Connexion impossible ». L'estimation du filtre de poids trompait le planificateur.
--
-- Désormais, pour chaque catégorie du registre, on parcourt l'index (catégorie, coût pour 100 g) dans l'ordre et on
-- s'arrête aux 1 500 premiers articles ; le filtre de poids s'applique ensuite. Résultat identique sur les premiers
-- choix (les moins polluants), environ 160 pages lues au lieu de 6 700 (quelques millisecondes).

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
    select x.gtin, x.brand_id, x.reference, x.eco_cost_100g
      from public.registry_categories cat
     cross join lateral (
       -- parcours de l'index (catégorie, coût pour 100 g) dans l'ordre, arrêté aux 1 500 moins polluants
       select p.gtin, p.brand_id, p.reference, p.eco_cost_100g, p.eco_cost
         from public.registry_products p
        where p.category_id = cat.id
          and p.eco_cost_100g > 0
          and p.eco_cost_100g <= v_bound / (10 * v_ref)
        order by p.eco_cost_100g
        limit 1500
     ) x
     where cat.eco_product = v_eco
       -- poids proche de l'article actuel (± 40 %)
       and (v_mass is null or (x.eco_cost / x.eco_cost_100g / 10) between v_mass * 0.6 and v_mass * 1.4)
     order by x.eco_cost_100g
     limit 400
  ),
  uniq as (
    select distinct on (brand_id, coalesce(reference, gtin)) gtin, eco_cost_100g
      from cand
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
