-- Ateliers de la chaîne de fabrication, déclarés par le fabricant dans son passeport numérique.
--
-- Les marques hésitent à publier le nom de leurs ateliers (crainte que la concurrence les démarche). Le nom d'un
-- atelier est donc facultatif et PRIVÉ PAR DÉFAUT : il sert à l'équipe VeriTrace pour vérifier le passeport, et
-- n'apparaît sur la page publique que si le fabricant a coché « Afficher publiquement » (is_public).
--
-- Table à part (et non colonnes de public.passports, lisible par tous) : la règle d'accès ne laisse lire que les
-- ateliers publics. Les écritures passent par la fonction « outils » (rôle service), jamais par le site.

create table if not exists public.passport_workshops (
  passport_id text not null references public.passports (id) on delete cascade,
  stage text not null check (stage in ('filature', 'tissage', 'teinture', 'confection')),
  name text not null check (length(name) between 2 and 120),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (passport_id, stage)
);
comment on table public.passport_workshops is
  'Ateliers déclarés par le fabricant (un par étape au plus). Privés par défaut : seuls ceux marqués is_public sont lisibles par tous ; les autres ne servent qu''à la vérification par VeriTrace.';

alter table public.passport_workshops enable row level security;

drop policy if exists "Ateliers publics lisibles par tous" on public.passport_workshops;
create policy "Ateliers publics lisibles par tous"
  on public.passport_workshops for select to anon, authenticated using (is_public);

-- aucune écriture depuis le site : seule la fonction « outils » (rôle service) enregistre les ateliers
revoke insert, update, delete, truncate on public.passport_workshops from anon, authenticated;
