-- VeriTrace 027 : moindre privilège pour les rôles publics (clé « anon » embarquée dans l'app, et « authenticated »).
--
-- Constat (test d'intrusion du 3/12/2026) : par défaut Postgres accorde TOUS les droits (SELECT, INSERT, UPDATE,
-- DELETE, TRUNCATE…) aux rôles publics sur chaque table. Jusqu'ici, les écritures interdites n'étaient bloquées que
-- par la RLS (activée sans politique). C'est sûr, mais fragile : une politique permissive ajoutée par erreur plus
-- tard ouvrirait l'écriture. On retire donc les droits au lieu de compter seulement sur la RLS.
--
-- La fonction « outils » se connecte avec SUPABASE_DB_URL (rôle de service) : elle n'est pas concernée par ces
-- retraits et continue de tout écrire. Seuls les accès directs avec la clé publique sont restreints.

-- 1. Tables internes : aucun accès pour les rôles publics (réglages, compteurs, brouillons, pipeline du registre,
--    lectures d'étiquettes, preuves sociales internes, seuils de notation).
revoke all on table
  public.app_settings,
  public.usage_counters,
  public.scoring_state,
  public.product_drafts,
  public.label_readings,
  public.registry_batches,
  public.registry_jobs,
  public.registry_products,
  public.brand_social_evidence,
  public.grade_thresholds
from anon, authenticated;

-- 2. Partout ailleurs : retirer tout droit de modification, suppression, vidage ou structure. Aucun client ne doit
--    jamais modifier une ligne directement : les décisions passent par la fonction « outils » ou les RPC dédiés.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;

-- 3. Formulaires publics : uniquement l'insertion, jamais la lecture. Un visiteur peut envoyer un message de contact,
--    un événement d'usage, un signalement ou un ajout de vêtement, mais ne doit pas pouvoir lire ceux des autres
--    (les messages de contact contiennent des e-mails). La RLS encadre déjà quelles lignes sont insérables.
--    Un passeport, lui, ne peut être créé que par la fonction « outils » : pas d'insertion directe par la clé publique.
revoke select on table
  public.contact_messages,
  public.events,
  public.product_reports,
  public.product_submissions
from anon, authenticated;
grant insert on table
  public.contact_messages,
  public.events,
  public.product_reports,
  public.product_submissions
to anon, authenticated;

-- 4. Verrou pour les tables futures : par défaut, les nouvelles tables ne donnent aucun droit d'écriture au public.
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;
