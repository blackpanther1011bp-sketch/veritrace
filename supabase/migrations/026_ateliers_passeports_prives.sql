-- VeriTrace 026 : passeports des ateliers (« Fabriqué pour ») et passeports privés ; questionnaire des ateliers.
--
-- 1. Un atelier qui confectionne pour une marque remplit le passeport en indiquant la marque cliente (client_brand).
--    Le passeport affiche « Fabriqué par <atelier> pour <marque> » ; au scan, la fiche porte le nom de la marque.
--    Les contrôles du code-barres comparent avec la marque cliente ; la note sociale n'est pas celle de l'atelier.
-- 2. Un passeport peut être privé (prive) : il ne s'ouvre que par son lien (passeport_par_lien), n'apparaît jamais au
--    scan, même vérifié, et ne figure plus dans la liste lisible avec la clé publique de l'app. Il devient public :
--    - par l'atelier, avec son lien de gestion secret (empreinte dans passport_contacts.cle_gestion_hash) ;
--    - ou par l'équipe, à sa demande : select public.publier_passeport('id');
-- 3. Questionnaire des ateliers du pilote (#/fabricants/avis-atelier) : table avis_ateliers, lue par l'équipe seulement.

-- 1. Colonnes ------------------------------------------------------------------------------------------------------

alter table public.passports add column if not exists client_brand text
  check (client_brand is null or length(client_brand) between 2 and 120);
alter table public.passports add column if not exists prive boolean not null default false;
comment on column public.passports.client_brand is
  'Marque cliente quand un atelier remplit le passeport pour elle (company = l''atelier). Null : passeport de la marque.';
comment on column public.passports.prive is
  'Passeport privé : visible seulement par son lien (passeport_par_lien), jamais au scan ni dans la liste publique.';

alter table public.passport_contacts add column if not exists cle_gestion_hash text
  check (cle_gestion_hash is null or cle_gestion_hash ~ '^[0-9a-f]{64}$');
comment on column public.passport_contacts.cle_gestion_hash is
  'Empreinte SHA-256 du lien de gestion donné à l''atelier (le lien lui-même n''est jamais enregistré).';

-- 2. Règles d'accès : la liste publique ne montre plus les passeports privés -----------------------------------------

drop policy if exists "Passeports lisibles par tous (page publique)" on public.passports;
drop policy if exists "Passeports publics lisibles par tous" on public.passports;
create policy "Passeports publics lisibles par tous"
  on public.passports for select to anon, authenticated using (not prive);

drop policy if exists "Ateliers publics lisibles par tous" on public.passport_workshops;
drop policy if exists "Ateliers publics des passeports publics" on public.passport_workshops;
create policy "Ateliers publics des passeports publics"
  on public.passport_workshops for select to anon, authenticated
  using (is_public and exists (select 1 from public.passports p where p.id = passport_id and not p.prive));

-- Page d'un passeport, public ou privé, par son lien (l'identifiant de 12 caractères fait office de clé)
create or replace function public.passeport_par_lien(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(p) || jsonb_build_object('workshops', coalesce(
           (select jsonb_agg(jsonb_build_object('stage', w.stage, 'name', w.name) order by w.stage)
              from public.passport_workshops w
             where w.passport_id = p.id and w.is_public), '[]'::jsonb))
    from public.passports p
   where p_id ~ '^[0-9a-f]{12}$' and p.id = p_id
$$;
revoke all on function public.passeport_par_lien(text) from public;
grant execute on function public.passeport_par_lien(text) to anon, authenticated;

-- 3. Scan, contrôles et vérification avec la marque cliente ---------------------------------------------------------

create or replace function public.get_product(p_ean text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb;
  v_gtin text;
  v_id text;
begin
  if p_ean ~ '^L[0-9a-f]{12}$' then
    return public.label_product_json(p_ean);
  end if;
  if p_ean is null or p_ean !~ '^[0-9]{8,14}$' then
    return null;
  end if;
  select to_jsonb(p) || jsonb_build_object('brand', jsonb_build_object(
           'id', b.id, 'name', b.name, 'kind', b.kind, 'country', b.country, 'social_checks', b.social_checks))
    into v
    from public.products p
    join public.brands b on b.id = p.brand_id
   where p.ean = p_ean;
  if v is not null then
    return v;
  end if;

  v_gtin := case when length(p_ean) < 13 then lpad(p_ean, 13, '0') else p_ean end;
  v := public.registry_product_json(v_gtin, p_ean);
  if v is not null then
    return v;
  end if;

  -- passeport vérifié ET public : un passeport privé ne s'ouvre que par son lien
  select p.id into v_id
    from public.passports p
   where p.verified and not p.prive and p.gtin in (p_ean, v_gtin)
   order by p.created_at desc
   limit 1;
  if v_id is not null then
    return public.passport_product_json(v_id, p_ean);
  end if;

  select r.code into v_id
    from public.label_readings r
   where r.status = 'publie' and r.ean in (p_ean, v_gtin)
   order by r.created_at desc
   limit 1;
  if v_id is not null then
    return public.label_product_json(v_id, p_ean);
  end if;
  return null;
end;
$$;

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
  v_marque text;
begin
  select * into p from public.passports where id = p_id;
  if not found then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  select * into c from public.passport_contacts where passport_id = p_id;
  -- marque du vêtement : la marque cliente quand un atelier remplit le passeport pour elle
  v_marque := coalesce(p.client_brand, p.company);

  -- Passeport d'atelier et visibilité
  if p.client_brand is not null then
    return query select 'info', 'Marque cliente',
      format('passeport créé par l''atelier « %s » pour la marque « %s » : demander une preuve de la commande (bon de commande, facture)', p.company, p.client_brand);
  end if;
  if p.prive then
    return query select 'info', 'Visibilité', 'passeport privé : visible seulement par son lien, jamais au scan même vérifié ; le rendre public quand l''atelier le demande';
  end if;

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
      if public.meme_marque(v_txt, v_marque) then
        return query select 'attention', 'Code-barres',
          format('déjà déclaré par %s dans le registre officiel : le scan affichera la fiche du registre, pas ce passeport', v_txt);
      else
        return query select 'bloquant', 'Code-barres',
          format('déjà déclaré par une autre marque (%s) dans le registre officiel : demander une explication à « %s »', v_txt, v_marque);
      end if;
    end if;

    -- autres passeports avec le même code-barres
    for v_id, v_txt, v_date in
      select o.id, coalesce(o.client_brand, o.company), o.created_at from public.passports o
       where o.id <> p.id and o.gtin in (p.gtin, v_gtin13, '0' || v_gtin13)
       order by o.verified desc, o.created_at desc
    loop
      if public.meme_marque(v_txt, v_marque) then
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

  -- note sociale : celle de la marque du contact, sauf pour un passeport d'atelier (le contact est l'atelier,
  -- pas la marque cliente)
  if p.client_brand is null then
    select public.marque_du_contact(c.email, c.company_number) into v_maker
      from public.passport_contacts c where c.passport_id = p_id;
  end if;
  update public.passports set verified = true, maker_brand_id = coalesce(maker_brand_id, v_maker) where id = p_id;
  insert into public.passport_reviews (passport_id, decision, motif, forced, controles, decided_at)
  values (p_id, 'verifie', nullif(trim(p_motif), ''), p_forcer and v_bloquants is not null, v_controles, now())
  on conflict (passport_id) do update
    set decision = excluded.decision, motif = excluded.motif, forced = excluded.forced,
        controles = excluded.controles, decided_at = excluded.decided_at;

  if p.prive then
    v_suite := 'privé : visible seulement par son lien, jamais au scan ; à rendre public à la demande de l''atelier (publier_passeport)';
  elsif p.gtin is null then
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
     and p.client_brand is null
     and public.marque_du_contact(c.email, c.company_number) = p_maker_brand_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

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
           'source_ref', case when p.client_brand is null
                             then 'Passeport numérique déclaré par le fabricant ' || p.company || ' (vérifié par VeriTrace)'
                             else 'Passeport numérique déclaré par l''atelier ' || p.company || ' pour ' || p.client_brand || ' (vérifié par VeriTrace)'
                           end,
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
             'id', 'fabricant', 'name', coalesce(p.client_brand, p.company), 'kind', 'non_classee',
             'country', p.country, 'social_checks', coalesce(s.soc -> 'checks', '[]'::jsonb)))
    from public.passports p
    left join lateral (select public.maker_social(p.maker_brand_id) as soc where p.maker_brand_id is not null) s on true
   where p.id = p_id and p.verified and not p.prive
