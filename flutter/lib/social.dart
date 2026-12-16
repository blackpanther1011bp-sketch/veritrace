// Note sociale sourcée, méthode v2 (docs/methode-note-sociale.md, retours d'achACT du 16 décembre 2026) : même
// barème que la fonction SQL social_json, pour expliquer la note à l'écran (« 2,5 sur 5 »). Testé dans
// test/social_test.dart.

import 'l10n.dart';
import 'models.dart';
import 'reliability.dart' show monthsAr;

const socialMaxPoints = 5;

/// Les cinq critères notés ; controle et entreprise sont affichés pour information (0 point).
const scoredCriteria = ['usines', 'sous_traitance', 'salaire_vital', 'syndicats', 'accord'];

/// Critères sourcés : tous portent une source (les données de démonstration n'en ont pas).
bool isSourcedChecks(List<SocialCheck> checks) => checks.isNotEmpty && checks.every((c) => c.isSourced);

/// Le critère compte-t-il dans la note ?
bool isScored(SocialCheck check) => scoredCriteria.contains(check.criterion);

/// Points d'un critère : oui 1, partiel 0,5 (pas de partiel pour l'accord), non démontré 0 ; 0 pour l'information.
double socialPoints(SocialCheck check) {
  if (!isScored(check)) return 0;
  if (check.status == 'oui') return 1;
  if (check.status == 'partiel' && check.criterion != 'accord') return 0.5;
  return 0;
}

/// Lettre d'un total sur 5 : A 4,5 à 5 · B 3,5 à 4 · C 2,5 à 3 · D 1,5 à 2 · E 0 à 1.
Grade gradeForPoints(double points) => points >= 4.5
    ? Grade.A
    : points >= 3.5
        ? Grade.B
        : points >= 2.5
            ? Grade.C
            : points >= 1.5
                ? Grade.D
                : Grade.E;

/// Total des cinq critères notés, ou null s'il en manque un (sans exiger de source : données d'exemple).
double? samplePoints(List<SocialCheck> checks) {
  final scored = checks.where(isScored).toList();
  if (scored.map((c) => c.criterion).toSet().length != scoredCriteria.length) return null;
  return scored.fold<double>(0, (sum, c) => sum + socialPoints(c));
}

/// Total et note d'après le barème ; null si les cinq critères n'ont pas tous été vérifiés avec une source.
({double points, Grade grade})? socialScore(List<SocialCheck> checks) {
  if (!isSourcedChecks(checks)) return null;
  final points = samplePoints(checks);
  return points == null ? null : (points: points, grade: gradeForPoints(points));
}

/// « 2,5 », « 4 » : nombre de points avec la virgule décimale.
String formatSocialPoints(double points) =>
    points == points.roundToDouble() ? points.toInt().toString() : points.toString().replaceAll('.', ',');

const _months = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/// « 2022-08 » → « août 2022 » ; « 2025-11-05 » → « 5 novembre 2025 » ; « 2019 » → « 2019 » (mois en arabe
/// dans l'interface arabe).
String? formatPeriod(String? period) {
  if (period == null) return null;
  final m = RegExp(r'^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$').firstMatch(period);
  if (m == null) return null;
  final year = m.group(1)!;
  final month = m.group(2);
  if (month == null) return year;
  final i = int.parse(month) - 1;
  if (i < 0 || i > 11) return year;
  final day = m.group(3);
  final name = (L10n.isArabic ? monthsAr : _months)[i];
  return day == null ? '$name $year' : '${int.parse(day)} $name $year';
}
