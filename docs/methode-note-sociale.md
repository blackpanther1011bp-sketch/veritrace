# Note sociale VeriTrace (v2, décembre 2026)

La note sociale mesure ce qu'une marque **rend public et vérifiable** sur la fabrication de ses vêtements. Elle ne
mesure pas directement les conditions de travail dans chaque usine.

La version 2 fait suite à l'appel avec l'association achACT du 16 décembre 2026. Les contrôles par des organismes
volontaires (Fair Wear, Fair Labor Association) et la certification B Corp ne comptent plus dans la note : ces
organismes sont volontaires et financés par les marques, donc pas assez fiables pour fonder une note. Ils restent
affichés pour information, à 0 point. Détail des critères et de leurs sources : document « VeriTrace : critères
fiables pour la note sociale » (16 décembre 2026).

**Règle n° 1 : pas de source, pas de note.** Une marque n'a une note sociale que si VeriTrace a vérifié les cinq
critères ci-dessous, chacun avec une source publique datée. Sinon, la fiche affiche « Note sociale non évaluée » et la
note globale est la **note environnement seule**, libellée comme telle.

## Critères et barème

| Critère | Oui : 1 point | Partiel : 0,5 point | Non démontré : 0 |
| --- | --- | --- | --- |
| **Liste publique des usines** | liste complète au format du [Transparency Pledge](https://cleanclothes.org/transparency/transparency-pledge) (nom, adresse, société mère, type de produits, nombre de travailleurs), datée de moins de 12 mois | liste partielle (champs manquants, sélection, pays seulement) ou de plus de 12 mois | aucune liste |
| **Sous-traitance déclarée** | politique publique sur la sous-traitance **et** liste des sites de transformation (impression, broderie, lavage…) | l'une des deux | rien |
| **Salaire vital** | salaires payés publiés et comparés à une référence nommée (Global Living Wage Coalition, Asia Floor Wage…) | engagement public avec une référence chiffrée et un plan daté | rien, ou seulement « nous respectons le salaire minimum » |
| **Syndicats indépendants dans les usines** | part publiée des usines avec un syndicat indépendant ou une convention collective | politique publique de liberté syndicale et moyen de plainte accessible aux travailleurs | rien |
| **Accord contraignant signé avec des syndicats** | marque signataire d'un accord juridiquement contraignant avec des syndicats, comme l'[Accord international](https://internationalaccord.org/) | — | aucun accord |

Total sur 5 : **A de 4,5 à 5, B de 3,5 à 4, C de 2,5 à 3, D de 1,5 à 2, E de 0 à 1.**

Affichés pour information, à 0 point : **contrôle par un organisme volontaire** (Fair Wear, Fair Labor Association)
et **certification B Corp**.

- « Non démontré » veut dire : VeriTrace n'a trouvé aucune preuve publique à la date de vérification. Ce n'est pas
  une accusation : la note récompense la transparence, et une marque peut envoyer ses preuves pour être réévaluée.
- Chaque critère affiché porte ses points, sa source (lien), la date du document quand elle existe, et la date de
  vérification. L'utilisateur voit ainsi pourquoi une marque a sa lettre.
- Une lecture stricte s'applique : une part d'**employés** couverts par une convention collective n'est pas une part
  d'**usines** (Gildan, critère « syndicats » : partiel).
- Contexte pays (Indice CSI des droits dans le monde) : affichable à côté de la liste des usines, jamais noté, pour ne
  pas pousser les marques à quitter un pays plutôt qu'à améliorer les usines.
- Les preuves sont stockées dans la table `brand_social_evidence` (critères `usines`, `sous_traitance`,
  `salaire_vital`, `syndicats`, `accord`, et `controle`, `entreprise` pour information) ; la note est calculée par la
  fonction commune `social_json` (migration `031_note_sociale_5_criteres.sql`), et à l'identique dans l'application
  (`web/src/lib/social.ts`, `flutter/lib/social.dart`).

## Note globale

Moyenne des rangs environnement et social, arrondie vers la meilleure lettre en cas d'égalité (A et C donnent B ;
A et B donnent A). Sans note sociale, la note globale est la note environnement, et la fiche le dit : « Note
environnement seule : note sociale non évaluée ».

## Sources

| Source | Ce qu'elle établit | Critères |
| --- | --- | --- |
| [Transparency Pledge](https://transparencypledge.org/) (marques alignées) et sites des marques | Liste des usines au format attendu | usines |
| [Open Supply Hub](https://info.opensupplyhub.org/resources/how-to-search) | Usines publiées par marque, type de transformation | usines, sous-traitance |
| Rapports « Brand Performance Check » de [Fair Wear](https://www.fairwear.org/brands-we-work-with) | Politique de sous-traitance, salaire vital, plaintes, liberté syndicale (faits cités avec lien, pas l'adhésion elle-même) | sous-traitance, salaire vital, syndicats |
| [Fashion Checker](https://fashionchecker.org/) (Clean Clothes Campaign, CC BY 4.0) | Engagements et salaires payés, liberté d'association | salaire vital, syndicats |
| [Global Living Wage Coalition](https://globallivingwage.org/) | Références de salaire vital par pays | salaire vital |
| [Accord international](https://internationalaccord.org/) (liste des signataires) | Accord contraignant signé avec IndustriALL et UNI | accord |

## Marques évaluées au 16 décembre 2026

Six marques du registre officiel, réévaluées le 16 décembre 2026 (pages ouvertes ce jour-là) :

| Marque (registre) | Usines | Sous-traitance | Salaire vital | Syndicats | Accord | Total | Note v2 | Note v1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ARMEDANGELS | Partiel | Oui | Partiel | Partiel | Non démontré | 2,5 | C | B |
| ODLO FRANCE | Partiel | Partiel | Partiel | Partiel | Non démontré | 2 | D | B |
| GILDAN ACTIVEWEAR | Partiel | Partiel | Partiel | Partiel | Oui | 3 | C | C |
| NOBODY'S CHILD LIMITED | Partiel | Partiel | Partiel | Partiel | Non démontré | 2 | D | C |
| PICTURE ORGANIC CLOTHING | Partiel | Non démontré | Non démontré | Non démontré | Non démontré | 0,5 | E | C |
| VEJA FAIR TRADE S.A.R.L. | Partiel | Non démontré | Non démontré | Partiel | Non démontré | 1 | E | D |

Aucune de ces marques n'est alignée sur le Transparency Pledge, d'où aucun « oui » pour les usines. Seule Gildan
figure parmi les signataires de l'Accord international (liste du 9 décembre 2026). Les liens exacts sont dans la
migration 031 et s'affichent dans l'application. Les 146 autres marques du registre restent « non évaluées ».

Recoupement Fashion Checker (16 déc. 2026, relu dans un navigateur) : sur les 110 marques suivies, seule Gildan y
figure (salaire vital payé : E, engagement public : oui, plan d'action : non, couverture syndicale publiée : oui,
2 accords contraignants sur 4). Cela confirme ses notes « partiel » (salaire vital, syndicats) et « oui » (accord).
ARMEDANGELS, Odlo, Nobody's Child, Picture et VEJA ne sont pas suivies par Fashion Checker : leurs notes reposent sur
les autres sources citées.

Points à revoir : le fichier des usines de Gildan n'a pas pu être ouvert ; l'adhésion actuelle de Picture à Fair Wear
n'est pas confirmée.

## Marques fabricantes (passeports numériques)

Une marque qui crée des passeports envoie ses preuves depuis l'espace fabricants (`#/fabricants/social`) : le site de
la marque et un lien public par critère (au moins un des cinq critères notés), plus, si elle le souhaite, ses
contrôles volontaires et sa certification B Corp pour information. Rien n'est publié avant la vérification par
l'équipe VeriTrace (page Équipe ou `valider_preuves_sociales`) :

- l'équipe ouvre chaque lien et choisit oui, partiel (sauf pour l'accord) ou non démontré ; un critère sans lien est
  non démontré, avec pour source l'endroit où VeriTrace a cherché (site de la marque, Fashion Checker, liste des
  signataires de l'Accord) ;
- des contrôles l'aident : adresse e-mail au nom du site de la marque, numéro d'entreprise, lien vers la source
  attendue (Accord international, Open Supply Hub, Fashion Checker) ou simple déclaration sur le site de la marque ;
- à la validation, la marque est créée (table privée `maker_brands`) ou retrouvée ; ses preuves remplacent toutes les
  précédentes ;
- la note s'affiche seulement sur les passeports **vérifiés** de la marque.

Même barème que les marques du registre (fonction commune `social_json`).

## Produits de démonstration

Les 50 produits et 8 marques de démonstration sont **fictifs** (marqués « Exemple » dans l'application) : leurs
critères sont des données d'exemple sans source, qui suivent le même barème sur cinq critères. Leurs lettres n'ont pas
changé avec la v2 : Atelier Oued 5 (A), Seconde Vie 4,5 (A), Sable Coton 3,5 (B), Pulse & Co 3 (C), Nova Street
2 (D), Trendo 1,5 (D), Urbanline 1 (E), Flashwear 0 (E).

## Limites

- Recherche manuelle : la marque déclare elle-même sa liste d'usines ; VeriTrace vérifie qu'elle existe, est complète
  et récente, pas qu'elle est exacte. La sous-traitance cachée reste invisible par nature (le passeport créé par
  l'atelier, qui peut déclarer ses propres sous-traitants, permettra de recouper).
- Très peu de marques atteignent 1 point sur le salaire vital (Fashion Checker 2026 : 4 % des grandes marques font
  des progrès concrets).
- L'Accord international couvre surtout la sécurité des bâtiments, et seulement le Bangladesh et le Pakistan.
- Point ouvert : demander à achACT si cette grille lui paraît juste avant de la présenter comme validée.
