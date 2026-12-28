import type { Lang } from "./i18n";

// Textes fixes écrits en français dans la base (étapes du calcul, matières, transport) et leur traduction.
// Chargé avec toute langue autre que le français. Un texte absent d'ici s'affiche en français, tel qu'il est dans la base.

type Etrangere = Exclude<Lang, "fr">;
const ORDRE: readonly Etrangere[] = ["en", "es", "de", "pt", "it", "ar", "tr", "zh"];

const TEXTES: Readonly<Record<string, readonly [string, string, string, string, string, string, string, string]>> = {
  // Grandes étapes du calcul
  "Matière première": ["Raw materials", "Materias primas", "Rohstoffe", "Matérias-primas", "Materie prime", "المواد الأولية", "Ham madde", "原材料"],
  Fabrication: ["Manufacturing", "Fabricación", "Herstellung", "Fabrico", "Produzione", "التصنيع", "Üretim", "生产"],
  "Teinture et finitions": ["Dyeing and finishing", "Teñido y acabados", "Färben und Veredeln", "Tingimento e acabamentos", "Tintura e finiture", "الصباغة والتشطيب", "Boyama ve terbiye", "染色与后整理"],
  Transport: ["Transport", "Transporte", "Transport", "Transporte", "Trasporto", "النقل", "Taşıma", "运输"],
  "Utilisation et fin de vie": ["Use and end of life", "Uso y fin de vida", "Nutzung und Lebensende", "Utilização e fim de vida", "Uso e fine vita", "الاستعمال ونهاية العمر", "Kullanım ve ömür sonu", "使用与废弃"],
  "Production des fibres": ["Fibre production", "Producción de las fibras", "Faserproduktion", "Produção das fibras", "Produzione delle fibre", "إنتاج الألياف", "Lif üretimi", "纤维生产"],
  "Filature, tissage ou tricot, confection, accessoires": ["Spinning, weaving or knitting, assembly, trims", "Hilatura, tejido o punto, confección, accesorios", "Spinnen, Weben oder Stricken, Nähen, Zubehör", "Fiação, tecelagem ou malha, confeção, acessórios", "Filatura, tessitura o maglia, confezione, accessori", "الغزل والنسج أو الحياكة والخياطة واللوازم", "İplik, dokuma veya örme, dikim, aksesuar", "纺纱、机织或针织、缝制、辅料"],
  "Filature, tissage ou tricot, confection": ["Spinning, weaving or knitting, assembly", "Hilatura, tejido o punto, confección", "Spinnen, Weben oder Stricken, Nähen", "Fiação, tecelagem ou malha, confeção", "Filatura, tessitura o maglia, confezione", "الغزل والنسج أو الحياكة والخياطة", "İplik, dokuma veya örme, dikim", "纺纱、机织或针织、缝制"],
  "Teinture, impression et apprêts": ["Dyeing, printing and finishing", "Teñido, estampación y aprestos", "Färben, Drucken und Ausrüsten", "Tingimento, estampagem e acabamentos", "Tintura, stampa e finissaggio", "الصباغة والطباعة والتجهيز", "Boyama, baskı ve apre", "染色、印花与整理"],
  "Transports entre les étapes et distribution": ["Transport between stages and distribution", "Transporte entre etapas y distribución", "Transporte zwischen den Stufen und Vertrieb", "Transporte entre etapas e distribuição", "Trasporti tra le fasi e distribuzione", "النقل بين المراحل والتوزيع", "Aşamalar arası taşıma ve dağıtım", "各环节间运输与配送"],
  "Lavages, séchage, repassage, fin de vie": ["Washing, drying, ironing, end of life", "Lavado, secado, planchado, fin de vida", "Waschen, Trocknen, Bügeln, Lebensende", "Lavagem, secagem, engomagem, fim de vida", "Lavaggi, asciugatura, stiratura, fine vita", "الغسل والتجفيف والكي ونهاية العمر", "Yıkama, kurutma, ütüleme, ömür sonu", "洗涤、烘干、熨烫、废弃"],
  // Étapes d'un passeport (Ecobalyse)
  "Matières premières": ["Raw materials", "Materias primas", "Rohstoffe", "Matérias-primas", "Materie prime", "المواد الأولية", "Ham maddeler", "原材料"],
  Filature: ["Spinning", "Hilatura", "Spinnen", "Fiação", "Filatura", "الغزل", "İplik eğirme", "纺纱"],
  "Tissage & Tricotage": ["Weaving and knitting", "Tejido y punto", "Weben und Stricken", "Tecelagem e malha", "Tessitura e maglia", "النسج والحياكة", "Dokuma ve örme", "机织与针织"],
  Tissage: ["Weaving", "Tejido", "Weben", "Tecelagem", "Tessitura", "النسج", "Dokuma", "机织"],
  Tricotage: ["Knitting", "Punto", "Stricken", "Malha", "Maglia", "الحياكة", "Örme", "针织"],
  Ennoblissement: ["Dyeing and finishing", "Teñido y acabados", "Veredelung", "Tingimento e acabamentos", "Nobilitazione", "الصباغة والتجهيز", "Terbiye", "染整"],
  Confection: ["Assembly", "Confección", "Nähen", "Confeção", "Confezione", "الخياطة", "Dikim", "缝制"],
  Distribution: ["Distribution", "Distribución", "Vertrieb", "Distribuição", "Distribuzione", "التوزيع", "Dağıtım", "配送"],
  Utilisation: ["Use", "Uso", "Nutzung", "Utilização", "Uso", "الاستعمال", "Kullanım", "使用"],
  "Fin de vie": ["End of life", "Fin de vida", "Lebensende", "Fim de vida", "Fine vita", "نهاية العمر", "Ömür sonu", "废弃"],
  "Transports (toutes étapes)": ["Transport (all stages)", "Transporte (todas las etapas)", "Transporte (alle Stufen)", "Transporte (todas as etapas)", "Trasporti (tutte le fasi)", "النقل (كل المراحل)", "Taşıma (tüm aşamalar)", "运输（所有环节）"],
  // Passeport d'exemple (lib/passeportExemple.ts)
  "Pull en coton bio": ["Organic cotton jumper", "Jersey de algodón orgánico", "Pullover aus Bio-Baumwolle", "Camisola de algodão biológico", "Maglione in cotone biologico", "كنزة من القطن العضوي", "Organik pamuklu kazak", "有机棉毛衣"],
  // Informations absentes
  "Non publié": ["Not published", "No publicado", "Nicht veröffentlicht", "Não publicado", "Non pubblicato", "غير منشور", "Yayımlanmadı", "未公布"],
  "Non publiée par le registre": ["Not published by the registry", "No publicada por el registro", "Vom Register nicht veröffentlicht", "Não publicada pelo registo", "Non pubblicata dal registro", "لا ينشرها السجل", "Kayıtta yayımlanmıyor", "登记中未公布"],
  "Non indiqué": ["Not stated", "No indicado", "Nicht angegeben", "Não indicado", "Non indicato", "غير مذكور", "Belirtilmedi", "未注明"],
  "Non communiqué": ["Not disclosed", "No comunicado", "Nicht mitgeteilt", "Não comunicado", "Non comunicato", "غير معلن", "Açıklanmadı", "未公布"],
  // Transport
  Camion: ["Truck", "Camión", "Lkw", "Camião", "Camion", "شاحنة", "Kamyon", "卡车"],
  Local: ["Local", "Local", "Lokal", "Local", "Locale", "محلي", "Yerel", "本地"],
  "Bateau, puis camion": ["Ship, then truck", "Barco y luego camión", "Schiff, dann Lkw", "Navio, depois camião", "Nave, poi camion", "سفينة ثم شاحنة", "Gemi, ardından kamyon", "海运，再转卡车"],
  "Avion, puis camion": ["Plane, then truck", "Avión y luego camión", "Flugzeug, dann Lkw", "Avião, depois camião", "Aereo, poi camion", "طائرة ثم شاحنة", "Uçak, ardından kamyon", "空运，再转卡车"],
  // Matières (noms de lib/labelLive.ts et du serveur)
  coton: ["cotton", "algodón", "Baumwolle", "algodão", "cotone", "قطن", "pamuk", "棉"],
  "coton bio": ["organic cotton", "algodón orgánico", "Bio-Baumwolle", "algodão biológico", "cotone biologico", "قطن عضوي", "organik pamuk", "有机棉"],
  "coton biologique": ["organic cotton", "algodón orgánico", "Bio-Baumwolle", "algodão biológico", "cotone biologico", "قطن عضوي", "organik pamuk", "有机棉"],
  "coton recyclé": ["recycled cotton", "algodón reciclado", "recycelte Baumwolle", "algodão reciclado", "cotone riciclato", "قطن معاد تدويره", "geri dönüştürülmüş pamuk", "再生棉"],
  polyester: ["polyester", "poliéster", "Polyester", "poliéster", "poliestere", "بوليستر", "polyester", "聚酯纤维"],
  "polyester recyclé": ["recycled polyester", "poliéster reciclado", "recyceltes Polyester", "poliéster reciclado", "poliestere riciclato", "بوليستر معاد تدويره", "geri dönüştürülmüş polyester", "再生聚酯纤维"],
  élasthanne: ["elastane", "elastano", "Elasthan", "elastano", "elastan", "إيلاستين", "elastan", "氨纶"],
  viscose: ["viscose", "viscosa", "Viskose", "viscose", "viscosa", "فيسكوز", "viskon", "粘胶纤维"],
  modal: ["modal", "modal", "Modal", "modal", "modal", "مودال", "modal", "莫代尔"],
  lin: ["linen", "lino", "Leinen", "linho", "lino", "كتان", "keten", "亚麻"],
  laine: ["wool", "lana", "Wolle", "lã", "lana", "صوف", "yün", "羊毛"],
  "laine recyclée": ["recycled wool", "lana reciclada", "recycelte Wolle", "lã reciclada", "lana riciclata", "صوف معاد تدويره", "geri dönüştürülmüş yün", "再生羊毛"],
  acrylique: ["acrylic", "acrílico", "Acryl", "acrílico", "acrilico", "أكريليك", "akrilik", "腈纶"],
  polyamide: ["polyamide", "poliamida", "Polyamid", "poliamida", "poliammide", "بولي أميد", "poliamid", "聚酰胺纤维"],
  "polyamide recyclé": ["recycled polyamide", "poliamida reciclada", "recyceltes Polyamid", "poliamida reciclada", "poliammide riciclata", "بولي أميد معاد تدويره", "geri dönüştürülmüş poliamid", "再生聚酰胺纤维"],
  chanvre: ["hemp", "cáñamo", "Hanf", "cânhamo", "canapa", "قنب", "kenevir", "大麻纤维"],
  jute: ["jute", "yute", "Jute", "juta", "iuta", "جوت", "jüt", "黄麻"],
  polypropylène: ["polypropylene", "polipropileno", "Polypropylen", "polipropileno", "polipropilene", "بولي بروبيلين", "polipropilen", "聚丙烯纤维"],
};

export function donnees(lang: Etrangere): Record<string, string> {
  const i = ORDRE.indexOf(lang);
  return Object.fromEntries(Object.entries(TEXTES).map(([fr, mots]) => [fr, mots[i]]));
}
