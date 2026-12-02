-- VeriTrace 024 : note sociale des marques fabricantes et outils de l'équipe (2 décembre 2026).
--
-- Une marque qui crée des passeports peut envoyer ses preuves sociales (liste des usines, contrôle indépendant des
-- usines, certification sociale) depuis l'espace fabricants. L'équipe VeriTrace les vérifie (page Équipe du site ou
-- éditeur SQL) ; une fois validées, elles deviennent les trois critères de la note sociale de la marque (même barème
-- que les marques du registre, migration 017), affichée sur ses passeports vérifiés et au scan.
--
-- Règles :
--  - une preuve envoyée par la marque ne compte qu'après validation par une personne de l'équipe ;
--  - un critère sans lien est « non démontré » (pas de source, pas de note) ;
--  - seul un passeport vérifié est relié à une marque : un passeport non vérifié n'affiche jamais de note sociale
--    (sinon n'importe qui pourrait se réclamer d'une marque en tapant son adresse e-mail).
--
-- Éditeur SQL :
--   select * from public.preuves_sociales_a_verifier;
--   select * from public.controles_preuves_sociales(12);
--   select public.valider_preuves_sociales(12, 'oui', 'partiel', null, 'Liens ouverts le 3/12');  -- usines, contrôle, entreprise
--   select public.refuser_preuves_sociales(12, 'Liens sans rapport avec la marque');

-- 1. Marques fabricantes (privé : numéro d'entreprise et domaine d'e-mail servent seulement à relier les passeports)

create table if not exists public.maker_brands (
  id bigint generated always as identity primary key,
  name text not null check (length(name) between 2 and 120),
  company_number text check (company_number is null or length(company_number) between 2 and 40),
  email_domain text check (email_domain is null or length(email_domain) between 3 and 253),
  website text check (website is null or (website ~ '^https://' and length(website) <= 300)),
  created_at timestamptz not null default now()
);
comment on table public.maker_brands is
  'Marques fabricantes connues de VeriTrace (créées à la validation de leurs preuves sociales). Privé.';
alter table public.maker_brands enable row level security;
revoke all on public.maker_brands from anon, authenticated;

-- Passeport vérifié → marque (rempli par verifier_passeport et valider_preuves_sociales)
alter table public.passports add column if not exists maker_brand_id bigint references public.maker_brands (id) on delete set null;
comment on column public.passports.maker_brand_id is
  'Marque fabricante dont la note sociale s''affiche sur ce passeport (seulement après vérification par VeriTrace).';

-- Preuves sociales : une marque du registre, une marque de démonstration ou une marque fabricante
alter table public.brand_social_evidence add column if not exists maker_brand_id bigint references public.maker_brands (id) on delete cascade;
alter table public.brand_social_evidence drop constraint if exists brand_social_evidence_check;
alter table public.brand_social_evidence drop constraint if exists brand_social_evidence_une_marque;
alter table public.brand_social_evidence add constraint brand_social_evidence_une_marque
  check (num_nonnulls(registry_brand_id, brand_id, maker_brand_id) = 1);
create unique index if not exists brand_social_evidence_maker_uq
  on public.brand_social_evidence (maker_brand_id, criterion) where maker_brand_id is not null;

-- 2. Note sociale : un seul calcul pour toutes les marques ----------------------------------------------------

create or replace function public.social_json(p_registry_brand_id smallint, p_maker_brand_id bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with e as (
    select ev.*,
           case ev.criterion when 'usines' then 1 when 'controle' then 2 else 3 end as rang,
           case
             when ev.criterion in ('usines', 'controle') and ev.status = 'oui' then 2
             when ev.criterion in ('usines', 'controle') and ev.status = 'partiel' then 1
             when ev.criterion = 'entreprise' and ev.status = 'oui' then 1
             else 0
           end as points
      from public.brand_social_evidence ev
     where (p_registry_brand_id is not null and ev.registry_brand_id = p_registry_brand_id)
        or (p_maker_brand_id is not null and ev.maker_brand_id = p_maker_brand_id)
  )
  select jsonb_build_object(
           'grade', case when (select count(distinct criterion) from e) = 3 then
                      case (select sum(points) from e)
                        when 5 then 'A' when 4 then 'B' when 3 then 'C' when 2 then 'D' else 'E'
                      end
                    end,
           'checks', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'label', case e.criterion
                                 when 'usines' then 'Liste des usines publiée'
                                 when 'controle' then 'Contrôle indépendant des usines (Fair Wear, Fair Labor Association)'
                                 else 'Certification sociale de l''entreprise (B Corp)'
                               end,
                      'status', e.status,
                      'detail', e.detail,
                      'source_url', e.source_url,
                      'source_title', e.source_title,
                      'source_period', e.source_period,
                      'checked_at', e.checked_at) order by e.rang)
               from e), '[]'::jsonb))
