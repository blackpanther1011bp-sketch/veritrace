# L'instant exact de chaque son des phrases enregistrées, pour que la bouche du guide dise ce qu'on entend :
#   python3 scripts/voix-levres.py <textes.json> <dossier des modèles> <public/voix> [homme|femme]
# La phrase est redite par la même voix, qui donne cette fois la durée de chacun de ses sons ; cette version est ensuite
# calée sur l'enregistrement, image sonore contre image sonore, à 10 ms près. Résultat : levres-homme.json et
# levres-femme.json, { empreinte: "a7p6…" } : une lettre par forme de bouche (voir src/magasin/bouche.ts), puis sa durée
# en centièmes de seconde, en base 36. Besoin de : pip install "piper-tts[alignment]".
import json, os, re, subprocess, sys, unicodedata, numpy as np
from piper_tts import PiperVoice, SynthesisConfig
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import voix_noms
T, M, P = sys.argv[1:4]; QUI = sys.argv[4:] or ['homme', 'femme']; SR = 16000; PAS = 160
source = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'voix-guide.py')).read()
VOIX = eval(re.search(r'^VOIX = (.*)$', source, re.M)[1]); DIRE = eval(re.search(r'^DIRE = (\[.*?\])\n(?=[A-Z])', source, re.M | re.S)[1])
# ── une forme de bouche par son ─────────────────────────────────────────────────────────────────────────────────────
FORMES = {'a': 'aɑæʌ', 'E': 'ɛ', 'e': 'e', '9': 'œəɜɐ', '8': 'ø', 'O': 'ɔ', 'o': 'o', 'i': 'ijɪ', 'y': 'yuwɥʊ', 'p': 'pbm', 'f': 'fv', 'S': 'ʃʒ', 's': 'sz', 't': 'tdnɲθð', 'l': 'lɫ', 'k': 'kɡgŋʁrxhɹ'}
FORME = {s: f for f, l in FORMES.items() for s in l}; NASALES = {'a': '@', 'E': '5', '9': '5', 'O': '3', 'o': '3'}
def synthese(v, qui, lenteur, texte, bruit=.35, rythme=.3):
    """le son, et la suite (forme, durée en secondes)"""
    son, suite = [], []
    for x in v.synthesize(texte, SynthesisConfig(speaker_id=qui, length_scale=lenteur, noise_scale=bruit, noise_w_scale=rythme), include_alignments=True):
        son.append(x.audio_float_array); sr = x.sample_rate
        for q in x.phoneme_alignments:
            d = q.num_samples / sr; s = q.phoneme
            if s == '\u0303' and suite: suite[-1] = [NASALES.get(suite[-1][0], suite[-1][0]), suite[-1][1] + d]   # le tilde d'une voyelle nasale
            elif s in FORME: suite.append([FORME[s], d])
            elif s in ',;:.!?…^$_' or not suite: suite.append(['_', d])
            else: suite[-1][1] += d   # accent, longueur, liaison : le son d'avant dure
    return np.concatenate(son), sr, suite
