-- VeriTrace 025 : questionnaire des marques testeuses (pilote de l'espace fabricants, décembre 2026).
--
-- Les marques qui testent l'espace fabricants répondent à 10 questions dans l'appli (#/fabricants/avis). Les réponses
-- sont privées : seule l'équipe les lit (page Équipe ou éditeur SQL). Un avis n'est cité qu'avec l'accord donné dans
-- la question 10 (citation : oui_nom, oui_anonyme ou non).
--
-- Éditeur SQL :
--   select * from public.avis_marques order by created_at desc;
--   select payer, prix_mensuel, count(*) from public.avis_marques group by 1, 2 order by 1, 2;

create table if not exists public.avis_marques (
  id bigint generated always as identity primary key,
  -- 1. Qui répond
  company text not null check (length(company) between 2 and 120),
  role text check (role is null or length(role) <= 120),
  email text not null check (length(email) between 6 and 254 and email like '%_@_%._%'),
  references_saison text not null check (references_saison in ('moins_20', '20_100', '100_500', 'plus_500')),
  -- 2. Affichage environnemental et passeport numérique
  affichage text not null check (affichage in ('deja', 'prepare', 'attend', 'pas_prevu')),
  -- 3. Ce qui a été testé
  teste text[] not null check (cardinality(teste) between 1 and 5
                               and teste <@ array['passeport', 'qr', 'scan', 'etiquette', 'demo']),
  -- 4. La note
  note_juste text not null check (note_juste in ('oui', 'partiel', 'non')),
  note_remarque text check (note_remarque is null or length(note_remarque) <= 1000),
  -- 5. Le formulaire du passeport
  temps_formulaire text not null check (temps_formulaire in ('moins_10', '10_30', 'plus_30', 'pas_rempli')),
  infos_manquantes text[] not null default '{}'
    check (infos_manquantes <@ array['poids', 'filature', 'tissage', 'teinture', 'avion', 'prix', 'modeles', 'aucune']),
  -- 6. Ateliers privés
  ateliers_prives text not null check (ateliers_prives in ('indispensable', 'utile', 'sans_importance')),
  ateliers_condition text check (ateliers_condition is null or length(ateliers_condition) <= 500),
  -- 7. Ce qui manque ou bloque
  blocages text check (blocages is null or length(blocages) <= 1000),
  -- 8. Après le pilote
  payer text not null check (payer in ('oui', 'peut_etre', 'non')),
  prix_mensuel text check (prix_mensuel is null or prix_mensuel in ('moins_20', '20_50', '50_100', 'plus_100', 'ne_sait_pas')),
  fonctions text[] not null default '{}'
    check (fonctions <@ array['import', 'mise_a_jour', 'statistiques', 'note_sociale', 'export']),
  fonction_autre text check (fonction_autre is null or length(fonction_autre) <= 300),
  -- 9. Recommandation
  recommander text not null check (recommander in ('oui', 'peut_etre', 'non')),
  recommander_pourquoi text check (recommander_pourquoi is null or length(recommander_pourquoi) <= 500),
  -- 10. Citation dans la présentation finale du projet
  citation text not null check (citation in ('oui_nom', 'oui_anonyme', 'non')),
  avis text check (avis is null or length(avis) <= 500),
  created_at timestamptz not null default now()
);
comment on table public.avis_marques is
  'Réponses au questionnaire des marques testeuses (pilote de l''espace fabricants). Privé : e-mail jamais publié.';
alter table public.avis_marques enable row level security;
revoke all on public.avis_marques from anon, authenticated;
