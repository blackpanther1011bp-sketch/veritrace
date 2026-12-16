// Les notes s'écrivent en majuscules, comme dans la base et l'interface.
// ignore_for_file: constant_identifier_names
enum Grade { A, B, C, D, E }

Grade gradeFrom(String value) => Grade.values.firstWhere((g) => g.name == value);

class BreakdownItem {
  final String label;
  final String level; // faible | moyen | fort
  final String detail;
  final int share;

  BreakdownItem({required this.label, required this.level, required this.detail, required this.share});

  factory BreakdownItem.fromJson(Map<String, dynamic> j) => BreakdownItem(
        label: j['label'] as String,
        level: j['level'] as String,
        detail: j['detail'] as String,
        share: (j['share'] as num).toInt(),
      );
}

class SocialCheck {
  final String label;
  final String status; // oui | partiel | non | non_communique | non_demontre
  // Note sociale v2 : usines | sous_traitance | salaire_vital | syndicats | accord (notés), controle | entreprise
  // (affichés pour information, 0 point) ; absent des très anciennes données
  final String? criterion;
  // Note sociale sourcée (marques du registre évaluées par VeriTrace) ; absents des données de démonstration
  final String? detail;
  final String? sourceUrl;
  final String? sourceTitle;
  final String? sourcePeriod; // « 2025 », « 2025-11 » ou « 2025-11-05 »
  final String? checkedAt; // AAAA-MM-JJ

  SocialCheck({
    required this.label,
    required this.status,
    this.criterion,
    this.detail,
    this.sourceUrl,
    this.sourceTitle,
    this.sourcePeriod,
    this.checkedAt,
  });

  bool get isSourced => sourceUrl != null && sourceUrl!.startsWith('https://');

  factory SocialCheck.fromJson(Map<String, dynamic> j) => SocialCheck(
        label: j['label'] as String,
        status: j['status'] as String,
        criterion: j['criterion'] as String?,
        detail: j['detail'] as String?,
        sourceUrl: j['source_url'] as String?,
        sourceTitle: j['source_title'] as String?,
        sourcePeriod: j['source_period'] as String?,
        checkedAt: j['checked_at'] as String?,
      );
}

class Brand {
  final String id;
  final String name;
  final String kind; // fast_fashion | responsable | seconde_main | non_classee
  final String country;
  final List<SocialCheck> socialChecks;

  Brand({required this.id, required this.name, required this.kind, required this.country, required this.socialChecks});

  factory Brand.fromJson(Map<String, dynamic> j) => Brand(
        id: j['id'] as String,
        name: j['name'] as String,
        kind: j['kind'] as String,
        country: j['country'] as String,
        socialChecks: (j['social_checks'] as List).map((e) => SocialCheck.fromJson(e as Map<String, dynamic>)).toList(),
      );
}

class Product {
  final String ean;
  final String name;
  final String category;
  final String originCountry;
  final String composition;
  final String transport;
  final Grade carbonGrade;
  final Grade? socialGrade; // null : marque pas encore évaluée (registre officiel)
  final Grade globalGrade;
  final List<BreakdownItem> carbonBreakdown;
  final bool isSample;
  final Brand brand;

  // Provenance et calcul Ecobalyse (absents des produits de démonstration)
  final String dataSource; // demo | marque | etiquette | estimation | registre
  final String? confidence; // haute | moyenne | faible
  final String? sourceRef;
  final String? sourceDate;
  final Grade? envGrade;
  final double? ecoCost;
  final double? climateKg;
  final String? ecoWebUrl;
  final List<String> assumptions;
  final String? scoredAt;
  final String? reference; // référence interne de la marque (registre officiel)
  final String? labelCode; // étiquette lue : code public L…
  final String? passportId; // passeport numérique du fabricant

  Product({
    required this.ean,
    required this.name,
    required this.category,
    required this.originCountry,
    required this.composition,
    required this.transport,
    required this.carbonGrade,
    required this.socialGrade,
    required this.globalGrade,
    required this.carbonBreakdown,
    required this.isSample,
    required this.brand,
    this.dataSource = 'demo',
    this.confidence,
    this.sourceRef,
    this.sourceDate,
    this.envGrade,
    this.ecoCost,
    this.climateKg,
    this.ecoWebUrl,
    this.assumptions = const [],
    this.scoredAt,
    this.reference,
    this.labelCode,
    this.passportId,
  });

  factory Product.fromJson(Map<String, dynamic> j) => Product(
        ean: j['ean'] as String,
        name: j['name'] as String,
        category: j['category'] as String,
        originCountry: j['origin_country'] as String,
        composition: j['composition'] as String,
        transport: j['transport'] as String,
        carbonGrade: gradeFrom(j['carbon_grade'] as String),
        socialGrade: j['social_grade'] == null ? null : gradeFrom(j['social_grade'] as String),
        globalGrade: gradeFrom(j['global_grade'] as String),
        carbonBreakdown:
            (j['carbon_breakdown'] as List).map((e) => BreakdownItem.fromJson(e as Map<String, dynamic>)).toList(),
        isSample: j['is_sample'] as bool? ?? true,
        brand: Brand.fromJson(j['brand'] as Map<String, dynamic>),
        dataSource: j['data_source'] as String? ?? 'demo',
        confidence: j['confidence'] as String?,
        sourceRef: j['source_ref'] as String?,
        sourceDate: j['source_date'] as String?,
        envGrade: j['env_grade'] == null ? null : gradeFrom(j['env_grade'] as String),
        ecoCost: (j['eco_cost'] as num?)?.toDouble(),
        climateKg: (j['climate_kg'] as num?)?.toDouble(),
        ecoWebUrl: j['eco_web_url'] as String?,
        assumptions: ((j['assumptions'] as List?) ?? const []).map((e) => e.toString()).toList(),
        scoredAt: j['scored_at'] as String?,
        reference: j['reference'] as String?,
        labelCode: j['label_code'] as String?,
        passportId: j['passport_id'] as String?,
      );

  bool get isDemo => dataSource == 'demo';

  bool get isRegistry => dataSource == 'registre';

  /// Vêtement sans code-barres, noté à partir de la photo de son étiquette
  bool get hasNoBarcode => ean.startsWith('L');

  bool get isBadGrade => globalGrade == Grade.D || globalGrade == Grade.E;
}
