-- VeriTrace 028 : alerte quand un plafond journalier est atteint (pic d'usage / déni de service), via Sentry.
--
-- Une tâche planifiée (pg_cron), chaque heure, regarde si un compteur global du jour atteint son plafond
-- et, si oui, envoie un avertissement à Sentry (DSN public, aucun secret). Aucun changement de la fonction
-- « outils », aucune friction pour les utilisateurs. Le message inclut la date : chaque jour saturé devient
-- un incident Sentry distinct (une notification), et les envois répétés dans la même journée sont regroupés
-- par Sentry (pas de spam).

create or replace function public.verifier_plafonds()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_cap int;
  v_reglage int;
  -- plafonds par défaut : mêmes valeurs que la fonction « outils »
  v_defauts jsonb := '{"etiquettes":2000,"etiquette_ia":300,"passeports":200,"preuves_sociales":100,"avis_marques":100,"avis_ateliers":100}'::jsonb;
  -- compteurs dont le plafond est réglable dans app_settings
  v_cles jsonb := '{"etiquettes":"etiquettes_par_jour","etiquette_ia":"etiquette_ia_par_jour","passeports":"passeports_par_jour"}'::jsonb;
begin
  for r in
    select u.bucket, u.n
      from public.usage_counters u
     where u.day = current_date
       and u.bucket in ('etiquettes','etiquette_ia','passeports','preuves_sociales','avis_marques','avis_ateliers')
  loop
    v_reglage := null;
    if v_cles ? r.bucket then
      select (value #>> '{}')::int into v_reglage from public.app_settings where key = (v_cles ->> r.bucket);
    end if;
    v_cap := coalesce(v_reglage, (v_defauts ->> r.bucket)::int);
    if r.n >= v_cap then
      perform net.http_post(
        url := 'https://o4512380700721152.ingest.de.sentry.io/api/4512380737552464/store/',
        body := jsonb_build_object(
          'message', format('Plafond VeriTrace atteint : %s (%s/%s) le %s', r.bucket, r.n, v_cap, current_date),
          'level', 'warning',
          'platform', 'other',
          'logger', 'cron',
          'environment', 'production',
          'tags', jsonb_build_object('fonction', 'verifier_plafonds', 'bucket', r.bucket)
        ),
        params := '{}'::jsonb,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'X-Sentry-Auth', 'Sentry sentry_version=7, sentry_client=veritrace-cron/1.0, sentry_key=bb72cc941940dd3fc18728e339dcf5ba'
        ),
        timeout_milliseconds := 5000
      );
    end if;
  end loop;
end;
$$;
revoke all on function public.verifier_plafonds() from public, anon, authenticated;

-- toutes les heures, à la 7e minute ; le nom fixe remplace la tâche si elle existe déjà (idempotent)
select cron.schedule('veritrace-plafonds', '7 * * * *', $$select public.verifier_plafonds();$$);
