# Lecture d'étiquette et passeport numérique

## 1. Lire l'étiquette d'un vêtement (grand public)

Pour un vêtement absent de la base (ou sans code-barres), l'utilisateur photographie l'**étiquette cousue**
(composition, « Made in ») et choisit le type de vêtement.

1. Le **texte est lu sur l'appareil**, gratuitement :
   - version web : modèles PP-OCRv4 (PaddleOCR, licence Apache 2.0) exécutés par ONNX Runtime, servis par le site
     lui-même (`web/src/ocr-modeles/`, `web/src/lib/ocrLignes.worker.ts`). Alphabet latin **et chinois**. Secours pour
     les téléphones trop anciens (iOS avant 16.4) : Tesseract, alphabet latin seulement (`web/src/lib/labelReader.ts`) ;
   - app Android : ML Kit de Google, intégré à l'app (alphabet latin seulement : le chinois n'y est pas encore lu).
2. La fonction Supabase `outils` (action `lire_etiquette`) en tire la composition et le pays, dans les langues
   courantes des étiquettes (français, anglais, espagnol, italien, allemand, portugais, turc, arabe…),
   puis calcule la note avec Ecobalyse. Le **chinois** est traduit avant l'envoi, sur l'appareil
   (`web/src/lib/labelChinese.ts` : fibres de la norme GB/T 4146.1, 面料 tissu principal, 里料 doublure, 产地 origine).
3. Avec un code-barres, le résultat est **publié aussitôt, marqué « non vérifié »** : la personne suivante
   qui scanne ce vêtement voit la note. Sans code-barres, il reste accessible par son code `L…`.

Le poids et les pays de tissage et de teinture ne figurent pas sur l'étiquette : Ecobalyse applique ses valeurs
par défaut, ce qui est affiché dans les hypothèses du calcul (fiabilité « moyenne » ou « faible »).

### Modération

- Retirer une lecture erronée : table `label_readings`, colonne `status` → `masque`.
- La photo est gardée dans le dépôt `etiquettes` (dossier `lectures/`), visible seulement par l'équipe.
- Réglages (table `app_settings`) :
  - `etiquette_publication_auto` : `false` pour ne plus rien publier automatiquement ;
  - `etiquette_par_appareil_par_jour` : lectures par connexion et par jour (anti-abus, 40 par défaut).

### Lecture par IA (facultative, désactivée par défaut)

Si un jour la lecture sur l'appareil ne suffit pas, une IA de vision peut prendre le relais : ajouter le secret
`ANTHROPIC_API_KEY` (Edge Functions → Secrets). Plafond journalier : `etiquette_ia_par_jour` (300 par défaut).
Sans ce secret, rien n'est appelé et rien n'est payé.

## 2. Espace fabricants et passeport numérique (B2B)

Page web `/#/fabricants` : une usine décrit un produit (composition, poids, pays de filature, tissage, teinture,
confection, transport). VeriTrace calcule le coût environnemental avec Ecobalyse et crée une page publique
`/#/passeport/<id>` :

- chaîne de fabrication, coût par étape du cycle de vie, méthode et hypothèses ;
- **QR code** à imprimer, au format **GS1 Digital Link** quand le produit a un code-barres
  (`https://…/01/<GTIN>?passeport=<id>`), le format prévu pour les passeports numériques européens ;
- export des données (JSON) et impression en PDF.

Le format officiel européen pour les vêtements (règlement ESPR, attendu vers 2027-2028) n'est pas encore publié :
la page l'indique.

### Vérification

Un passeport est visible par son lien dès sa création, marqué « Déclaré par le fabricant, non vérifié ». Il
n'apparaît dans l'app grand public (quand on scanne son code-barres) qu'après vérification par l'équipe VeriTrace
(migration 023). Plafond : `passeports_par_jour` (200 par défaut).

La vérification est assistée : l'appli fait les contrôles, une personne décide. L'équipe décide depuis la **page
Équipe** du site (`#/equipe`, en français, utilisable sur téléphone) ou depuis l'éditeur SQL de Supabase ; aucune de
ces fonctions n'est accessible au public.

Page Équipe (migration 024, fonction `outils`, action `equipe`) :

- accès par un code, le secret `EQUIPE_CODE` de la fonction `outils` (16 caractères au moins ; sans lui, la page
  reste fermée). Le code peut être gardé sur l'appareil (« Rester connecté »). 10 essais faux par jour et par
  connexion, 50 au total : au-delà, la page se ferme jusqu'au lendemain ;
