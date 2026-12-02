-- VeriTrace 023 : vérification assistée des passeports numériques (2 décembre 2026).
--
-- Avant d'apparaître au scan en magasin, un passeport passe par l'équipe VeriTrace. L'appli fait d'abord des
-- contrôles automatiques (code-barres, numéro d'entreprise, e-mail, chaîne de fabrication, poids, doublons), puis une
-- personne décide : vérifier ou refuser. La décision, son motif et les contrôles du moment sont gardés (table privée).
--
-- Depuis l'éditeur SQL de Supabase :
--   select * from public.passeports_a_verifier;                                 -- file d'attente et points à contrôler
--   select * from public.controles_passeport('0123456789ab');                   -- détail des contrôles d'un passeport
--   select public.demande_justificatifs('0123456789ab');                        -- e-mail prêt à envoyer à la marque
--   select public.verifier_passeport('0123456789ab', 'Facture de l''atelier reçue le 3/12');  -- visible au scan
--   select public.refuser_passeport('0123456789ab', 'Marque injoignable');                    -- reste « non vérifié »
-- Un point « bloquant » empêche la vérification ; pour passer outre, une personne l'écrit dans le motif :
--   select public.verifier_passeport('0123456789ab', 'Code du registre : c''est bien la marque, vu par e-mail', true);
--
-- Réservé à l'équipe : ni la vue, ni la table, ni les fonctions ne sont accessibles depuis les apps.

-- 1. Décisions --------------------------------------------------------------------------------------------------

create table if not exists public.passport_reviews (
  passport_id text primary key references public.passports (id) on delete cascade,
  decision text not null check (decision in ('verifie', 'refuse')),
  motif text check (motif is null or length(motif) <= 500),
  forced boolean not null default false,
  controles jsonb not null default '[]'::jsonb,
  decided_at timestamptz not null default now()
);
comment on table public.passport_reviews is
  'Décision de l''équipe VeriTrace sur un passeport (vérifié ou refusé), avec le motif et les contrôles automatiques du moment. Privé.';

alter table public.passport_reviews enable row level security;
-- aucune règle d'accès : ni lecture ni écriture pour les visiteurs (anon, authenticated)
revoke all on public.passport_reviews from anon, authenticated;

-- 2. Outils de comparaison ----------------------------------------------------------------------------------------

-- Nom réduit à ses lettres et chiffres, sans accents ni majuscules : « Le Slip Français » → « leslipfrancais »
create or replace function public.nom_simplifie(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           translate(lower(coalesce(p, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
           '[^a-z0-9]', '', 'g')
$$;

-- Mots distinctifs d'un nom de marque (formes juridiques et mots génériques retirés)
create or replace function public.mots_distinctifs(p text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct w), '{}')
    from regexp_split_to_table(
           translate(lower(coalesce(p, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'),
           '[^a-z0-9]+') as w
   where length(w) >= 3
     and w not in ('sas', 'sasu', 'sarl', 'eurl', 'sci', 'ltd', 'limited', 'gmbh', 'srl', 'spa', 'inc', 'llc', 'cie',
                   'the', 'les', 'des', 'and', 'group', 'groupe', 'company', 'paris', 'france', 'maroc', 'textile',
                   'textiles', 'fashion', 'mode', 'clothing', 'wear', 'apparel', 'collection', 'officiel', 'official')
$$;

-- Deux noms désignent-ils la même marque ? (un mot distinctif commun, ou l'un contient l'autre)
create or replace function public.meme_marque(a text, b text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.nom_simplifie(a) <> '' and public.nom_simplifie(b) <> ''
     and (public.nom_simplifie(a) = public.nom_simplifie(b)
          or (length(public.nom_simplifie(a)) >= 4 and position(public.nom_simplifie(a) in public.nom_simplifie(b)) > 0)
          or (length(public.nom_simplifie(b)) >= 4 and position(public.nom_simplifie(b) in public.nom_simplifie(a)) > 0)
          or public.mots_distinctifs(a) && public.mots_distinctifs(b))
$$;

-- Clé de Luhn (SIREN, SIRET)
create or replace function public.cle_luhn_valide(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '^[0-9]+$'
     and (select sum(case when (length(p) - i) % 2 = 1
                          then case when d * 2 > 9 then d * 2 - 9 else d * 2 end
                          else d end) % 10 = 0
            from (select i, substr(p, i, 1)::int as d from generate_series(1, length(p)) as i) t)
$$;

-- Organisation GS1 qui a attribué le préfixe d'un code-barres (pays où la marque a pris ses codes, pas pays de fabrication)
create or replace function public.gs1_origine(p_gtin13 text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_gtin13 is null or p_gtin13 !~ '^[0-9]{13}$' then null
    when left(p_gtin13, 3) between '020' and '029' or left(p_gtin13, 3) between '040' and '059'
      or left(p_gtin13, 3) between '200' and '299' or left(p_gtin13, 3) between '980' and '999' then 'réservé'
    when left(p_gtin13, 3) in ('977', '978', '979') then 'livre ou presse'
    when left(p_gtin13, 3) between '000' and '019' or left(p_gtin13, 3) between '030' and '039'
      or left(p_gtin13, 3) between '060' and '139' then 'États-Unis ou Canada'
    when left(p_gtin13, 3) between '300' and '379' then 'France'
    when left(p_gtin13, 3) between '400' and '440' then 'Allemagne'
    when left(p_gtin13, 3) between '450' and '459' or left(p_gtin13, 3) between '490' and '499' then 'Japon'
    when left(p_gtin13, 3) between '500' and '509' then 'Royaume-Uni'
    when left(p_gtin13, 3) between '540' and '549' then 'Belgique ou Luxembourg'
    when left(p_gtin13, 3) = '560' then 'Portugal'
    when left(p_gtin13, 3) = '611' then 'Maroc'
    when left(p_gtin13, 3) = '613' then 'Algérie'
    when left(p_gtin13, 3) = '619' then 'Tunisie'
    when left(p_gtin13, 3) between '690' and '699' then 'Chine'
    when left(p_gtin13, 3) between '760' and '769' then 'Suisse'
    when left(p_gtin13, 3) between '800' and '839' then 'Italie'
    when left(p_gtin13, 3) between '840' and '849' then 'Espagne'
    when left(p_gtin13, 3) in ('868', '869') then 'Turquie'
    when left(p_gtin13, 3) between '870' and '879' then 'Pays-Bas'
    when left(p_gtin13, 3) = '885' then 'Thaïlande'
    when left(p_gtin13, 3) = '890' then 'Inde'
    when left(p_gtin13, 3) = '893' then 'Viêt Nam'
    when left(p_gtin13, 3) = '899' then 'Indonésie'
    else 'autre pays'
  end
$$;

-- Messageries grand public : une adresse chez elles ne prouve pas que l'on parle au nom de la marque
create or replace function public.messagerie_personnelle(p_domain text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(coalesce(p_domain, '')) ~ ('^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|'
         'web|orange|wanadoo|free|sfr|laposte|bbox|proton|protonmail|pm|menara|yandex|mail|zoho|tutanota|qq|163)\.')
$$;

-- 3. Contrôles automatiques ---------------------------------------------------------------------------------------
-- Niveaux : bloquant (empêche la vérification), attention (à contrôler par une personne), info, ok.

create or replace function public.controles_passeport(p_id text)
returns table (niveau text, controle text, detail text)
language plpgsql
stable
set search_path = ''
as $$
declare
  p public.passports;
  c public.passport_contacts;
  v_gtin13 text;
  v_domain text;
  v_num text;
  v_ref numeric;
  v_n int;
  v_txt text;
  v_date timestamptz;
  v_id text;
begin
  select * into p from public.passports where id = p_id;
  if not found then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  select * into c from public.passport_contacts where passport_id = p_id;

  -- Contact de la marque
  if c.passport_id is null then
    return query select 'attention', 'Contact', 'aucun e-mail enregistré (passeport créé avant le 1er décembre 2026) : retrouver la marque autrement (site, réseaux)';
  else
    v_domain := lower(split_part(c.email, '@', 2));
    if public.messagerie_personnelle(v_domain) then
      return query select 'attention', 'Contact',
        format('adresse de messagerie personnelle (%s) : demander une adresse au nom de la marque ou un lien vers son site', v_domain);
    elsif public.meme_marque(regexp_replace(v_domain, '(\.(co|com|org|net|ac|gov))?\.[a-z]{2,}$', ''), p.company) then
      return query select 'ok', 'Contact', format('domaine %s cohérent avec le nom de la marque', v_domain);
    else
      return query select 'info', 'Contact', format('domaine %s sans lien évident avec « %s » : vérifier sur le site de la marque', v_domain, p.company);
    end if;
  end if;

  -- Numéro d'entreprise
  v_num := upper(regexp_replace(coalesce(c.company_number, ''), '[\s.\-/]', '', 'g'));
  if v_num = '' then
    return query select 'attention', 'Numéro d''entreprise', 'aucun numéro : le demander (SIREN ou TVA en France, ICE au Maroc…)';
  elsif v_num ~ '^FR[0-9A-Z]{2}[0-9]{9}$' then
    if substr(v_num, 3, 2) ~ '^[0-9]{2}$'
       and substr(v_num, 3, 2)::int = (12 + 3 * (substr(v_num, 5, 9)::bigint % 97)) % 97 then
      return query select 'ok', 'Numéro d''entreprise',
        format('TVA française valide : https://annuaire-entreprises.data.gouv.fr/entreprise/%s', substr(v_num, 5, 9));
    else
      return query select 'bloquant', 'Numéro d''entreprise', format('TVA française %s invalide (clé de contrôle fausse)', v_num);
    end if;
  elsif v_num ~ '^[0-9]{9}$' or v_num ~ '^[0-9]{14}$' then
    if public.cle_luhn_valide(v_num) then
      return query select 'ok', 'Numéro d''entreprise',
        format('%s français valide : https://annuaire-entreprises.data.gouv.fr/entreprise/%s',
               case when length(v_num) = 9 then 'SIREN' else 'SIRET' end, left(v_num, 9));
    else
      return query select 'attention', 'Numéro d''entreprise',
        format('%s : ce n''est pas un SIREN ou un SIRET français valide (clé de contrôle) ; à contrôler à la main', v_num);
    end if;
  elsif v_num ~ '^[0-9]{15}$' then
    return query select 'info', 'Numéro d''entreprise',
      format('format ICE marocain (15 chiffres) : contrôler l''entreprise sur le registre du commerce (OMPIC) : %s', v_num);
  elsif v_num ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z]{8,12}$' then
    return query select 'info', 'Numéro d''entreprise',
      format('numéro de TVA européen %s : le contrôler sur VIES (https://ec.europa.eu/taxation_customs/vies/)', v_num);
  else
    return query select 'attention', 'Numéro d''entreprise', format('format %s non reconnu : contrôle à la main', c.company_number);
  end if;

  -- Code-barres
  if p.gtin is null then
    return query select 'info', 'Code-barres', 'pas de code-barres : le passeport reste visible par son lien et son QR code, jamais au scan en magasin';
  else
    v_gtin13 := case when length(p.gtin) < 13 then lpad(p.gtin, 13, '0') when length(p.gtin) = 14 and left(p.gtin, 1) = '0' then substr(p.gtin, 2) else p.gtin end;
    v_txt := case when length(p.gtin) = 8 then null when length(p.gtin) = 14 and left(p.gtin, 1) <> '0' then null
                  else public.gs1_origine(v_gtin13) end;
    if length(p.gtin) = 8 then
      return query select 'info', 'Code-barres', format('%s : code court à 8 chiffres (petits articles), demander une photo de l''étiquette', p.gtin);
    elsif length(p.gtin) = 14 and left(p.gtin, 1) <> '0' then
      return query select 'attention', 'Code-barres', format('%s : code de carton ou de lot (14 chiffres), pas celui de l''article vendu en magasin', p.gtin);
    elsif v_txt = 'réservé' then
      return query select 'attention', 'Code-barres', format('%s : préfixe GS1 réservé à un usage interne (magasin, test), ce n''est pas un code mondial', p.gtin);
    elsif v_txt = 'livre ou presse' then
      return query select 'bloquant', 'Code-barres', format('%s : code de livre ou de presse, pas de vêtement', p.gtin);
    elsif v_txt is not null then
      return query select 'info', 'Code-barres', format('préfixe attribué par GS1 (%s) : pays où la marque a pris ses codes', v_txt);
    end if;

    -- déjà dans le catalogue de démonstration VeriTrace
    if exists (select 1 from public.products d where d.ean in (p.gtin, v_gtin13)) then
      return query select 'bloquant', 'Code-barres', 'code d''un produit de démonstration VeriTrace : le scan affiche ce produit, jamais le passeport';
    end if;

    -- déjà dans le registre officiel (le scan affiche la fiche du registre en priorité)
    select b.name into v_txt
      from public.registry_products r join public.registry_brands b on b.id = r.brand_id
     where r.gtin in (v_gtin13, '0' || v_gtin13)
     limit 1;
    if v_txt is not null then
      if public.meme_marque(v_txt, p.company) then
        return query select 'attention', 'Code-barres',
          format('déjà déclaré par %s dans le registre officiel : le scan affichera la fiche du registre, pas ce passeport', v_txt);
      else
        return query select 'bloquant', 'Code-barres',
          format('déjà déclaré par une autre marque (%s) dans le registre officiel : demander une explication à « %s »', v_txt, p.company);
      end if;
    end if;

    -- autres passeports avec le même code-barres
    for v_id, v_txt, v_date in
      select o.id, o.company, o.created_at from public.passports o
       where o.id <> p.id and o.gtin in (p.gtin, v_gtin13, '0' || v_gtin13)
       order by o.verified desc, o.created_at desc
    loop
      if public.meme_marque(v_txt, p.company) then
        return query select 'info', 'Code-barres', format('même code-barres que le passeport %s (%s) : nouvelle version ? le plus récent vérifié s''affiche au scan', v_id, v_txt);
      elsif exists (select 1 from public.passports o where o.id = v_id and o.verified) then
        return query select 'bloquant', 'Code-barres', format('code-barres déjà vérifié pour une autre marque (%s, passeport %s)', v_txt, v_id);
      else
        return query select 'attention', 'Code-barres', format('même code-barres que le passeport %s d''une autre marque (%s), non vérifié', v_id, v_txt);
      end if;
    end loop;
  end if;

  -- Marque déjà vérifiée (même numéro d'entreprise, ou même domaine d'e-mail professionnel)
  select o.id, r.decided_at into v_id, v_date
    from public.passports o
    join public.passport_contacts oc on oc.passport_id = o.id
    left join public.passport_reviews r on r.passport_id = o.id
   where o.verified and o.id <> p.id and c.passport_id is not null
     and ((v_num <> '' and upper(regexp_replace(coalesce(oc.company_number, ''), '[\s.\-/]', '', 'g')) = v_num)
          or (not public.messagerie_personnelle(v_domain) and lower(split_part(oc.email, '@', 2)) = v_domain))
   order by r.decided_at desc nulls last
   limit 1;
  if v_id is not null then
    return query select 'ok', 'Marque', format('marque déjà vérifiée (passeport %s%s)', v_id, coalesce(', le ' || to_char(v_date, 'DD/MM/YYYY'), ''));
  end if;

  -- Chaîne de fabrication
  v_txt := concat_ws(', ',
             case when p.country_spinning is null then 'filature' end,
             case when p.country_fabric is null then 'tissage ou tricotage' end,
             case when p.country_dyeing is null then 'teinture' end);
  if v_txt <> '' then
    return query select 'attention', 'Chaîne de fabrication', format('pays inconnu pour : %s (valeurs par défaut d''Ecobalyse, moins favorables)', v_txt);
  else
    return query select 'ok', 'Chaîne de fabrication', 'pays connu pour chaque étape';
  end if;
  if p.air_transport_ratio is null then
    return query select 'info', 'Chaîne de fabrication', 'part de transport en avion non communiquée';
  end if;

  -- Ateliers (noms privés par défaut)
  select count(*), count(*) filter (where is_public) into v_n, v_ref from public.passport_workshops where passport_id = p.id;
  if v_n = 0 then
    return query select 'attention', 'Ateliers', 'aucun atelier nommé : demander au moins l''atelier de confection et une preuve (facture, bon de commande)';
  else
    return query select 'ok', 'Ateliers', format('%s atelier(s) nommé(s), dont %s public(s) : demander une preuve pour l''atelier de confection', v_n, v_ref::int);
  end if;

  -- Poids : comparé au poids type d'Ecobalyse pour ce type de vêtement
  v_ref := public.eco_ref_mass(p.eco_product);
  if v_ref is not null then
    if p.mass_kg < v_ref * 0.35 or p.mass_kg > v_ref * 3 then
      return query select 'attention', 'Poids',
        format('%s g, inhabituel pour ce type de vêtement (poids type : %s g) : faute de frappe ?', round(p.mass_kg * 1000), round(v_ref * 1000));
    else
      return query select 'ok', 'Poids', format('%s g, plausible (poids type : %s g)', round(p.mass_kg * 1000), round(v_ref * 1000));
    end if;
  end if;

  -- Note et fiabilité du calcul
  if p.env_grade = 'A' then
    return query select 'info', 'Note', 'note A : demander les certificats des matières (GOTS, GRS, OEKO-TEX…) avant de vérifier';
  end if;
  if p.confidence = 'faible' then
    return query select 'attention', 'Fiabilité', 'fiabilité faible du calcul : trop d''informations manquantes';
  end if;

  -- Envois en série depuis la même adresse
  if c.passport_id is not null then
    select count(*) into v_n
      from public.passport_contacts oc join public.passports o on o.id = oc.passport_id
     where oc.email = c.email and o.created_at > p.created_at - interval '1 day' and o.created_at <= p.created_at;
    if v_n >= 20 then
      return query select 'attention', 'Envois', format('%s passeports envoyés en 24 h depuis la même adresse : vérifier qu''il ne s''agit pas d''abus', v_n);
    end if;
  end if;
end;
$$;

comment on function public.controles_passeport(text) is
  'Contrôles automatiques d''un passeport avant vérification : bloquant, attention, info, ok. Réservé à l''équipe.';

-- 4. File d'attente -----------------------------------------------------------------------------------------------

create or replace view public.passeports_a_verifier
with (security_invoker = true) as
select p.id,
       p.created_at as cree_le,
       p.company as marque,
       p.product_name as produit,
       p.gtin as code_barres,
       c.email as contact,
       c.company_number as numero_entreprise,
       k.bloquants,
       k.a_controler,
       k.resume,
       'https://veritrace-wine.vercel.app/passeport/' || p.id as page
  from public.passports p
  left join public.passport_contacts c on c.passport_id = p.id
  left join public.passport_reviews r on r.passport_id = p.id
  cross join lateral (
    select count(*) filter (where x.niveau = 'bloquant')::int as bloquants,
           count(*) filter (where x.niveau = 'attention')::int as a_controler,
           string_agg(upper(x.niveau) || ' ' || x.controle || ' : ' || x.detail, ' | '
                      order by case x.niveau when 'bloquant' then 0 else 1 end)
             filter (where x.niveau in ('bloquant', 'attention')) as resume
      from public.controles_passeport(p.id) x
  ) k
 where not p.verified
   and r.passport_id is null
 order by p.created_at;

revoke all on public.passeports_a_verifier from anon, authenticated;
comment on view public.passeports_a_verifier is
  'Passeports en attente de vérification, avec les points à contrôler. Décider : select public.verifier_passeport(''id'', ''motif''); ou select public.refuser_passeport(''id'', ''motif''); (éditeur SQL)';

-- 5. Décision humaine ---------------------------------------------------------------------------------------------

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

  update public.passports set verified = true where id = p_id;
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
  update public.passports set verified = false where id = p_id;
  insert into public.passport_reviews (passport_id, decision, motif, forced, controles, decided_at)
  values (p_id, 'refuse', trim(p_motif), false, v_controles, now())
  on conflict (passport_id) do update
    set decision = excluded.decision, motif = excluded.motif, forced = excluded.forced,
        controles = excluded.controles, decided_at = excluded.decided_at;
  return 'Passeport ' || p_id || ' refusé : il reste visible par son lien, marqué « déclaré par le fabricant, non vérifié », et n''apparaît pas au scan';
end;
$$;

-- 6. E-mail de demande de justificatifs ---------------------------------------------------------------------------

create or replace function public.demande_justificatifs(p_id text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  p public.passports;
  v_demandes text[] := '{}';
  x record;
begin
  select * into p from public.passports where id = p_id;
  if not found then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  for x in select * from public.controles_passeport(p_id) loop
    if x.controle = 'Numéro d''entreprise' and x.niveau in ('attention', 'bloquant') then
      v_demandes := array_append(v_demandes, 'votre numéro d''entreprise (SIREN ou numéro de TVA en France, ICE au Maroc…)');
    elsif x.controle = 'Contact' and x.niveau = 'attention' then
      v_demandes := array_append(v_demandes, 'une adresse e-mail au nom de votre marque, ou la page de votre site où figure votre adresse de contact');
    elsif x.controle = 'Ateliers' and x.niveau = 'attention' then
      v_demandes := array_append(v_demandes, 'le nom de l''atelier de confection et une preuve (facture ou bon de commande récent) ; il restera privé si vous le souhaitez');
    elsif x.controle = 'Chaîne de fabrication' and x.niveau = 'attention' then
      v_demandes := array_append(v_demandes, ('si vous les connaissez, les pays manquants (' || trim(substring(x.detail from 'pour : ([^(]+)')) || ') : votre note peut s''améliorer'));
    elsif x.controle = 'Note' then
      v_demandes := array_append(v_demandes, 'les certificats des matières annoncées (GOTS, GRS, OEKO-TEX…), avec leur numéro');
    elsif x.controle = 'Code-barres' and x.niveau in ('attention', 'bloquant') and x.detail like '%registre officiel%' then
      v_demandes := array_append(v_demandes, 'une explication : ce code-barres est déjà déclaré dans le registre officiel de l''affichage environnemental');
    elsif x.controle = 'Code-barres' and x.niveau in ('attention', 'bloquant') then
      v_demandes := array_append(v_demandes, 'la confirmation du code-barres imprimé sur l''étiquette (une photo suffit)');
    elsif x.controle = 'Poids' and x.niveau = 'attention' then
      v_demandes := array_append(v_demandes, ('la confirmation du poids du vêtement (' || round(p.mass_kg * 1000) || ' g indiqués)'));
    end if;
  end loop;
  v_demandes := array_append(v_demandes, 'une preuve que ce produit vous appartient (page produit sur votre site, ou facture)');

  return format(E'Objet : Vérification de votre passeport numérique VeriTrace (%s)\n\n'
                'Bonjour,\n\n'
                'Merci d''avoir créé le passeport numérique de « %s » sur VeriTrace : %s\n\n'
                'Avant qu''il apparaisse quand un client scanne le code-barres en magasin, nous le vérifions. Pourriez-vous nous envoyer, en réponse à cet e-mail :\n%s\n\n'
                'Ces éléments restent privés : ils servent uniquement à la vérification et ne sont jamais publiés.\n\n'
                'Bien cordialement,\n'
                'L''équipe VeriTrace',
                p.product_name, p.product_name,
                'https://veritrace-wine.vercel.app/passeport/' || p.id,
                (select string_agg('- ' || t.d, E'\n' order by t.o)
                   from (select u.d, min(u.o) as o from unnest(v_demandes) with ordinality as u(d, o) group by u.d) t));
end;
$$;

-- 7. Droits : réservés à l'équipe (éditeur SQL) ---------------------------------------------------------------------

revoke all on function public.controles_passeport(text) from public, anon, authenticated;
revoke all on function public.verifier_passeport(text, text, boolean) from public, anon, authenticated;
revoke all on function public.refuser_passeport(text, text) from public, anon, authenticated;
revoke all on function public.demande_justificatifs(text) from public, anon, authenticated;
revoke all on function public.nom_simplifie(text) from public, anon, authenticated;
revoke all on function public.mots_distinctifs(text) from public, anon, authenticated;
revoke all on function public.meme_marque(text, text) from public, anon, authenticated;
revoke all on function public.cle_luhn_valide(text) from public, anon, authenticated;
revoke all on function public.gs1_origine(text) from public, anon, authenticated;
revoke all on function public.messagerie_personnelle(text) from public, anon, authenticated;
