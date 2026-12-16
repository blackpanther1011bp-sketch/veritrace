import 'package:flutter_test/flutter_test.dart';
import 'package:veritrace/models.dart';
import 'package:veritrace/social.dart';

SocialCheck _check(String criterion, String status, {bool sourced = true}) => SocialCheck(
      label: criterion,
      criterion: criterion,
      status: status,
      detail: 'détail',
      sourceUrl: sourced ? 'https://exemple.org/preuve' : null,
      sourceTitle: sourced ? 'Preuve' : null,
      checkedAt: sourced ? '2026-12-16' : null,
    );

/// Les cinq critères notés, dans l'ordre : usines, sous-traitance, salaire vital, syndicats, accord.
List<SocialCheck> _five(List<String> statuses, {bool sourced = true}) => [
      for (var i = 0; i < 5; i++) _check(scoredCriteria[i], statuses[i], sourced: sourced),
    ];

void main() {
  test("barème : oui 1 point, partiel 0,5, non démontré 0 ; l'accord n'a pas de partiel", () {
    expect(socialPoints(_check('usines', 'oui')), 1);
    expect(socialPoints(_check('salaire_vital', 'partiel')), 0.5);
    expect(socialPoints(_check('accord', 'partiel')), 0);
    expect(socialPoints(_check('controle', 'oui')), 0);
    expect(socialPoints(_check('entreprise', 'oui')), 0);
  });

  test('lettres : A 4,5 à 5, B 3,5 à 4, C 2,5 à 3, D 1,5 à 2, E 0 à 1', () {
    expect(socialScore(_five(['oui', 'oui', 'oui', 'oui', 'oui'])), (points: 5.0, grade: Grade.A));
    expect(socialScore(_five(['oui', 'oui', 'partiel', 'oui', 'non_demontre'])), (points: 3.5, grade: Grade.B));
    expect(socialScore([..._five(['partiel', 'oui', 'partiel', 'partiel', 'non_demontre']), _check('controle', 'oui')]),
        (points: 2.5, grade: Grade.C));
    expect(socialScore(_five(['partiel', 'non_demontre', 'non_demontre', 'partiel', 'non_demontre'])), (points: 1.0, grade: Grade.E));
  });

  test('pas de source, pas de note', () {
    expect(socialScore([]), isNull);
    expect(socialScore(_five(['oui', 'oui', 'oui', 'oui', 'oui']).sublist(0, 4)), isNull);
    expect(socialScore(_five(['oui', 'oui', 'oui', 'oui', 'oui'], sourced: false)), isNull);
  });

  test("données d'exemple : même barème, sans source", () {
    expect(samplePoints(_five(['partiel', 'partiel', 'non_demontre', 'non_demontre', 'non_demontre'], sourced: false)), 1);
    expect(samplePoints([SocialCheck(label: 'Audit', status: 'oui')]), isNull);
  });

  test('points avec la virgule décimale', () {
    expect(formatSocialPoints(2.5), '2,5');
    expect(formatSocialPoints(4), '4');
  });

  test('lecture JSON des critères sourcés', () {
    final c = SocialCheck.fromJson({
      'criterion': 'usines',
      'label': 'Liste publique des usines',
      'status': 'oui',
      'detail': 'Fournisseurs publiés',
      'source_url': 'https://www.fairwear.org/brands/armedangels/',
      'source_title': 'Fair Wear',
      'source_period': '2026-09',
      'checked_at': '2026-12-16',
    });
    expect(c.isSourced, isTrue);
    expect(c.criterion, 'usines');
    expect(c.sourcePeriod, '2026-09');
    final demo = SocialCheck.fromJson({'label': 'Audit', 'status': 'oui'});
    expect(demo.isSourced, isFalse);
    expect(demo.criterion, isNull);
  });

  test('dates des sources en français', () {
    expect(formatPeriod('2022-08'), 'août 2022');
    expect(formatPeriod('2025-11-05'), '5 novembre 2025');
    expect(formatPeriod('2019'), '2019');
    expect(formatPeriod(null), isNull);
  });
}
