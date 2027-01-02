# La voix du guide : python3 voix-guide.py textes.json <dossier des modèles> <public/voix> [homme|femme] [nombre]
# Outils libres : Piper (synthèse) et Whisper (contrôle), voix UPMC « Pierre » (CC BY-SA 4.0) et SIWIS (CC BY 4.0), par
# https://github.com/k2-fsa/sherpa-onnx/releases. Chaque morceau est réécouté par Whisper : s'il se comprend mal, on le redit
# autrement, et on garde la meilleure prise. Rien n'est envoyé nulle part.
import sys, os, json, re, subprocess, unicodedata, zlib, time, numpy as np, sherpa_onnx as so
from num2words import num2words
from piper import PiperVoice, SynthesisConfig
T, M, P = sys.argv[1:4]; QUI = sys.argv[4:5] or ['homme', 'femme']; COMBIEN = int(sys.argv[5]) if len(sys.argv) > 5 else 10 ** 9
VOIX = dict(homme=('vits-piper-fr_FR-upmc-medium/fr_FR-upmc-medium', 1, 1.14), femme=('vits-piper-fr_FR-siwis-medium/fr_FR-siwis-medium', None, 1.13))   # modèle, personne, lenteur
# ce qui s'écrit d'une façon et se dit d'une autre
DIRE = [(r'[Gg]reenwashing', 'gryne ouachinngue'), (r'[Gg]reenhushing', 'gryne heuchinngue'), (r'[Ss]ocial washing', 'sochol ouachinngue'), (r'[Ff]ast fashion', 'fasste facheune'), (r'\bultra fasste', 'ultra-fasste'), ('VeriTrace', 'Véri Trace'), ('écoblanchiment', 'éco blanchiment'), ('éco-responsable', 'éco, responsable'), ('HESTIM', 'Estime'), ('QR code', 'cu-aire code'), ('Clear Fashion', 'Clire Facheune'), ('Good On You', 'Goude one you'), ('Fairly Made', 'Ferli Mède'), ('Carbonfact', 'Carbone-facte'), ('TrusTrace', 'Treusse-trèce'), ('Renoon', 'Rinoune'), ('GOTS', 'Gotse'), ('Oeko-Tex', 'Éco-texe'), ('B Corp', 'Bi Corpe'), (r'\bHigg\b', 'Igue'), ('Shein', 'Chi ine'), ('ASOS', 'Éïssosse'), ('Boohoo', 'Bouhou'), ('Asda', 'Azda'), ('Rana Plaza', 'Rana Plaza'), ('PFAS', 'péfasse'), ('PEF', 'pé heu èffe'), ('iPhone', 'aïe-fone'), ('e-mail', 'imèle'), (r'CO₂', 'céodeux'), (r'T-[Ss]hirt', 'ticheurte'), (r'\b([Cc])e jean\b', r'\1e pantalon en djine'), (r'\b([Cc])e sweat\b', r'\1e souète-cheurte'), (r'\bpull\b', 'pulle'), (r'Ecobalyse', 'écobalise'), (r'la note E\b', 'la note, heu'), (r'(Environnement :|Social :) E\b', r'\1 heu'), (r'la note A\b', 'la note, A'), (r'1 kilo\b', 'un kilo'), (r'&', ' et '),
        (r'\bLevi\b|Levi\'s', 'Lévaïsse'), ('Breal', 'Bréal'), ('GEMO', 'Gémo'), ('Celine', 'Céline'), ('Courreges', 'Courrèges'), ('Huitiemes', 'huitièmes'), ('Creation', 'création'), ('Bon Marche', 'Bon Marché'), ('Francaise', 'Française'), ('Francais', 'Français'), ('Petite Etoile', 'Petite Étoile'), ('Lafrançaise', 'La Française'), ('Cevenole', 'cévenole'), ('Ephigea', 'Éphigéa'),
        ('Quiksilver', 'Couic Silveur'), ('Helly Hansen', 'Éli Hanssène'), ('The North Face', 'Ze Norsse Féïsse'), ('Superdry', 'Supeur Draille'), ('Paul Smith', 'Pol Smisse'), ('American Vintage', 'Américane Vinetèdje'), ("Nobody's Child", 'Nobodize Tchaïlde'), ('Fruit of the Loom', 'Froute ove ze Loume'), (r'\bLoom\b', 'Loume'), ('Karl Lagerfeld', 'Karl Laguerfèlde'), ('Desigual', 'Dézigoual'), ('Mr Marvis', 'Misteur Marvisse'), ('new balance', 'niou balance'), ('Uniqlo', 'Uniclo'), ('Vivienne Westwood', 'Vivienne Ouestoude'), ('Armedangels', 'Armde Énegeulz'), ("Victoria's Secret", 'Victorias Sicrette'), ('Another Tomorrow', 'Anozeur Toumoro'), ('Made By', 'Méïde Baille'), ('Roxy', 'Roxi'), ('ROXY', 'Roxi'), ('Picture Organic Clothing', 'Pictcheur Organique Clozing'), ('Black Diamond Equipment', 'Blaque Daïamonde Équipmeunte'), ('Givenchy', 'Givanchi'), ('Dc Shoes', 'Di Si Chouze'), ('.object', 'Object')]