$$;

-- Même résultat qu'avant (migration 017), calcul partagé
create or replace function public.registry_social(p_registry_brand_id smallint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.social_json(p_registry_brand_id, null)
$$;

create or replace function public.maker_social(p_maker_brand_id bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.social_json(null, p_maker_brand_id)
$$;

-- Page publique d'un passeport : note sociale de sa marque, seulement s'il est vérifié et relié ; sinon null
create or replace function public.passport_social(p_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.maker_social(p.maker_brand_id)
    from public.passports p
   where p.id = p_id and p.verified and p.maker_brand_id is not null
$$;
grant execute on function public.social_json(smallint, bigint) to anon, authenticated;
grant execute on function public.maker_social(bigint) to anon, authenticated;
grant execute on function public.passport_social(text) to anon, authenticated;

-- Fiche au format des apps (scan) : migration 009, avec la note sociale de la marque quand elle est connue
create or replace function public.passport_product_json(p_id text, p_ean text default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
           'ean', coalesce(p_ean, p.gtin),
           'name', p.product_name,
           'category', p.category,
           'origin_country', p.country_making,
           'composition', p.composition,
           'transport', case
                          when p.air_transport_ratio is null then 'Non communiqué'
                          when p.air_transport_ratio = 0 then 'Sans avion'
                          when p.air_transport_ratio >= 1 then 'Avion'
                          else 'Avion pour ' || round(p.air_transport_ratio * 100) || ' %'
                        end,
           'carbon_grade', p.carbon_grade,
           'env_grade', p.env_grade,
           'social_grade', s.soc ->> 'grade',
           'global_grade', public.combine_global(p.env_grade, s.soc ->> 'grade'),
           'carbon_breakdown', p.carbon_breakdown,
           'is_sample', false,
           'data_source', 'marque',
           'confidence', p.confidence,
           'source_ref', 'Passeport numérique déclaré par le fabricant ' || p.company || ' (vérifié par VeriTrace)',
           'source_date', to_char(p.created_at, 'YYYY-MM-DD'),
           'eco_cost', p.eco_cost,
           'climate_kg', p.climate_kg,
           'eco_web_url', p.eco_web_url,
           'assumptions', p.assumptions,
           'methodology', p.methodology,
           'scored_at', p.created_at,
           'eco_product', p.eco_product,
           'mass_kg', p.mass_kg,
           'passport_id', p.id,
           'reference', p.reference,
           'brand', jsonb_build_object(
             'id', 'fabricant', 'name', p.company, 'kind', 'non_classee',
             'country', p.country, 'social_checks', coalesce(s.soc -> 'checks', '[]'::jsonb)))
    from public.passports p
    left join lateral (select public.maker_social(p.maker_brand_id) as soc where p.maker_brand_id is not null) s on true
   where p.id = p_id and p.verified
$$;

-- 3. Dépôts de preuves sociales (privé : e-mail et numéro d'entreprise de la marque) -------------------------

create table if not exists public.social_submissions (
  id bigint generated always as identity primary key,
  company text not null check (length(company) between 2 and 120),
  email text not null check (length(email) between 6 and 254 and email like '%_@_%._%'),
  company_number text check (company_number is null or length(company_number) between 2 and 40),
  website text not null check (website ~ '^https://' and length(website) <= 300),
  usines_url text check (usines_url is null or (usines_url ~ '^https://' and length(usines_url) <= 500)),
  usines_note text check (usines_note is null or length(usines_note) <= 300),
  controle_url text check (controle_url is null or (controle_url ~ '^https://' and length(controle_url) <= 500)),
  controle_note text check (controle_note is null or length(controle_note) <= 300),
  entreprise_url text check (entreprise_url is null or (entreprise_url ~ '^https://' and length(entreprise_url) <= 500)),
  entreprise_note text check (entreprise_note is null or length(entreprise_note) <= 300),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'validee', 'refusee')),
  motif text check (motif is null or length(motif) <= 500),
  maker_brand_id bigint references public.maker_brands (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (num_nonnulls(usines_url, controle_url, entreprise_url) >= 1)
);
comment on table public.social_submissions is
  'Preuves sociales envoyées par une marque depuis l''espace fabricants, en attente de vérification par VeriTrace. Privé.';
alter table public.social_submissions enable row level security;
revoke all on public.social_submissions from anon, authenticated;

-- 4. Outils ----------------------------------------------------------------------------------------------------

-- Numéro d'entreprise sans espaces ni ponctuation, en majuscules
create or replace function public.numero_normalise(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p, ''), '[\s.\-/]', '', 'g'))
$$;

-- Nom de domaine d'une adresse https, sans « www. »
create or replace function public.domaine_url(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(substring(p from '^https://([^/:?#]+)'), '^www\.', ''))
$$;

-- Contrôle d'un numéro d'entreprise (mêmes règles que controles_passeport, migration 023)
create or replace function public.numero_entreprise_info(p text)
returns table (niveau text, detail text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := public.numero_normalise(p);
begin
  if v = '' then
    return query select 'attention', 'aucun numéro : le demander (SIREN ou TVA en France, ICE au Maroc…)';
  elsif v ~ '^FR[0-9A-Z]{2}[0-9]{9}$' then
    if substr(v, 3, 2) ~ '^[0-9]{2}$' and substr(v, 3, 2)::int = (12 + 3 * (substr(v, 5, 9)::bigint % 97)) % 97 then
      return query select 'ok', format('TVA française valide : https://annuaire-entreprises.data.gouv.fr/entreprise/%s', substr(v, 5, 9));
    else
      return query select 'bloquant', format('TVA française %s invalide (clé de contrôle fausse)', v);
    end if;
  elsif v ~ '^[0-9]{9}$' or v ~ '^[0-9]{14}$' then
    if public.cle_luhn_valide(v) then
      return query select 'ok', format('%s français valide : https://annuaire-entreprises.data.gouv.fr/entreprise/%s',
                                       case when length(v) = 9 then 'SIREN' else 'SIRET' end, left(v, 9));
    else
      return query select 'attention', format('%s : ce n''est pas un SIREN ou un SIRET français valide (clé de contrôle) ; à contrôler à la main', v);
    end if;
  elsif v ~ '^[0-9]{15}$' then
    return query select 'info', format('format ICE marocain (15 chiffres) : contrôler l''entreprise sur le registre du commerce (OMPIC) : %s', v);
  elsif v ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z]{8,12}$' then
    return query select 'info', format('numéro de TVA européen %s : le contrôler sur VIES (https://ec.europa.eu/taxation_customs/vies/)', v);
  else
    return query select 'attention', format('format %s non reconnu : contrôle à la main', p);
  end if;
end;
$$;

-- Marque fabricante d'un contact : même numéro d'entreprise, ou même domaine d'e-mail professionnel
create or replace function public.marque_du_contact(p_email text, p_company_number text)
returns bigint
language sql
stable
set search_path = ''
as $$
  select m.id
    from public.maker_brands m
   where (public.numero_normalise(p_company_number) <> ''
          and public.numero_normalise(m.company_number) = public.numero_normalise(p_company_number))
      or (split_part(coalesce(p_email, ''), '@', 2) <> ''
          and not public.messagerie_personnelle(lower(split_part(p_email, '@', 2)))
          and m.email_domain = lower(split_part(p_email, '@', 2)))
   order by (public.numero_normalise(m.company_number) = public.numero_normalise(p_company_number)) desc, m.id
   limit 1
$$;

-- Relie à la marque ses passeports VÉRIFIÉS pas encore reliés ; renvoie leur nombre
create or replace function public.relier_passeports(p_maker_brand_id bigint)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_n int;
begin
  update public.passports p
     set maker_brand_id = p_maker_brand_id
    from public.passport_contacts c
   where c.passport_id = p.id
     and p.verified
     and p.maker_brand_id is null
     and public.marque_du_contact(c.email, c.company_number) = p_maker_brand_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- 5. Contrôles automatiques d'un dépôt -------------------------------------------------------------------------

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
      (1, 'usines', 'Liste des usines', s.usines_url),
      (2, 'controle', 'Contrôle indépendant', s.controle_url),
      (3, 'entreprise', 'Certification sociale', s.entreprise_url)) v(rang, crit, libelle, url)
    order by rang
  loop
    if u.url is null then
      return query select 'info', u.libelle, 'aucun lien : sera « non démontré »';
    else
      v_host := public.domaine_url(u.url);
      if u.crit = 'controle' and v_host ~ '(^|\.)(fairwear\.org|fairlabor\.org)$' then
        return query select 'ok', u.libelle, format('lien vers %s (organisme indépendant) : vérifier que la marque y figure', v_host);
      elsif u.crit = 'entreprise' and v_host ~ '(^|\.)bcorporation\.net$' then
        return query select 'ok', u.libelle, format('lien vers %s (annuaire de B Lab) : vérifier que la marque y figure', v_host);
      elsif u.crit in ('controle', 'entreprise') and (v_host = v_site or v_host like '%.' || v_site) then
        return query select 'attention', u.libelle,
          format('lien vers le site de la marque (%s) : simple déclaration, chercher la preuve chez l''organisme', v_host);
      else
        return query select 'info', u.libelle, format('lien vers %s : à ouvrir', v_host);
      end if;
    end if;
  end loop;
