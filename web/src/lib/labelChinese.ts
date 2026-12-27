// Étiquettes en chinois (simplifié ou traditionnel) : matières, parties du vêtement, pays de fabrication.
// Noms des fibres : norme chinoise GB/T 4146.1, et noms courants des étiquettes. Le chinois n'a pas d'espaces : on
// découpe le texte signe par signe, puis on associe chaque pourcentage à sa matière.
// Aucune dépendance : testé avec Node (labelChinese.test.ts).

/** 纶 (« fibre »), et les signes proches que le lecteur met parfois à sa place */
const LUN = "[纶綸伦倫论論沦淪轮輪]";
const FIBRE = "(?:[纤纖织鐵铁]?[维維]|[纤纖])?";

/** Matière → nom compris par le serveur. L'ordre compte : le nom le plus précis d'abord. */
const MATERIALS: [RegExp, string][] = [
  [new RegExp(`^聚氨[酯脂]弹?[性力]?${FIBRE}`), "elastane"],
  [new RegExp(`^(?:氨${LUN}|弹[性力][纤纖]?[维維]?|彈[性力][纤纖]?[维維]?|莱卡|萊卡)`), "elastane"],
  [new RegExp(`^聚丙烯[腈睛晴]${FIBRE}`), "acrylic"],
  [new RegExp(`^(?:[腈睛晴情]${LUN}|亚克力)`), "acrylic"],
  [new RegExp(`^(?:聚丙烯${FIBRE}|丙${LUN})`), "polypropylene"],
  [new RegExp(`^(?:聚酰[胺氨]${FIBRE}|[锦錦]${LUN}|棉[纶綸]|尼[龙龍])`), "polyamide"], // 棉纶 n'existe pas : 锦纶 mal lu
  [new RegExp(`^(?:聚[酯脂醋]${FIBRE}|[涤滌]${LUN}|[涤滌](?!棉))`), "polyester"],
  [new RegExp(`^(?:[粘黏][胶膠]?${FIBRE}|人造?棉|人造丝|再生纤维素${FIBRE})`), "viscose"],
  [new RegExp(`^(?:莫代[尔爾]|莱[赛塞]尔|萊賽爾|天[丝絲])${FIBRE}`), "modal"],
  [/^(?:桑?[蚕蠶][丝絲]|真[丝絲])/, "silk"],
  [new RegExp(`^(?:二|三)?醋[酯酸脂]${FIBRE}`), "acetate"],
  [/^(?:山?羊[绒絨]|[开開]司米)/, "cashmere"],
  [/^(?:羊[驼駝]毛|[马馬]海毛|兔毛)/, "mohair"],
  [/^(?:美丽诺|美利奴|[绵綿]|羔)?羊毛/, "wool"],
  [/^[亚亞]麻/, "linen"],
  [/^(?:大麻|[汉漢]麻)/, "hemp"],
  [/^[黄黃]麻/, "jute"],
  [/^(?:有机|有機)棉/, "organic cotton"],
  [/^(?:[牛羊猪豬][皮革]+|真皮)/, "leather"],
  [/^(?:[纯純全精梳长長绒絨]*)棉(?!衣|服|[裤褲])/, "cotton"],
];
/** Garnissages et mélanges dont le nom contient « 棉 » sans être du coton. */
const NOT_COTTON = /^(?:珍珠|[喷噴][胶膠]|仿?[丝絲]|太空|[涤滌]|pp ?)棉/;
const RECYCLED = /^(?:循环|循環|环保|環保)?(?:再生|回收)/;
const CAN_BE_RECYCLED = new Set(["cotton", "polyester", "wool", "polyamide"]);

/** Tissu principal, et parties dont la composition ne compte pas pour la note. */
const MAIN = /^(?:面料|面布|面層|面层|主料|主面料|大身|衣身|外层|外層|身料)/;
const OTHER =
  /^(?:里料|裡料|里布|裡布|[衬襯夹夾][里裡]|内里|內裡|填充[物料]?|填料|充[绒絨]|含[绒絨]|[绒絨]子|胆料|罗纹|羅紋|袋布|配料|辅料|輔料|拼料|拼接|花边|花邊|[绣繡]花|帽[里裡毛]|袖里|[领領]|缩水|縮水|尺寸|偏差|允差|湿度)/;

