# Comment se dit chaque nom propre : voix-noms.json donne ses sons, un par un (alphabet phonétique), avec les seuls sons que les
# voix françaises savent faire. Lu lettre à lettre, « Primark » ou « Sessùn » sortait déformé : l'outil passait à des sons
# anglais que la voix n'a jamais appris.
import json, os, re, unicodedata
ICI = os.path.dirname(os.path.abspath(__file__)); TOUS = json.load(open(f'{ICI}/voix-noms.json')); NOMS = {}
def choisir(sexe):
    """deux écritures pour un nom : la première pour l'homme, la seconde pour la femme, chacune avec ce que sa voix dit le mieux"""
    NOMS.update({n: x if isinstance(x, str) else x[sexe == 'femme'] for n, x in TOUS.items()})
choisir('homme')
EXACT = re.compile(r'(?<![\w&])(' + '|'.join(re.escape(n) for n in sorted((n for n in NOMS if n not in ('ON', 'Element', 'Passenger', 'Pink', 'Fusion', 'Marcel', 'Jules', 'Soeur', 'Arena')), key=len, reverse=True)) + r')(?![\w&])')
def marquer(texte):
    """« De la marque Kiabi. » → « De la marque [[kjabˈi]]. » ; un nom qui est aussi un mot courant ne compte que comme marque"""
    m = re.fullmatch(r'De la marque (.+)\.', texte)
    return f'De la marque [[{NOMS[m[1]]}]].' if m and m[1] in NOMS else EXACT.sub(lambda x: f'[[{NOMS[x[1]]}]]', texte)
def dire(texte, regles):
    """les règles d'écriture, sans toucher aux noms"""
    out = []
    for i, x in enumerate(re.split(r'(\[\[.*?\]\])', marquer(texte))):
        if i % 2 == 0:
            for a, b in regles: x = re.sub(a, b, x)
        out.append(x)
    return ''.join(out)
def brancher(voix):
    """la voix lit la phrase avec un mot inventé à la place de chaque nom, puis les vrais sons reprennent sa place : le rythme, les virgules et les points restent ceux de la phrase"""
    lire = voix.phonemize
    def phonemize(texte):
        noms = re.findall(r'\[\[(.*?)\]\]', texte); phrases = lire(re.sub(r'\[\[.*?\]\]', 'Zabouzi', texte)); k = 0
        for n, p in enumerate(phrases):
            s = ''.join(p); morceaux = re.split('z[ˈˌ]?ab[ˈˌ]?uː?z[ˈˌ]?i', s)
            if len(morceaux) > 1: phrases[n] = list((morceaux[0] + ''.join(noms[k + j] + x.lstrip('ʲ') for j, x in enumerate(morceaux[1:]))).replace(' ,', ',')); k += len(morceaux) - 1
        assert k == len(noms), (texte, phrases)
        return phrases
    voix.phonemize = phonemize; return voix
# ── juger une prise : les sons entendus contre les sons voulus ──────────────────────────────────────────────────────
PROCHES = [('[ˈˌːʲ\\- .,:;!?]', ''), ('ɑ̃|ɔ̃', '3'), ('ɛ̃|œ̃', '5'), ('[ɑʌɐ]', 'a'), ('[ɔɒ]', 'o'), ('[əøœɜ]', '9'), ('[ɛæ]', 'e'), ('[ɪʊ]', lambda m: 'i' if m[0] == 'ɪ' else 'u'), ('[ɹr]', 'ʁ'), ('ɥ', 'y'), ('ij', 'i'), ('θ', 's'), ('ð', 'z'), ('h', ''), (r'(.)\1', r'\1')]
def sons(s):
    for a, b in PROCHES: s = re.sub(a, b, s)
    return s
def sans_accent(t): return ''.join(c for c in unicodedata.normalize('NFD', t.lower()) if unicodedata.category(c) != 'Mn')
def ecart(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p = d[:]; d[0] = i
        for j, y in enumerate(b, 1): d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (x != y))
    return d[-1]
# ce que l'outil d'écoute écrit quand il a bien entendu, dans une autre orthographe
AUTREMENT = [('quick ?silver', 'Quiksilver'), ('pimki', 'Pimkie'), ('trust ?trace', 'TrusTrace'), ('carbon ?fact', 'Carbonfact'), ('jennifer', 'Jennyfer'), ('trust ?tras', 'TrusTrace'), ('eco ?tex', 'Oeko-Tex'), ('ruka', 'RVCA'), ('ralph', 'Ralph'), ('rika ?lewis', 'Ricalewis'), ('victoria secret', "Victoria's Secret"), ('courage', 'Courreges'), ('oxygene', 'U Oxygn'), ('one ?day', 'Wonday'), ('carol', 'Caroll'), ('levi ?s', 'Levi'), ('marvin ?eco', 'Marvin&Co'), ('american vintage|americaine? vintage', 'American Vintage'), ('super ?dry', 'Superdry'), ('baby ?bugs', 'Babybugz'), ('bash', 'Ba&Sh'), ('cirillus|cyrilus|cirilus', 'Cyrillus'), ('j ?w anderson', 'JW Anderson'), ('ferlimade|ferly made', 'Fairly Made'), ('uniklo', 'Uniqlo'), ('avellero', 'Avelero'), ('phalenopsis', 'Phalaenopsis'), ('the north face', 'The North Face'), ('tedd?y ?smith?', 'Teddysmith'), ('des petits haut', 'Des Petits Hauts')]
def fautes(voix, texte, entendu, regles=()):
    """combien de sons ont été entendus autrement ; un nom écrit comme il faut est un nom bien dit"""
    voulus = re.findall(r'\[\[(.*?)\]\]', marquer(texte)); entendu = entendu.replace('’', "'"); noms = [x[1] for x in EXACT.finditer(texte)] or re.findall(r'^De la marque (.+)\.$', texte); h = entendu
    for n, ipa in zip(noms, voulus):
        h = re.sub(r'(?<!\w)' + r'[\W_]*'.join(re.escape(c) for c in re.sub(r'[\W_]', '', sans_accent(n))) + r"(?:['’]s)?(?!\w)", f' [[{ipa}]] ', h if '[[' in h else sans_accent_garde(h), count=1, flags=re.I)
    for a, n in AUTREMENT:
        if n in noms: h = re.sub(rf'(?<!\w)({a})(?!\w)', f' [[{NOMS[n].lstrip(", ")}]] ', h if '[[' in h else sans_accent_garde(h), count=1, flags=re.I)
    lus = lambda t: sons(''.join(''.join(p) for p in voix.phonemize(t)))
    return min(ecart(lus(dire(texte, regles)), lus(h)), ecart(lus(dire(texte, regles)), lus(entendu)))
def sans_accent_garde(t): return ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn')
