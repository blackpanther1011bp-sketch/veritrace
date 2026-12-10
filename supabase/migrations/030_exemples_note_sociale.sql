-- Exemples (marques fictives) : la note sociale suit la méthode v1 (docs/methode-note-sociale.md).
--
-- Les huit marques d'exemple affichaient encore quatre anciens critères (audit social, salaire vital, liste des usines,
-- travail forcé). Elles passent aux trois preuves de la note sociale sourcée, présentées aux partenaires :
--   usines publiées (oui 2, partiel 1) · contrôle indépendant des usines (oui 2, partiel 1) · certification B Corp (oui 1).
-- Les statuts reprennent les anciennes valeurs de chaque marque et redonnent exactement sa note sociale actuelle
-- (A 5 points, B 4, C 3, D 2, E 0 ou 1) : aucune note ne change. Données fictives, toujours sans source.

update public.brands b
   set social_checks = v.checks
  from (values
    ('urbanline', '[{"label":"Liste des usines publiée","status":"partiel"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('trendo', '[{"label":"Liste des usines publiée","status":"partiel"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"partiel"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('nova-street', '[{"label":"Liste des usines publiée","status":"oui"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('flashwear', '[{"label":"Liste des usines publiée","status":"non_demontre"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"non_demontre"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('pulse-co', '[{"label":"Liste des usines publiée","status":"partiel"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"oui"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('atelier-oued', '[{"label":"Liste des usines publiée","status":"oui"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"oui"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"oui"}]'::jsonb),
    ('sable-coton', '[{"label":"Liste des usines publiée","status":"oui"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"oui"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"non_demontre"}]'::jsonb),
    ('seconde-vie', '[{"label":"Liste des usines publiée","status":"oui"},{"label":"Contrôle indépendant des usines (Fair Wear, Fair Labor Association)","status":"oui"},{"label":"Certification sociale de l''entreprise (B Corp)","status":"oui"}]'::jsonb)
  ) as v(id, checks)
 where b.id = v.id;