export type Token = { kind: "material"; name: string; chinese: boolean; at: number } | { kind: "number"; signs: string; at: number } | { kind: "main" | "other" | "unknown"; at: number };

const HAN = /\p{Script=Han}/u;

/** Mots des étiquettes qui ne sont ni une matière ni une partie : devant un pourcentage, ils n'annoncent rien. */
const PLAIN = /^(?:[纤纖][维維]成[分份]|成[分份]|含量|含|材[质質料]|[质質]地|品名|[约約]|[为為]|和|及|其他|其它)/;

export function isChinese(text: string): boolean {
  return HAN.test(text);
}

/** Mots en alphabet latin d'une étiquette bilingue : matière, tissu principal ou doublure. */
export type LatinWords = (phrase: string) => { material: string } | "main" | "other" | null;

/** Texte → suite de matières, de pourcentages et de parties du vêtement. */
export function tokensOf(raw: string, latin: LatinWords): Token[] {
  // signes pleine largeur (％ ： ５) ramenés aux signes courants ; espaces entre deux signes chinois retirés
  const text = raw.normalize("NFKC").toLowerCase().replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu, "");
  const out: Token[] = [];
  let unknown = false; // du chinois non compris depuis le dernier repère, sur la même ligne
  const push = (t: Token) => {
    out.push(t);
    unknown = false;
  };
  for (let i = 0; i < text.length; ) {
    const rest = text.slice(i);
    const number = /^([\doqgsbzli$!]{1,4}(?:[.,]\d{1,2})?)\s*%/.exec(rest);
    if (number && !/[\d.,]/.test(text[i - 1] ?? "")) {
      if (unknown) out.push({ kind: "unknown", at: i });
      push({ kind: "number", signs: number[1], at: i });
      i += number[0].length;
      continue;
    }
    const filling = NOT_COTTON.exec(rest);
    if (filling) {
      unknown = true;
      i += filling[0].length;
      continue;
    }
    if (HAN.test(text[i])) {
      const part = MAIN.exec(rest) ?? null;
      const other = part ? null : OTHER.exec(rest);
      if (part || other) {
        push({ kind: part ? "main" : "other", at: i });
        i += (part ?? other)![0].length;
        continue;
      }
      const recycled = RECYCLED.exec(rest)?.[0].length ?? 0;
      const from = rest.slice(recycled);
      const found = MATERIALS.map(([re, name]) => ({ name, length: re.exec(rest)?.[0].length ?? 0 })).find((m) => m.length > 0);
      const again = recycled ? MATERIALS.map(([re, name]) => ({ name, length: re.exec(from)?.[0].length ?? 0 })).find((m) => m.length > 0) : undefined;
      if (found) {
        push({ kind: "material", name: found.name, chinese: true, at: i });
        i += found.length;
      } else if (again) {
        push({ kind: "material", name: CAN_BE_RECYCLED.has(again.name) ? `recycled ${again.name}` : again.name, chinese: true, at: i });
        i += recycled + again.length;
      } else {
        const plain = PLAIN.exec(rest);
        if (!plain) unknown = true;
        i += plain ? plain[0].length : 1;
      }
      continue;
    }
    const word = /^[a-z][a-z ]*/.exec(rest);
    if (word) {
      const known = latin(word[0]);
      if (known === "main" || known === "other") push({ kind: known, at: i });
      else if (known) push({ kind: "material", name: known.material, chinese: false, at: i });
      i += word[0].length;
      continue;
    }
    if (text[i] === "\n") unknown = false;
    i++;
  }
  return out;
}

export interface Group {
  main: boolean;
  /** chaque pourcentage a sa matière, et rien d'inconnu ne s'est glissé entre eux */
  whole: boolean;
  /** « 棉95% » : la matière d'abord ; ces paires restent sûres même quand le groupe est incomplet */
  nameFirst: boolean;
  pairs: NamedNumber[];
}

export interface NamedNumber {
  name: string;
  signs: string;
  at: number;
}

/**
 * Groupes « matière + pourcentage » d'une même partie du vêtement. Deux sens d'écriture (« 棉95% » ou « 95%棉 ») : le
 * premier repère du groupe décide, puis chaque pourcentage doit avoir sa matière. Un groupe où quelque chose manque
 * (matière inconnue, chiffre perdu) est marqué `whole: false` : la note ne s'appuie jamais dessus.
 */