# ── caler l'une sur l'autre ─────────────────────────────────────────────────────────────────────────────────────────
def banc(n=26, f0=90, f1=7200, N=512):
    m = np.linspace(2595 * np.log10(1 + f0 / 700), 2595 * np.log10(1 + f1 / 700), n + 2); f = 700 * (10 ** (m / 2595) - 1); k = np.arange(N // 2 + 1) * SR / N
    return np.array([np.clip(np.minimum((k - a) / (b - a), (c - k) / (c - b)), 0, None) for a, b, c in zip(f, f[1:], f[2:])])
BANC = banc()
def image(x):
    x = np.pad(x, 200); n = (len(x) - 400) // PAS + 1; F = np.stack([x[i * PAS:i * PAS + 400] for i in range(n)]) * np.hanning(400); S = np.log(np.abs(np.fft.rfft(F, 512)) ** 2 @ BANC.T + 1e-6)
    e = S.mean(1, keepdims=True); S = (S - S.mean(0)) / (S.std(0) + .3); d = np.gradient(S, axis=0); return np.concatenate([S, d * 2, (e - e.max()).clip(-9) * .6], 1)
def chemin(A, B):
    """pour chaque image de A, l'image de B qui lui correspond"""
    C = np.sqrt(np.maximum(0, (A ** 2).sum(1)[:, None] + (B ** 2).sum(1)[None] - 2 * A @ B.T)); n, m = C.shape; D = np.full((n + 1, m + 1), np.inf); D[0, 0] = 0; R = np.zeros((n + 1, m + 1), np.int8)
    for i in range(1, n + 1):
        a = max(1, int(i * m / n - m * .25 - 15)); b = min(m, int(i * m / n + m * .25 + 15)); g, d, h = D[i, a - 1], D[i - 1], C[i - 1]; l = D[i]
        for j in range(a, b + 1):
            c = h[j - 1]; o = (d[j - 1] + c, d[j] + c * 1.15, l[j - 1] + c * 1.15); k = 0 if o[0] <= o[1] and o[0] <= o[2] else 1 if o[1] <= o[2] else 2; l[j] = o[k]; R[i, j] = k
    i, j, q = n, m, [[] for _ in range(n)]
    while i > 0 and j > 0: q[i - 1].append(j - 1); k = R[i, j]; i, j = i - (k != 2), j - (k != 1)
    return np.array([np.mean(x) if x else np.nan for x in q])
def reech(x, sr):
    n = int(len(x) * SR / sr); return np.interp(np.arange(n) * sr / SR, np.arange(len(x)), np.convolve(x, np.hanning(5) / np.hanning(5).sum(), 'same')).astype(np.float32)
def debut(x):
    """premier instant où l'on entend quelque chose ; l'application refait ce calcul sur son propre décodage (voir conteur.ts)"""
    ou = np.flatnonzero(np.abs(x) > .02); return ou[0] / SR if len(ou) else 0.
def caler(modele, suite, y, sr):
    """`modele` et `suite` : la version dont on connaît les sons ; `y` : l'enregistrement à 16 kHz. Rend [forme, début, fin]"""
    c = chemin(image(reech(modele, sr)), image(y)); i = np.arange(len(c)); bon = ~np.isnan(c); c = np.interp(i, i[bon], c[bon]); t, out = 0., []
    for f, d in suite: a, b = np.interp([t / .01, (t + d) / .01], i, c) * .01; out.append([f, a, b]); t += d
    return out
def coder(L, duree):
    """des durées entières, sans que les arrondis s'ajoutent"""
    s, t = '', 0
    L = [q for q in L if q[2] - q[1] > .004]; L = [['_', 0, L[0][1]], *L, ['_', L[-1][2], duree]]
    for f, a, b in L:
        n = round(b * 100) - t; t += max(0, n)
        while n > 0: s += f + '0123456789abcdefghijklmnopqrstuvwxyz'[min(35, n)]; n -= 35
    return s
def lire(f): return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32)
if __name__ == '__main__':
    textes = json.load(open(T))
    for s in QUI:
        modele, qui, lenteur = VOIX[s]; voix_noms.choisir(s); v = voix_noms.brancher(PiperVoice.load(f'{M}/{modele}.onnx', include_alignments=True)); J = {}
        # ce qui a déjà été mesuré, et dont l'enregistrement n'a pas changé depuis, est gardé
        sortie = f'{P}/levres-{s}.json'; avant = json.load(open(sortie)) if os.path.exists(sortie) else {}; date = os.path.getmtime(sortie) if avant else 0
        for k, texte in textes[s].items():
            if k in avant and os.path.getmtime(f'{P}/{s}/{k}.mp3') < date: J[k] = avant[k].split(' ', 1); continue
            y = lire(f'{P}/{s}/{k}.mp3'); x, sr, suite = synthese(v, qui, lenteur, voix_noms.dire(texte, DIRE)); J[k] = [round(debut(y) * 100), coder(caler(x, suite, y, sr), len(y) / SR)]
            if len(J) % 100 == 0: print(s, len(J), '/', len(textes[s]), flush=True)
        json.dump({k: f'{a} {c}' for k, (a, c) in J.items()}, open(f'{P}/levres-{s}.json', 'w'), separators=(',', ':')); print(s, 'fini', os.path.getsize(f'{P}/levres-{s}.json'), flush=True)