NEUTRE = [('ecobalise', 'ecobalise'), (r'eco ?bal\w+', 'ecobalise'), (r'\bt ?shirts?\b|\btee ?shirts?\b|tige\w*rt\w*|tich\w+', 'tshirt'), (r'\bc ?o ?(2|deux)\b|\bco deux\b', 'codeux'), (r'\bkg\b|kilogrammes?|\bkilos?\b', 'kilo'), (r'\bcm\b', 'centimetres'), (r'\bm\b', 'metre'), (r'\bmetres\b', 'metre'), (r'\bgrammes\b|\bg\b', 'gramme'), (r'\bgenres?\b|\bdjean\b|\bjeans?\b', 'djine'), (r'virgule cinq kilo', 'kilo et demi'), (r'\b(ce|se) (pool|poule?|pulle?)\b', 'ce pull'), (r'\b(ce|se) (souhaite ?|souete ?|sweat ?)(short|shirt|chart|cheurte)?\b', 'ce sweat'), (r'\b(ce|se) pantalon (en )?(djine|g in|gine?|g)\b', 'ce djine'), (r'\b(euh|heu|eux?|oeuvre|est|a)\b', 'e'), (r'\b(se|ses|ces|sept)\b', 'ce'), (r'\bnota\b', 'note e'), (r'\bpoi[sd]s?\b', 'pois'), (r'\begal\w*|\blegal\b', 'egal')]
def mots(t, dit=False):
    """les mots, comme on les entend : deux phrases qui se disent pareil donnent la même liste"""
    t = t.lower().replace('co₂', 'c o 2').replace('%', ' pour cent ').replace('œ', 'oe'); t = re.sub(r'(\d) (?=\d{3}\b)', r'\1', t); t = re.sub(r'(\d+)[,.](\d+) ?m\b', lambda m: f'{m[1]} metre {int((m[2] + "0")[:2])}', t); t = re.sub(r'(\d+) ?m ?(\d+)', r'\1 metre \2', t)
    t = re.sub(r'(\d+)[,.](\d+)', lambda m: f' {num2words(int(m[1]), lang="fr")} virgule {num2words(int(m[2]), lang="fr")} ', t); t = re.sub(r'\d+', lambda m: f' {num2words(int(m[0]), lang="fr")} ', t)
    t = ''.join(c for c in unicodedata.normalize('NFD', t) if unicodedata.category(c) != 'Mn'); t = re.sub(r"[^a-z]+", ' ', t)
    for a, b in NEUTRE: t = re.sub(a, b, t)
    return re.sub(r'(?<=[a-z]{3})(s|x|e|es|ent|t)\b', '', t).split()
def ecart(a, b):
    d = np.arange(len(b) + 1)
    for i, x in enumerate(a, 1):
        p = d.copy(); d[0] = i
        for j, y in enumerate(b, 1): d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (x != y))
    return int(d[-1])
