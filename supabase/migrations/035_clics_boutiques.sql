-- VeriTrace 035 : clics vers une boutique (bouton « Voir en boutique »).
--
-- 1. Nouvel événement d'usage shop_click : un vêtement (code-barres et note), comme les autres événements. Il n'est envoyé
--    qu'avec l'accord du visiteur (034) ; ni l'adresse ouverte ni la suite de la visite ne sont connues.
-- 2. etudes_boutiques compte ces clics pour l'équipe : total, visites, scans de la même période (le plan prévoit 6 clics pour
--    100 scans) et marques les plus cliquées. Seulement des totaux.
-- 3. etudes_tableau garde ses chiffres et ajoute ce tableau : la fonction serveur « outils » le transmet sans modification.

alter table public.events drop constraint if exists events_event_check;
alter table public.events add constraint events_event_check check (event in (
  'scan', 'product_view', 'not_found', 'details_view', 'alternatives_view',
  'premium_view', 'premium_start', 'report_sent', 'exit_after_bad_grade',
  'contribution_start', 'contribution_sent',
  'label_start', 'label_read', 'label_failed', 'passport_created', 'passport_view',
  'ar3d_view', 'ar3d_place', 'label_live_start', 'label_live_read', 'compare_view', 'ar_card_open',
  'shop_click'
));

-- p_jours : 7, 30, 90… derniers jours ; 0 ou null = tout l'historique. p_demo : inclure les codes de démonstration.
create or replace function public.etudes_boutiques(p_jours integer, p_demo boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with dans_periode as (
    select ev.session_id, ev.event, ev.ean
      from public.events ev
     where ev.ean is not null
       and ev.created_at >= case when coalesce(p_jours, 0) > 0 then now() - make_interval(days => least(p_jours, 3650)) else '-infinity'::timestamptz end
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
     where (coalesce(p_demo, false) or p.ean not like '2%')
       and not exists (select 1 from anormales a where a.session_id = p.session_id)
  ),
  -- un même vêtement ouvert plusieurs fois dans une visite compte pour un clic
  clics as (select distinct session_id, ean from e where event = 'shop_click'),
  marques as (
    select b.name as marque, count(*) as clics
      from clics c
      join public.registry_products p on p.gtin = case when length(c.ean) < 13 then lpad(c.ean, 13, '0') else c.ean end
      join public.registry_brands b on b.id = p.brand_id
     group by b.name
     order by count(*) desc, b.name
     limit 10
  )
  select jsonb_build_object(
    'clics', (select count(*) from clics),
    'visites', (select count(distinct session_id) from clics),
    'scans', (select count(*) from e where event = 'scan'),
    'marques', coalesce((select jsonb_agg(jsonb_build_object('marque', marque, 'clics', clics) order by clics desc, marque) from marques), '[]'::jsonb));
$$;
revoke all on function public.etudes_boutiques(integer, boolean) from public, anon, authenticated;

create or replace function public.etudes_tableau(p_jours integer, p_demo boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.etudes_tableau_usage(p_jours, p_demo)
         || jsonb_build_object('rayons', public.etudes_rayons(p_jours, p_demo, false),
                               'rayons_accord', public.etudes_rayons(p_jours, p_demo, true),
                               'boutiques', public.etudes_boutiques(p_jours, p_demo));
$$;
revoke all on function public.etudes_tableau(integer, boolean) from public, anon, authenticated;
