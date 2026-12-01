-- Contact de la marque qui crée un passeport numérique (1er décembre 2026).
--
-- Pour vérifier un passeport avant qu'il apparaisse au scan en magasin, l'équipe VeriTrace doit pouvoir joindre la
-- marque (demander un certificat GOTS, une facture d'atelier…) et contrôler qu'elle existe (numéro d'entreprise :
-- SIREN en France, ICE au Maroc…). Ces informations sont PRIVÉES : table à part, sans aucune règle de lecture pour le
-- public ; seule la fonction « outils » (rôle service) les écrit, et seule l'équipe VeriTrace les lit.
-- Supprimées avec le passeport (on delete cascade).

create table if not exists public.passport_contacts (
  passport_id text primary key references public.passports (id) on delete cascade,
  email text not null check (length(email) between 6 and 254 and email like '%_@_%._%'),
  company_number text check (company_number is null or length(company_number) between 2 and 40),
  created_at timestamptz not null default now()
);
comment on table public.passport_contacts is
  'Contact de la marque pour la vérification du passeport (e-mail, numéro d''entreprise). Privé : jamais lisible par le public.';

alter table public.passport_contacts enable row level security;
-- aucune règle d'accès : ni lecture ni écriture pour les visiteurs (anon, authenticated)
revoke all on public.passport_contacts from anon, authenticated;
