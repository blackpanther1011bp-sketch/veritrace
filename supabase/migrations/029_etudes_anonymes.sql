-- VeriTrace 029 : tableau de bord des études anonymes (espace Équipe) et archive anonyme des comptages.
--
-- Finalité déjà déclarée (dossier CNDP, finalité 4) : mesurer l'usage de l'application de façon agrégée.
-- Rien de nouveau n'est collecté. Seuls des agrégats sortent de la base : aucun identifiant de session, aucune ligne
-- brute. Les deux fonctions ne sont exécutables que par le service (fonction serveur « outils », code EQUIPE_CODE).
--
-- Règles de qualité des études :
--  * Code de démonstration : un code commençant par 2 (préfixe GS1 réservé à l'usage interne, jamais présent sur un
--    vêtement en magasin, utilisé par les codes de démonstration de l'appli). Ses événements ne sont pas un usage
--    réel : exclus par défaut, code par code (un visiteur qui essaie la démo puis scanne un vrai vêtement compte pour
--    son vrai vêtement). L'équipe peut les inclure (démonstration en soutenance).
--  * Visite anormale : plus de 50 codes différents cherchés en une visite (lecture automatique, codes fantômes du
--    scanner en continu). Toujours exclue des études ; le tableau indique combien.
--  * Classement des codes cherchés sans fiche : seulement les codes cherchés par au moins 2 visites différentes
--    (élimine les lectures isolées et évite qu'un code renvoie à une seule personne).

-- 1. Archive : comptages quotidiens anonymes ---------------------------------------------------------------------
-- Les événements bruts sont supprimés après 13 mois (tâche « veritrace-menage »). L'archive garde, jour par jour,
-- des comptages sans identifiant ni code-barres : l'historique des tendances survit à la suppression.

create table if not exists public.stats_jour (
  jour date not null,
  demo boolean not null,              -- événement sur un code de démonstration (préfixe 2)
  anormale boolean not null,          -- événement d'une visite anormale (plus de 50 codes différents ce jour-là)
  evenement text not null,
  note text not null default '-',
  evenements integer not null check (evenements >= 0),
  sessions integer not null check (sessions >= 0),
  primary key (jour, demo, anormale, evenement, note)
);
comment on table public.stats_jour is 'Comptages quotidiens anonymes des événements (jour au fuseau de Casablanca). Aucun identifiant, aucun code-barres. Rempli chaque nuit par archiver_stats_recentes(). La colonne sessions compte les visites distinctes par ligne : ne pas l''additionner entre lignes.';
alter table public.stats_jour enable row level security;
revoke all on table public.stats_jour from anon, authenticated;

create or replace function public.archiver_stats_jour(p_jour date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debut timestamptz := p_jour::timestamp at time zone 'Africa/Casablanca';
  v_fin timestamptz := (p_jour + 1)::timestamp at time zone 'Africa/Casablanca';
  v_n integer;
begin
  -- jour sans événement (déjà supprimé par la rétention, ou vide) : on ne touche pas à l'archive existante
  if not exists (select 1 from public.events where created_at >= v_debut and created_at < v_fin) then
    return 0;
  end if;
  delete from public.stats_jour where jour = p_jour;
  insert into public.stats_jour (jour, demo, anormale, evenement, note, evenements, sessions)
  select p_jour, coalesce(e.ean like '2%', false), (a.session_id is not null), e.event, coalesce(e.grade, '-'),
         count(*), count(distinct e.session_id)
    from public.events e
    left join (
      select session_id
        from public.events
       where created_at >= v_debut and created_at < v_fin
         and ean is not null and event in ('scan', 'not_found', 'product_view')
       group by session_id
      having count(distinct ean) > 50
    ) a on a.session_id = e.session_id
   where e.created_at >= v_debut and e.created_at < v_fin
   group by coalesce(e.ean like '2%', false), (a.session_id is not null), e.event, coalesce(e.grade, '-');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.archiver_stats_jour(date) from public, anon, authenticated;

-- Archive les 7 derniers jours complets (rattrape une nuit manquée ; sans risque : la rétention est de 13 mois).
create or replace function public.archiver_stats_recentes()
returns integer
language sql
security definer
set search_path = ''
as $$
  select coalesce(sum(public.archiver_stats_jour(d::date)), 0)::integer
    from generate_series((now() at time zone 'Africa/Casablanca')::date - 7,
                         (now() at time zone 'Africa/Casablanca')::date - 1,
                         interval '1 day') as d;
$$;
revoke all on function public.archiver_stats_recentes() from public, anon, authenticated;

-- Rattrapage de tout l'historique existant (jours complets)
do $$
declare
  d date;
begin
  for d in
    select generate_series(
             coalesce((select min((created_at at time zone 'Africa/Casablanca')::date) from public.events),
                      (now() at time zone 'Africa/Casablanca')::date),
             (now() at time zone 'Africa/Casablanca')::date - 1,
             interval '1 day')::date
  loop
    perform public.archiver_stats_jour(d);
  end loop;
end $$;

-- Chaque nuit à 02h47 (avant le ménage de 03h15) ; le nom fixe remplace la tâche si elle existe déjà
select cron.schedule('veritrace-archive-stats', '47 2 * * *', $$select public.archiver_stats_recentes();$$);

-- 2. Tableau de bord des études -----------------------------------------------------------------------------------
-- p_jours : 7, 30, 90… derniers jours ; 0 ou null = tout l'historique disponible. p_demo : inclure les visites de
-- démonstration. Renvoie uniquement des agrégats (jsonb).

create or replace function public.etudes_tableau(p_jours integer, p_demo boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_jours integer := case when coalesce(p_jours, 0) > 0 then least(p_jours, 3650) else 0 end;
  v_demo boolean := coalesce(p_demo, false);
  v_depuis timestamptz := case when v_jours > 0 then now() - make_interval(days => v_jours) else '-infinity'::timestamptz end;
  v_aujourdhui date := (now() at time zone 'Africa/Casablanca')::date;
  v_pas text := case when v_jours between 1 and 31 then 'jour' else 'semaine' end;
  r jsonb;
begin
  with dans_periode as (
    select ev.session_id, ev.event, ev.ean, ev.grade, ev.created_at, coalesce(ev.ean like '2%', false) as code_demo
      from public.events ev
     where ev.created_at >= v_depuis
  ),
  anormales as (
    select session_id
      from dans_periode
     where ean is not null and event in ('scan', 'not_found', 'product_view')
     group by session_id
    having count(distinct ean) > 50
  ),
  e as (
    select p.*
      from dans_periode p
     where (v_demo or not p.code_demo)
       and not exists (select 1 from anormales a where a.session_id = p.session_id)
  ),
  -- vêtements cherchés : couples (visite, code-barres) scannés, introuvables ou consultés
  cherches as (
    select distinct session_id, ean from e where ean is not null and event in ('scan', 'not_found', 'product_view')
  ),
  sans_fiche as (
    select distinct session_id, ean from e where ean is not null and event = 'not_found'
  ),
  -- fiches consultées : un couple (visite, code-barres) par vêtement, avec la note affichée
  vues as (
    select session_id, ean, max(grade) as note from e where ean is not null and event = 'product_view' group by session_id, ean
  ),
  mauvaises as (
    select v.session_id, v.ean,
           exists (select 1 from e x where x.session_id = v.session_id and x.ean = v.ean and x.event = 'exit_after_bad_grade') as quitte,
           exists (select 1 from e x where x.session_id = v.session_id and x.ean = v.ean and x.event = 'alternatives_view') as alternatives,
           exists (select 1 from e x where x.session_id = v.session_id and x.ean = v.ean and x.event = 'details_view') as details
      from vues v where v.note in ('D', 'E')
  ),
  -- série temporelle continue (jours ou semaines), jusqu'à aujourd'hui
  debut_serie as (
    select case when v_pas = 'jour' then v_aujourdhui - (v_jours - 1)
                when v_jours > 0 then date_trunc('week', v_depuis at time zone 'Africa/Casablanca')::date
                else date_trunc('week', coalesce(min(created_at at time zone 'Africa/Casablanca'), v_aujourdhui::timestamp))::date end as a
      from e
  ),
  serie as (
    select generate_series(
             (select a from debut_serie),
             case when v_pas = 'jour' then v_aujourdhui else date_trunc('week', v_aujourdhui::timestamp)::date end,
             case when v_pas = 'jour' then interval '1 day' else interval '1 week' end)::date as debut
  ),
  points as (
    select s.debut,
           count(distinct x.session_id) as visites,
           count(*) filter (where x.event = 'scan') as scans
      from serie s
      left join e x
        on (case when v_pas = 'jour' then (x.created_at at time zone 'Africa/Casablanca')::date
                 else date_trunc('week', x.created_at at time zone 'Africa/Casablanca')::date end) = s.debut
     group by s.debut
  ),
  -- trou du catalogue : codes réels (jamais les codes de démonstration) cherchés sans fiche
  top_sans_fiche as (
    select n.ean, count(distinct n.session_id) as recherches, max(n.created_at) as derniere
      from e n
     where n.event = 'not_found' and n.ean is not null and n.ean not like '2%'
     group by n.ean
  )
  select jsonb_build_object(
    'genere_le', now(),
    'periode_jours', v_jours,
    'demo_incluse', v_demo,
    'derniere_activite', (select max(created_at) from e),
    'visites', (select count(distinct session_id) from e),
    'visites_demo', (select count(distinct session_id) from dans_periode where code_demo),
    'visites_anormales_exclues', (select count(*) from anormales),
    'evenements', (select count(*) from e),
    'scans', (select count(*) from e where event = 'scan'),
    'vetements_cherches', (select count(*) from cherches),
    'vetements_differents', (select count(distinct ean) from cherches),
    'vetements_sans_fiche', (select count(*) from sans_fiche),
    'fiches_vues', (select count(*) from vues),
    'notes', jsonb_build_object(
      'A', (select count(*) from vues where note = 'A'),
      'B', (select count(*) from vues where note = 'B'),
      'C', (select count(*) from vues where note = 'C'),
      'D', (select count(*) from vues where note = 'D'),
      'E', (select count(*) from vues where note = 'E')
    ),
    'apres_mauvaise_note', jsonb_build_object(
      'vues', (select count(*) from mauvaises),
      'quittent', (select count(*) from mauvaises where quitte),
      'alternatives', (select count(*) from mauvaises where alternatives),
      'details', (select count(*) from mauvaises where details)
    ),
    'parcours', jsonb_build_object(
      'cherche', (select count(distinct session_id) from cherches),
      'fiche', (select count(distinct session_id) from e where event = 'product_view'),
      'detail', (select count(distinct session_id) from e where event = 'details_view'),
      'alternatives', (select count(distinct session_id) from e where event = 'alternatives_view')
    ),
    'fonctions', jsonb_build_object(
      'etiquette', (select count(distinct session_id) from e where event in ('label_start', 'label_live_start')),
      'realite_augmentee', (select count(distinct session_id) from e where event in ('ar3d_view', 'ar_card_open', 'ar3d_place')),
      'comparaison', (select count(distinct session_id) from e where event = 'compare_view'),
      'passeport_vu', (select count(distinct session_id) from e where event = 'passport_view'),
      'passeport_cree', (select count(distinct session_id) from e where event = 'passport_created'),
      'contribution', (select count(distinct session_id) from e where event in ('contribution_start', 'contribution_sent')),
      'signalement', (select count(distinct session_id) from e where event = 'report_sent')
    ),
    'evolution', jsonb_build_object(
      'pas', v_pas,
      'points', coalesce((select jsonb_agg(jsonb_build_object('debut', p.debut, 'visites', p.visites, 'scans', p.scans) order by p.debut) from points p), '[]'::jsonb)
    ),
    'sans_fiche_top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'ean', t.ean,
               'recherches', t.recherches,
               'derniere', t.derniere,
               'signale', exists (select 1 from public.product_reports r where r.ean = t.ean)
                          or exists (select 1 from public.product_submissions s where s.ean = t.ean),
               'au_catalogue', exists (select 1 from public.products p where p.ean = t.ean)
             ) order by t.recherches desc, t.derniere desc)
        from (select * from top_sans_fiche where recherches >= 2 order by recherches desc, derniere desc limit 10) t
    ), '[]'::jsonb),
    'codes_sans_fiche_differents', (select count(*) from top_sans_fiche),
    'codes_sans_fiche_une_visite', (select count(*) from top_sans_fiche where recherches < 2),
    'archive', jsonb_build_object(
      'jours', (select count(distinct jour) from public.stats_jour),
      'depuis', (select min(jour) from public.stats_jour)
    )
  ) into r;
  return r;
end;
$$;
revoke all on function public.etudes_tableau(integer, boolean) from public, anon, authenticated;