export function chineseGroups(tokens: readonly Token[]): Group[] {
  const groups: Group[] = [];
  let main = true;
  let run: Token[] = [];
  const close = () => {
    // même matière écrite deux fois de suite (« 棉 COTTON ») : une seule
    let list = run.filter((t, i) => !(t.kind === "material" && run[i - 1]?.kind === "material" && (run[i - 1] as { name: string }).name === t.name));
    run = [];
    while (list.length > 0) {
      const first = list.find((t) => t.kind !== "unknown");
      if (!first) return;
      const nameFirst = first.kind === "material";
      const pairs: NamedNumber[] = [];
      let whole = !(list[0].kind === "unknown" && list.filter((t) => t.kind === "number").length > 1);
      let sum = 0;
      let i = 0;
      for (; i < list.length && sum < 100; i++) {
        const t = list[i];
        if (t.kind === "unknown") {
          if (i > 0) whole = false;
          continue;
        }
        const next = list[i + 1];
        const number = nameFirst ? next : t;
        const material = nameFirst ? t : next;
        if (material?.kind === "material" && number?.kind === "number") {
          pairs.push({ name: material.name, signs: number.signs, at: t.at });
          sum += Number(number.signs.replace(",", ".")) || 0;
          i++;
        } else if (t.kind === "number" || pairs.length > 0) {
          // pourcentage sans matière, ou matière sans pourcentage au milieu du groupe
          whole = false;
        }
      }
      if (pairs.length > 0) groups.push({ main, whole, nameFirst, pairs });
      list = list.slice(i);
    }
  };
  for (const t of tokens) {
    if (t.kind === "main" || t.kind === "other") {
      close();
      main = t.kind === "main";
    } else run.push(t);
  }
  close();
  return groups;
}

const COUNTRIES: [RegExp, string][] = [
  [/^(?:孟加拉)/, "bangladesh"],
  [/^(?:越南)/, "vietnam"],
  [/^(?:柬埔寨)/, "cambodia"],
  [/^(?:印度尼西亚|印度尼西亞|印尼)/, "indonesia"],
  [/^(?:印度)/, "india"],
  [/^(?:巴基斯坦)/, "pakistan"],
  [/^(?:土耳其)/, "turkey"],
  [/^(?:缅甸|緬甸)/, "myanmar"],
  [/^(?:斯里兰卡|斯里蘭卡)/, "sri lanka"],
  [/^(?:泰国|泰國)/, "thailand"],
  [/^(?:摩洛哥)/, "morocco"],
  [/^(?:突尼斯)/, "tunisia"],
  [/^(?:埃及)/, "egypt"],
  [/^(?:葡萄牙)/, "portugal"],
  [/^(?:西班牙)/, "spain"],
  [/^(?:意大利|義大利)/, "italy"],
  [/^(?:法国|法國)/, "france"],
  [/^(?:罗马尼亚|羅馬尼亞)/, "romania"],
  [/^(?:韩国|韓國)/, "south korea"],
  [/^(?:日本)/, "japan"],
  // la Chine, et ses provinces textiles : « 产地：浙江宁波 »
  [/^(?:中[国國]|浙江|广东|廣東|江苏|江蘇|福建|山东|山東|上海|北京|河北|河南|湖北|湖南|江西|安徽|四川|重庆|重慶|天津|辽宁|遼寧|广西|廣西|新疆)/, "china"],
];
const country = (text: string) => COUNTRIES.find(([re]) => re.test(text))?.[1] ?? null;

/** Pays de fabrication : « 中国制造 », « 产地：浙江宁波 », « 原产国：越南 ». Une adresse d'entreprise ne compte pas. */
export function chineseOrigin(raw: string): string | null {
  const text = raw.normalize("NFKC").replace(/[ \t]+/g, "");
  for (const m of text.matchAll(/(?:原?[产產]地|原[产產][国國]|制造[国國]|製造國|生[产產][国國]|[产產][国國])[::]?/g)) {
    const found = country(text.slice(m.index + m[0].length));
    if (found) return found;
  }
  for (const [re, name] of COUNTRIES) {
    if (name === "china" ? /中[国國](?:制|製|生[产產])/.test(text) : new RegExp(`${re.source.slice(1)}[国國]?(?:制造|製造|制製|生[产產])`).test(text)) return name;
  }
  return null;
}
