# Modèles de lecture d'étiquettes

- `detection.onnx`, `lecture.onnx`, `signes.txt` : modèles PP-OCRv4 « mobile » (chinois et anglais) de
  [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), © PaddlePaddle Authors, licence Apache 2.0. Fichiers ONNX
  repris du paquet npm `@gutenye/ocr-models` 1.4.2 (licence MIT).
- Modification : les poids sont rangés sur 8 bits (une échelle par canal) et remis en nombres à virgule au chargement.
  15,6 Mo → 4,2 Mo, même vitesse, mêmes lectures sur 234 images d'essai (27/12/2026).