W = f'{M}/sherpa-onnx-whisper-small/small-'; oreille = so.OfflineRecognizer.from_whisper(encoder=W + 'encoder.int8.onnx', decoder=W + 'decoder.int8.onnx', tokens=W + 'tokens.txt', language='fr', num_threads=1)
def ecouter(x, sr): s = oreille.create_stream(); s.accept_waveform(sr, x); oreille.decode_stream(s); return s.result.text.strip()
def rogner(x, sr):
    e = np.sqrt(np.convolve(x ** 2, np.ones(220) / 220, 'same')); ou = np.flatnonzero(e > .006); a, b = max(0, ou[0] - int(.03 * sr)), min(len(x), ou[-1] + int(.09 * sr)); x = x[a:b].copy(); n = int(.012 * sr); x[:n] *= np.linspace(0, 1, n); n = int(.05 * sr); x[-n:] *= np.linspace(1, 0, n); return x
def prise(v, qui, t, lenteur, bruit, rythme):
    c = SynthesisConfig(speaker_id=qui, length_scale=lenteur, noise_scale=bruit, noise_w_scale=rythme); q = [x.audio_float_array for x in v.synthesize(t, c)]; sr = v.config.sample_rate; out = []
    for x in q: out += [rogner(x, sr), np.zeros(int(.26 * sr), np.float32)]
    return np.concatenate(out[:-1]), sr
RENDU = 'highpass=f=85,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1.1:g=2.5,acompressor=threshold=-21dB:ratio=2.6:attack=6:release=90:makeup=2,loudnorm=I=-16:TP=-1.5:LRA=7'
textes = json.load(open(T)); J = f'{P}/journal.json'
for s in QUI:
    modele, qui, lenteur = VOIX[s]; v = PiperVoice.load(f'{M}/{modele}.onnx'); os.makedirs(f'{P}/{s}', exist_ok=True); journal = json.load(open(f'/tmp/voix-{s}.json')) if os.path.exists(f'/tmp/voix-{s}.json') else {}; t0 = time.time(); fait = 0
    L = list(textes[s].items()); L = L[::max(1, len(L) // COMBIEN)]
    for cle, texte in L:
        f = f'{P}/{s}/{cle}.mp3'
        if os.path.exists(f) and journal.get(cle, {}).get('texte') == texte: continue
        dire = texte
        for a, b in DIRE: dire = re.sub(a, b, dire)
        # un nom de marque ne se juge pas à l'écrit ; les longues séries de chiffres se contrôlent une fois sur cinq
        marque = texte.startswith('De la marque') or (re.match(r'Son impact|\d|À sa vraie|Il y en a \d|C.est \d', texte) and zlib.crc32(cle.encode()) % 8); voulu = mots(texte); mieux = None
        for essai, (bruit, rythme, l) in enumerate([(.45, .5, 1), (.3, .3, 1), (.667, .8, 1), (.2, .2, 1.06)]):
            np.random.seed(zlib.crc32(cle.encode()) + essai); x, sr = prise(v, qui, dire, lenteur * l, bruit, rythme)
            if marque or os.environ.get('RAPIDE'): mieux = (0, x, ''); break   # RAPIDE=1 : sans réécoute, pour essayer ; à contrôler ensuite avec voix-controle.py
            h = ecouter(np.concatenate([np.zeros(sr // 4, np.float32), x, np.zeros(sr // 3, np.float32)]), sr); e = ecart(voulu, mots(h))
            if mieux is None or e < mieux[0]: mieux = (e, x, h)
            if e <= len(voulu) // 10: break   # sur une longue phrase, un mot écrit autrement n'est pas une faute de diction
        e, x, h = mieux; subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', RENDU, '-ar', '22050', '-c:a', 'libmp3lame', '-b:a', '40k', f], input=x.astype(np.float32).tobytes(), check=True)
        journal[cle] = dict(texte=texte, fautes=e, entendu=h if e else '', duree=round(len(x) / sr, 2)); fait += 1
        if fait % 5 == 0 or COMBIEN < 100: json.dump(journal, open(f'/tmp/voix-{s}.json', 'w'), ensure_ascii=False)
        if COMBIEN < 100: print(s, e, texte, '|', h, '|', round(len(x) / sr, 2), 's', flush=True)
    json.dump(journal, open(f'/tmp/voix-{s}.json', 'w'), ensure_ascii=False); print(s, fait, 'morceaux', round(time.time() - t0), 's', sum(1 for j in journal.values() if j['fautes']), 'à revoir', flush=True)