- pour chaque passeport en attente : contact, numéro d'entreprise, chaîne, ateliers (même privés), contrôles
  automatiques, marque à laquelle il sera relié (et sa note sociale), boutons « Demander des justificatifs » (texte
  prêt à copier ou à ouvrir dans la messagerie), « Vérifier » et « Refuser » ;
- les dépôts de preuves sociales (voir `docs/methode-note-sociale.md`), et les dernières décisions ;
- alerte par e-mail à chaque nouveau passeport ou dépôt, si les secrets `RESEND_API_KEY` (compte Resend gratuit) et
  `EQUIPE_EMAIL` sont créés ; sans eux, rien n'est envoyé.

Éditeur SQL :

```sql
select * from public.passeports_a_verifier;                     -- file d'attente, points bloquants et à contrôler
select * from public.controles_passeport('<id>');               -- détail des contrôles d'un passeport
select public.demande_justificatifs('<id>');                    -- e-mail prêt à envoyer à la marque
select public.verifier_passeport('<id>', 'Facture reçue le 3/12');    -- visible au scan
select public.refuser_passeport('<id>', 'Marque injoignable');        -- reste « non vérifié »
```

Contrôles automatiques (niveaux : bloquant, attention, info, ok) :

- **Contact** : adresse de messagerie personnelle (Gmail, Hotmail…) ; domaine de l'e-mail sans lien avec le nom
  de la marque ; passeport créé avant le 1er décembre 2026, donc sans contact.
- **Numéro d'entreprise** : SIREN et SIRET contrôlés par leur clé (lien vers l'annuaire des entreprises), TVA
  française contrôlée par sa clé (fausse = bloquant), ICE marocain (15 chiffres, à contrôler sur l'OMPIC), autres
  TVA européennes (à contrôler sur VIES), numéro absent ou de format inconnu.
- **Code-barres** : pays GS1 du préfixe (pays où la marque a pris ses codes, pas pays de fabrication) ; préfixe
  réservé à un usage interne ; code de carton à 14 chiffres ; code déjà dans le registre officiel (autre marque =
  bloquant ; même marque = le scan affichera la fiche du registre) ; code d'un produit de démonstration
  (bloquant) ; même code qu'un passeport déjà vérifié d'une autre marque (bloquant).
- **Marque déjà vérifiée** : même numéro d'entreprise ou même domaine d'e-mail professionnel qu'un passeport vérifié.
- **Chaîne de fabrication** : pays inconnus (filature, tissage, teinture) ; part d'avion non communiquée.
- **Ateliers** : aucun atelier nommé (les noms restent privés par défaut).
- **Poids** : hors de 0,35 à 3 fois le poids type d'Ecobalyse pour ce vêtement (faute de frappe probable).
- **Note A** : demander les certificats des matières. **Fiabilité faible** du calcul.
- **Envois** : 20 passeports ou plus en 24 h depuis la même adresse.

Un point bloquant empêche la vérification. Pour passer outre (par exemple, la marque a expliqué pourquoi son code
est au registre sous un autre nom), relancer avec `p_forcer => true` et la raison dans le motif (10 caractères au
moins) : `select public.verifier_passeport('<id>', 'Fabrique pour X, confirmé par e-mail', true);`

Chaque décision est gardée dans `passport_reviews` (privée) : vérifié ou refusé, motif, passage outre, et les
contrôles du moment. Un refus n'est jamais affiché publiquement : le passeport reste « non vérifié » et sort de la
file d'attente ; si la marque revient avec ses preuves, `verifier_passeport` reste possible. `verifier_passeport`
dit aussi ce qui se passera au scan : sans code-barres, le passeport reste accessible par son lien et son QR code ;
si le code est au registre officiel ou dans les produits de démonstration, c'est cette fiche qui s'affiche au scan.

## 3. Lecture des QR codes

Le scanner de l'app lit aussi les QR codes : un QR GS1 Digital Link (`…/01/<GTIN>`) ouvre la fiche du vêtement,
un QR de passeport VeriTrace ouvre la page du passeport.

## 4. Mise en ligne

- Site web (Vercel), relié à GitHub (dossier racine `web`) : chaque envoi sur `main` met le site en ligne. Un
  plugin Vite (`scripts/copy-ocr.mjs`) copie le lecteur de secours (Tesseract) et son modèle de langue dans `dist/ocr`,
  que Vercel lance `vite build` ou `npm run build`.
- Fonction serveur `outils` : déployée avec la vérification JWT désactivée (les apps l'appellent avec la clé
  publique). Les abus sont limités par les quotas de `app_settings`.
- App Android : le workflow ajoute des règles R8 pour ML Kit (modules chinois, japonais, coréen et devanagari
  non inclus) ; sans elles, la compilation de l'APK échoue.
