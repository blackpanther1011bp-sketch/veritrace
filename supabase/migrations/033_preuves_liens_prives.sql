-- VeriTrace 033 : contrôle des liens privés dans les preuves sociales des marques (16 décembre 2026).
--
-- Chaque preuve validée affiche sous son critère un lien public vers la page qu'elle cite (site et appli, depuis 017/024).
-- Pour une marque passée par le formulaire, ce lien est celui qu'elle a envoyé : il devient public à la validation.
-- Les contrôles automatiques de la page Équipe signalent désormais deux cas où ce lien pourrait ouvrir un document
-- privé : un fichier partagé (Google Drive ou Docs, Dropbox, WeTransfer, OneDrive, SharePoint, Box, iCloud, MEGA) et
-- un lien signé ou à durée limitée (code d'accès dans l'adresse). La décision reste humaine : rien n'est bloqué.
-- Aucune donnée ne change ; les dépôts et la table des preuves restent fermés aux visiteurs (migration 027).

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
      -- Le lien sera publié tel quel sous le critère : un fichier partagé ou un lien signé peut ouvrir un document privé
      if v_host ~ '(^|\.)(drive\.google\.com|docs\.google\.com|dropbox\.com|dropboxusercontent\.com|wetransfer\.com|we\.tl|onedrive\.live\.com|1drv\.ms|sharepoint\.com|box\.com|icloud\.com|mega\.nz)$' then
        return query select 'attention', u.libelle,
          format('fichier partagé sur %s : il sera public après validation. Vérifier qu''il s''ouvre sans connexion et ne contient rien de privé (noms ou adresses de salariés, contrats, prix) ; sinon demander la page officielle', v_host);
      end if;
      if u.url ~* '[?&](token|access_token|sig|signature|x-amz-[a-z-]+|expires|key|auth)=' then
        return query select 'attention', u.libelle,
          'lien signé ou à durée limitée (code d''accès dans l''adresse) : publié, il ouvrirait un accès privé ou cesserait de marcher ; demander une adresse publique stable';
      end if;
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

-- Même protection qu'en 031 : réservé à l'équipe (page Équipe ou éditeur SQL)
revoke all on function public.controles_preuves_sociales(bigint) from public, anon, authenticated;
