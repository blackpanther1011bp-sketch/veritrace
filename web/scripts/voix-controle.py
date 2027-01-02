# Réécoute des enregistrements du guide : python3 scripts/voix-controle.py <textes.json> <dossier des modèles> <public/voix> homme|femme [journal]
# Whisper transcrit chaque fichier ; le journal note le nombre de mots compris autrement. À corriger : effacer le fichier, puis
# relancer voix-guide.py, qui essaie d'autres prises.
import json, os, re, subprocess, sys, numpy as np
ici = os.path.dirname(os.path.abspath(__file__)); source = open(f'{ici}/voix-guide.py').read()
T, M, P, s = sys.argv[1:5]; J = sys.argv[5] if len(sys.argv) > 5 else f'/tmp/controle-{s}.json'
import unicodedata, zlib, sherpa_onnx as so
from num2words import num2words
exec(source[source.index('NEUTRE ='):source.index('def rogner')])
journal = json.load(open(J)) if os.path.exists(J) else {}; textes = json.load(open(T))[s]
for k, t in textes.items():
    f = f'{P}/{s}/{k}.mp3'; date = os.path.getmtime(f)
    if journal.get(k, {}).get('date') == date: continue
    x = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout, np.float32)
    h = ecouter(np.concatenate([np.zeros(4000, np.float32), x, np.zeros(5000, np.float32)]), 16000); e = ecart(mots(t), mots(h)); journal[k] = dict(date=date, texte=t, entendu=h, fautes=e, mots=len(mots(t))); json.dump(journal, open(J, 'w'), ensure_ascii=False)
