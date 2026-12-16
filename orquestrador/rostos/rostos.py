# Detecção de rostos nas imagens do b-roll (YuNet do OpenCV, modelo de 230 KB nesta pasta; roda no processador).
# Uso: python rostos.py <saida.json> <imagem1> [imagem2 ...]
# Saída: {"<imagem>": {"w": px, "h": px, "rostos": [[x, y, l, a, confiança], ...]}} com x, y, l, a de 0 a 1 (fração da imagem),
#        ou {"<imagem>": {"erro": "..."}}. Rostos em ordem do maior para o menor.
import json
import os
import sys

import cv2
import numpy as np

MODELO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'face_detection_yunet_2023mar.onnx')
LADO = 1024          # a imagem é reduzida para o lado maior ter 1024 px (rostos de ~12 px para cima)
MINIMO = 0.6         # confiança mínima


def ler(arq):
    dados = np.fromfile(arq, dtype=np.uint8)           # aceita caminho com acento no Windows
    return cv2.imdecode(dados, cv2.IMREAD_COLOR)


def detectar(det, img):
    h, w = img.shape[:2]
    f = min(1.0, LADO / max(w, h))
    pq = cv2.resize(img, (round(w * f), round(h * f)), interpolation=cv2.INTER_AREA) if f < 1 else img
    ph, pw = pq.shape[:2]
    det.setInputSize((pw, ph))
    _, faces = det.detect(pq)
    out = []
    for r in (faces if faces is not None else []):
        x, y, l, a, conf = float(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[-1])
        if conf < MINIMO or l <= 0 or a <= 0:
            continue
        x0, y0 = max(0.0, x), max(0.0, y)
        x1, y1 = min(float(pw), x + l), min(float(ph), y + a)
        out.append([round(x0 / pw, 4), round(y0 / ph, 4), round((x1 - x0) / pw, 4), round((y1 - y0) / ph, 4), round(conf, 3)])
    out.sort(key=lambda r: -r[2] * r[3])
    return {'w': w, 'h': h, 'rostos': out}


def main(saida, imagens):
    det = cv2.FaceDetectorYN.create(MODELO, '', (320, 320), MINIMO, 0.3, 50)
    res = {}
    for arq in imagens:
        try:
            img = ler(arq)
            res[arq] = detectar(det, img) if img is not None else {'erro': 'não consegui abrir a imagem'}
        except Exception as e:                           # uma imagem com problema não para as outras
            res[arq] = {'erro': str(e)}
    with open(saida, 'w', encoding='utf-8') as f:
        json.dump(res, f, ensure_ascii=False)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