$$;

-- 4. Publication d'un passeport privé par l'équipe (à la demande de l'atelier qui a perdu son lien de gestion) -------

create or replace function public.publier_passeport(p_id text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  p public.passports;
begin
  select * into p from public.passports where id = p_id for update;
  if not found then
    raise exception 'Passeport % introuvable', p_id;
  end if;
  if not p.prive then
    raise exception 'Passeport % déjà public', p_id;
  end if;
  update public.passports set prive = false where id = p_id;
  return 'Passeport ' || p_id || ' rendu public' ||
         case when not p.verified then ' : il apparaîtra au scan une fois vérifié'
              when p.gtin is null then ' (pas de code-barres : visible par son lien et son QR code)'
              else ' : il apparaît désormais au scan du code-barres ' || p.gtin end;
end;
$$;
revoke all on function public.publier_passeport(text) from public, anon, authenticated;

-- 5. Questionnaire des ateliers ---------------------------------------------------------------------------------------
-- Éditeur SQL :
--   select * from public.avis_ateliers order by created_at desc;
--   select payer, prix_mensuel, count(*) from public.avis_ateliers group by 1, 2 order by 1, 2;

create table if not exists public.avis_ateliers (
  id bigint generated always as identity primary key,
  atelier text not null check (length(atelier) between 2 and 120),
  ville text check (ville is null or length(ville) <= 80),
  email text not null check (length(email) between 6 and 254 and email like '%_@_%._%'),
  -- 1. Pays des clients
  pays_clients text[] not null check (cardinality(pays_clients) between 1 and 7
    and pays_clients <@ array['espagne', 'france', 'italie', 'allemagne', 'royaume_uni', 'autres_europe', 'hors_europe']),
  -- 2. et 3. Données déjà demandées par les clients
  demandes text not null check (demandes in ('souvent', 'parfois', 'jamais')),
  donnees_demandees text[] not null default '{}' check (donnees_demandees <@ array['composition', 'origine', 'impact',
    'audits', 'certifications', 'tracabilite', 'substances', 'aucune']),
  -- 4. et 5. Test de VeriTrace
  teste text not null check (teste in ('passeport_cree', 'regarde', 'pas_encore')),
  correspond text check (correspond is null or correspond in ('oui', 'partiel', 'non')),
  manque text check (manque is null or length(manque) <= 1000),
  -- 6. Audits et certifications de l'atelier
  certifications text[] not null default '{}' check (certifications <@ array['bsci', 'smeta', 'wrap', 'oeko_tex', 'gots',
    'iso14001', 'aucune', 'autre']),
  certification_autre text check (certification_autre is null or length(certification_autre) <= 300),
  -- 7. Volume
  modeles_an text not null check (modeles_an in ('moins_50', '50_200', '200_1000', 'plus_1000')),
  -- 8. Prix
  payer text not null check (payer in ('oui', 'peut_etre', 'non')),
  prix_mensuel text check (prix_mensuel is null or prix_mensuel in ('moins_200', '200_500', '500_1000', 'plus_1000', 'ne_sait_pas')),
  -- 9. Citation
  citation text not null check (citation in ('oui_nom', 'oui_anonyme', 'non')),
  avis text check (avis is null or length(avis) <= 500),
  created_at timestamptz not null default now()
);
comment on table public.avis_ateliers is
  'Réponses des ateliers au questionnaire du pilote (#/fabricants/avis-atelier). Privé : lu par l''équipe seulement.';
alter table public.avis_ateliers enable row level security;
revoke all on public.avis_ateliers from anon, authenticated;