end;
$$;

create or replace view public.preuves_sociales_a_verifier
with (security_invoker = true) as
select s.id,
       s.created_at as recu_le,
       s.company as marque,
       s.email as contact,
       s.company_number as numero_entreprise,
       s.website as site,
       s.usines_url,
       s.controle_url,
       s.entreprise_url,
       k.a_controler,
       k.resume
  from public.social_submissions s
  cross join lateral (
    select count(*) filter (where x.niveau in ('attention', 'bloquant'))::int as a_controler,
           string_agg(upper(x.niveau) || ' ' || x.controle || ' : ' || x.detail, ' | ')
             filter (where x.niveau in ('attention', 'bloquant')) as resume
      from public.controles_preuves_sociales(s.id) x
  ) k
 where s.statut = 'en_attente'
 order by s.created_at;
revoke all on public.preuves_sociales_a_verifier from anon, authenticated;

-- 6. Décisions sur les preuves --------------------------------------------------------------------------------

-- p_usines, p_controle, p_entreprise : 'oui', 'partiel' (pas pour la certification) ou 'non_demontre' ;
-- null = 'non_demontre' quand la marque n'a pas donné de lien (obligatoire sinon).
create or replace function public.valider_preuves_sociales(
  p_id bigint, p_usines text default null, p_controle text default null, p_entreprise text default null,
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
  v_grade text;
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
    select * from (values ('usines', s.usines_url, p_usines), ('controle', s.controle_url, p_controle),
                          ('entreprise', s.entreprise_url, p_entreprise)) v(crit, url, choix)
  loop
    v_status := coalesce(c.choix, case when c.url is null then 'non_demontre' end);
    if v_status is null then
      raise exception 'La marque a donné un lien pour « % » : indiquez oui, partiel ou non_demontre', c.crit;
    elsif v_status not in ('oui', 'partiel', 'non_demontre') then
      raise exception 'Statut « % » inconnu pour « % » : oui, partiel ou non_demontre', v_status, c.crit;
    elsif v_status = 'partiel' and c.crit = 'entreprise' then
      raise exception 'La certification de l''entreprise est oui ou non_demontre (pas de partiel)';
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

  -- trois critères : une preuve chacun (remplace les précédentes)
  for c in
    select * from (values ('usines', s.usines_url, p_usines), ('controle', s.controle_url, p_controle),
                          ('entreprise', s.entreprise_url, p_entreprise)) v(crit, url, choix)
  loop
    v_status := coalesce(c.choix, 'non_demontre');
    if c.url is not null then
      v_url := c.url;
      v_title := left(public.domaine_url(c.url) || ' – page indiquée par la marque', 200);
    else
      -- non démontré sans lien : là où VeriTrace a cherché
      v_url := case c.crit when 'usines' then s.website
                           when 'controle' then 'https://www.fairwear.org/brands-we-work-with'
                           else 'https://www.bcorporation.net/en-us/find-a-b-corp/' end;
      v_title := case c.crit when 'usines' then 'Site de la marque'
                             when 'controle' then 'Fair Wear – marques membres'
                             else 'B Lab – annuaire des B Corp' end;
    end if;
    v_detail := case
      when c.crit = 'usines' and v_status = 'oui' then 'Liste des usines publiée par la marque (lien envoyé par la marque, vérifié par VeriTrace).'
      when c.crit = 'usines' and v_status = 'partiel' then 'Liste des usines publiée en partie (lien envoyé par la marque, vérifié par VeriTrace).'
      when c.crit = 'usines' then 'Aucune liste des usines publiée n''a été démontrée.'
      when c.crit = 'controle' and v_status = 'oui' then 'Contrôle des usines par un organisme indépendant (lien envoyé par la marque, vérifié par VeriTrace).'
      when c.crit = 'controle' and v_status = 'partiel' then 'Contrôle indépendant d''une partie des usines (lien envoyé par la marque, vérifié par VeriTrace).'
      when c.crit = 'controle' then 'Aucun contrôle des usines par Fair Wear ou la Fair Labor Association n''a été démontré.'
      when v_status = 'oui' then 'Certification sociale de l''entreprise (lien envoyé par la marque, vérifié par VeriTrace).'
      else 'Aucune certification sociale de l''entreprise (B Corp) n''a été démontrée.'
    end;
    delete from public.brand_social_evidence where maker_brand_id = v_maker and criterion = c.crit;
    insert into public.brand_social_evidence
      (maker_brand_id, criterion, status, detail, source_url, source_title, source_period, checked_at)
    values (v_maker, c.crit, v_status, v_detail, v_url, v_title, null, current_date);
  end loop;

  update public.social_submissions
     set statut = 'validee', motif = nullif(trim(p_motif), ''), maker_brand_id = v_maker, decided_at = now()
   where id = p_id;
  v_n := public.relier_passeports(v_maker);
  v_grade := public.maker_social(v_maker) ->> 'grade';
  return format('Preuves de %s validées : note sociale %s ; %s passeport(s) vérifié(s) relié(s) à la marque',
                s.company, coalesce(v_grade, 'non évaluée'), v_n);
end;
$$;

create or replace function public.refuser_preuves_sociales(p_id bigint, p_motif text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_company text;
begin
  if length(coalesce(trim(p_motif), '')) < 3 then
    raise exception 'Indiquez le motif du refus (gardé en privé, utile si la marque revient).';
  end if;
  update public.social_submissions
     set statut = 'refusee', motif = trim(p_motif), decided_at = now()
   where id = p_id and statut = 'en_attente'
  returning company into v_company;
  if v_company is null then
    raise exception 'Dépôt de preuves sociales % introuvable ou déjà traité', p_id;
  end if;
  return format('Preuves de %s refusées : rien n''est publié', v_company);
end;
$$;

-- 7. Passeports : la vérification relie le passeport à sa marque (migration 023, complétée) ----------------

create or replace function public.verifier_passeport(p_id text, p_motif text default null, p_forcer boolean default false)
returns text
language plpgsql
set search_path = ''
as $$
declare
  p public.passports;
  v_controles jsonb;
  v_bloquants text;
  v_gtin13 text;
  v_suite text;
  v_maker bigint;
  v_marque text;
begin
  select * into p from public.passports where id = p_id for update;
  if not found then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  if p.verified then
    raise exception 'Passeport % déjà vérifié', p_id;
  end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb),
         string_agg(x.controle || ' : ' || x.detail, ' ; ') filter (where x.niveau = 'bloquant')
    into v_controles, v_bloquants
    from public.controles_passeport(p_id) x;
  if v_bloquants is not null and not p_forcer then
    raise exception 'Passeport % non vérifié, point bloquant : %. Réglez-le avec la marque, ou relancez avec p_forcer => true en écrivant la raison dans p_motif.', p_id, v_bloquants;
  end if;
  if p_forcer and length(coalesce(trim(p_motif), '')) < 10 then
    raise exception 'Pour passer outre un point bloquant, écrivez la raison dans p_motif (10 caractères au moins).';
  end if;

  select public.marque_du_contact(c.email, c.company_number) into v_maker
    from public.passport_contacts c where c.passport_id = p_id;
  update public.passports set verified = true, maker_brand_id = coalesce(maker_brand_id, v_maker) where id = p_id;
  insert into public.passport_reviews (passport_id, decision, motif, forced, controles, decided_at)
  values (p_id, 'verifie', nullif(trim(p_motif), ''), p_forcer and v_bloquants is not null, v_controles, now())
  on conflict (passport_id) do update
    set decision = excluded.decision, motif = excluded.motif, forced = excluded.forced,
        controles = excluded.controles, decided_at = excluded.decided_at;

  if p.gtin is null then
    v_suite := 'visible par son lien et son QR code (pas de code-barres)';
  else
    v_gtin13 := case when length(p.gtin) < 13 then lpad(p.gtin, 13, '0') else p.gtin end;
    if exists (select 1 from public.registry_products r where r.gtin in (v_gtin13, '0' || v_gtin13))
       or exists (select 1 from public.products d where d.ean in (p.gtin, v_gtin13)) then
      v_suite := 'attention : le scan du code-barres ' || p.gtin || ' affiche une autre fiche (registre ou démonstration), le passeport reste visible par son lien et son QR code';
    else
      v_suite := 'il apparaît désormais au scan du code-barres ' || p.gtin;
    end if;
  end if;
  if coalesce(p.maker_brand_id, v_maker) is not null then
    select m.name into v_marque from public.maker_brands m where m.id = coalesce(p.maker_brand_id, v_maker);
    v_suite := v_suite || format(' ; relié à la marque %s (note sociale %s)', v_marque,
                                 coalesce(public.maker_social(coalesce(p.maker_brand_id, v_maker)) ->> 'grade', 'non évaluée'));
  end if;
  return 'Passeport ' || p_id || ' vérifié : ' || v_suite;
end;
$$;

create or replace function public.refuser_passeport(p_id text, p_motif text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_controles jsonb;
begin
  if length(coalesce(trim(p_motif), '')) < 3 then
    raise exception 'Indiquez le motif du refus (gardé en privé, utile si la marque revient).';
  end if;
  if not exists (select 1 from public.passports where id = p_id) then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_controles from public.controles_passeport(p_id) x;
  update public.passports set verified = false, maker_brand_id = null where id = p_id;
  insert into public.passport_reviews (passport_id, decision, motif, forced, controles, decided_at)
  values (p_id, 'refuse', trim(p_motif), false, v_controles, now())
  on conflict (passport_id) do update
    set decision = excluded.decision, motif = excluded.motif, forced = excluded.forced,
        controles = excluded.controles, decided_at = excluded.decided_at;
  return 'Passeport ' || p_id || ' refusé : il reste visible par son lien, marqué « déclaré par le fabricant, non vérifié », et n''apparaît pas au scan';
end;
$$;

-- 8. Droits : réservés à l'équipe, sauf passport_social (page publique) -------------------------------------

revoke all on function public.numero_normalise(text) from public, anon, authenticated;
revoke all on function public.domaine_url(text) from public, anon, authenticated;
revoke all on function public.numero_entreprise_info(text) from public, anon, authenticated;
revoke all on function public.marque_du_contact(text, text) from public, anon, authenticated;
revoke all on function public.relier_passeports(bigint) from public, anon, authenticated;
revoke all on function public.controles_preuves_sociales(bigint) from public, anon, authenticated;
revoke all on function public.valider_preuves_sociales(bigint, text, text, text, text) from public, anon, authenticated;
revoke all on function public.refuser_preuves_sociales(bigint, text) from public, anon, authenticated;
