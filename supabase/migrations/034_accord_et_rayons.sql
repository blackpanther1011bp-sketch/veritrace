-- VeriTrace 034 : accord de l'acheteur sur la mesure d'usage, et études par marque et par type de vêtement.
--
-- 1. L'appli demande l'accord à la première ouverture. Refus ou pas encore de réponse : aucun événement n'est envoyé.
--    Accord donné : l'événement porte accord = true. Les événements plus anciens, et ceux des versions de l'appli qui
--    ne posent pas encore la question (Android), restent à false : ils ne comptent jamais dans une étude vendue.
-- 2. etudes_rayons relie les fiches vues au registre officiel pour les compter par marque, type de vêtement et note.
--    Comme etudes_tableau (029), elle ne renvoie que des totaux : ni identifiant de visite, ni code-barres.
-- 3. etudes_tableau garde ses chiffres et ajoute ces deux tableaux (toutes les vues, vues avec accord) : la fonction
--    serveur « outils » (code EQUIPE_CODE) les transmet telle quelle, sans modification.

alter table public.events add column if not exists accord boolean not null default false;
comment on column public.events.accord is 'Vrai si le visiteur a accepté la mesure d''usage (écran de première ouverture). Seules ces lignes peuvent entrer dans une étude destinée à un professionnel.';

-- p_jours : 7, 30, 90… derniers jours ; 0 ou null = tout l'historique. p_demo : inclure les codes de démonstration.
-- p_accord : seulement les visites qui ont donné leur accord.
create or replace function public.etudes_rayons(p_jours integer, p_demo boolean, p_accord boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jours integer := case when coalesce(p_jours, 0) > 0 then least(p_jours, 3650) else 0 end;
  v_demo boolean := coalesce(p_demo, false);
  v_accord boolean := coalesce(p_accord, false);
  v_depuis timestamptz := case when v_jours > 0 then now() - make_interval(days => v_jours) else '-infinity'::timestamptz end;
  r jsonb;
begin
  with dans_periode as (
    select ev.session_id, ev.event, ev.ean, ev.grade, ev.accord
      from public.events ev
     where ev.created_at >= v_depuis and ev.ean is not null
  ),
  -- mêmes règles de qualité que etudes_tableau : visites de plus de 50 codes écartées, démonstration exclue
  anormales as (
    select session_id
      from dans_periode
     where event in ('scan', 'not_found', 'product_view')
     group by session_id
    having count(distinct ean) > 50
  ),
  e as (
    select p.*
      from dans_periode p
     where (v_demo or p.ean not like '2%')
       and (not v_accord or p.accord)
       and not exists (select 1 from anormales a where a.session_id = p.session_id)
  ),
  -- une vue = une fiche consultée par une visite ; les gestes comptent une fois par vue
  vues as (
    select session_id, ean,
           max(grade) filter (where event = 'product_view') as note,
           bool_or(accord) filter (where event = 'product_view') as accord,
           bool_or(event = 'alternatives_view') as alternatives,
           bool_or(event = 'details_view') as detail,
           bool_or(event = 'exit_after_bad_grade') as quitte
      from e
     group by session_id, ean
    having bool_or(event = 'product_view')
  ),
  -- marque et type : dans le même ordre que get_product (fiche, registre officiel, étiquette lue)
  situees as (
    select v.note, v.accord, v.alternatives, v.detail, v.quitte,
           coalesce(b.name, rb.name, nullif(btrim(l.brand_name), '')) as marque,
           coalesce(cp.label, rc.label, lc.label) as type
      from vues v
      left join public.products p on p.ean = v.ean
      left join public.brands b on b.id = p.brand_id
      left join public.registry_categories cp on cp.eco_product = case p.category
             when 'T-shirt' then 'tshirt' when 'Jean' then 'jean' when 'Pantalon' then 'pantalon' when 'Pull' then 'pull'
             when 'Sweat' then 'pull' when 'Robe' then 'jupe' when 'Chemise' then 'chemise' when 'Veste' then 'manteau' end
      left join public.registry_products rp
             on p.ean is null and rp.gtin = case when length(v.ean) < 13 then lpad(v.ean, 13, '0') else v.ean end
      left join public.registry_brands rb on rb.id = rp.brand_id
      left join public.registry_categories rc on rc.id = rp.category_id
      left join lateral (
             select x.brand_name, x.eco_product
               from public.label_readings x
              where p.ean is null and rp.gtin is null and (x.code = v.ean or x.ean = v.ean)
              order by x.created_at desc
              limit 1) l on true
      left join public.registry_categories lc on lc.eco_product = l.eco_product
  ),
  lignes as (
    select marque, type, note, count(*) as vues,
           count(*) filter (where alternatives) as alternatives,
           count(*) filter (where detail) as detail,
           count(*) filter (where quitte) as quittent
      from situees
     where marque is not null or type is not null
     group by marque, type, note
  )
  select jsonb_build_object(
    'genere_le', now(),
    'periode_jours', v_jours,
    'demo_incluse', v_demo,
    'accord_seulement', v_accord,
    'vues', (select count(*) from situees),
    'vues_accord', (select count(*) from situees where accord),
    'vues_non_situees', (select count(*) from situees where marque is null and type is null),
    'lignes', coalesce((
      select jsonb_agg(jsonb_build_object('marque', x.marque, 'type', x.type, 'note', x.note, 'vues', x.vues,
                                          'alternatives', x.alternatives, 'detail', x.detail, 'quittent', x.quittent)
                       order by x.vues desc, x.marque, x.type, x.note)
        from (select * from lignes order by vues desc, marque, type, note limit 3000) x), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;
revoke all on function public.etudes_rayons(integer, boolean, boolean) from public, anon, authenticated;

-- Le tableau de la migration 029 devient etudes_tableau_usage ; etudes_tableau l'appelle et y ajoute les rayons.
do $$
begin
  if to_regprocedure('public.etudes_tableau_usage(integer, boolean)') is null then
    alter function public.etudes_tableau(integer, boolean) rename to etudes_tableau_usage;
  end if;
end $$;

create or replace function public.etudes_tableau(p_jours integer, p_demo boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.etudes_tableau_usage(p_jours, p_demo)
         || jsonb_build_object('rayons', public.etudes_rayons(p_jours, p_demo, false),
                               'rayons_accord', public.etudes_rayons(p_jours, p_demo, true));
$$;
revoke all on function public.etudes_tableau(integer, boolean) from public, anon, authenticated;
revoke all on function public.etudes_tableau_usage(integer, boolean) from public, anon, authenticated;
