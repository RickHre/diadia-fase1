# Alinhamento forçado: diz em que momento cada palavra do roteiro (fala.txt) é falada no áudio da cena.
# Não transcreve nada (não inventa, não pula, não erra grafia): só encaixa o texto conhecido no áudio.
# Modelo: MMS_FA do torchaudio (wav2vec2 multilíngue, roda no processador; baixado uma vez, ~1,2 GB).
#
# Uso: python alinhar.py <audio.wav 16 kHz mono> <fala.txt> <saida.json>
# Saída: {"words": [{"text", "start", "end", "conf"}], "duracao": s} — "text" é a palavra do roteiro como está escrita.
import json
import re
import sys
import unicodedata

import torch
import torchaudio

SR = 16000
TRECHO = 30.0      # o áudio vai ao modelo em trechos de 30 s (memória baixa)
CONTEXTO = 1.0     # com 1 s de contexto de cada lado, descartado depois

UNID = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
        'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']
ORDINAL = {1: 'primeiro', 2: 'segundo', 3: 'terceiro'}


def por_extenso(n):
    if n < 20:
        return UNID[n]
    if n < 100:
        return DEZ[n // 10] + ('' if n % 10 == 0 else ' e ' + UNID[n % 10])
    if n == 100:
        return 'cem'
    if n < 1000:
        return CEM[n // 100] + ('' if n % 100 == 0 else ' e ' + por_extenso(n % 100))
    if n < 1000000:
        mil = 'mil' if n // 1000 == 1 else por_extenso(n // 1000) + ' mil'
        r = n % 1000
        return mil + ('' if r == 0 else (' e ' if r < 100 or r % 100 == 0 else ' ') + por_extenso(r))
    return ' '.join(UNID[int(d)] for d in str(n))


def sem_acento(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def falado(tok, prox):
    """Como a palavra é dita, em letras a-z (o que o modelo entende). Números viram extenso ("33:18" = trinta e três dezoito)."""
    t = tok.lower()
    nums = re.findall(r'\d+', t)
    if nums:
        if len(nums) == 1 and re.fullmatch(r'\d+', re.sub(r'[^\w]', '', t)) and int(nums[0]) in ORDINAL and prox[:1].isupper():
            t = ORDINAL[int(nums[0])]                           # "2 Samuel" = segundo Samuel
        else:
            t = re.sub(r'\d+', lambda m: ' ' + por_extenso(int(m.group())) + ' ', t)
    t = sem_acento(t)
    return re.findall(r"[a-z']+", t.replace("'", ''))


def emissao(model, wav):
    """Probabilidades por quadro (20 ms) do áudio inteiro, calculadas em trechos."""
    n, passo, ctx = wav.size(1), int(TRECHO * SR), int(CONTEXTO * SR)
    partes = []
    with torch.inference_mode():
        for ini in range(0, n, passo):
            a, b = max(0, ini - ctx), min(n, ini + passo + ctx)
            em, _ = model(wav[:, a:b])
            q = em.size(1) / (b - a)                            # quadros por amostra
            i0 = round((ini - a) * q)
            i1 = i0 + round((min(n, ini + passo) - ini) * q)
            partes.append(em[:, i0:i1])
    return torch.cat(partes, dim=1)


def main(arq_audio, arq_fala, arq_saida):
    texto = open(arq_fala, encoding='utf-8').read().split()
    # pausas do roteiro (".." e "...") e sinais soltos não são falados: ficam colados na palavra anterior
    toks = []
    for t in texto:
        if not re.search(r'[\w]', t) and toks:
            toks[-1] = toks[-1] + t
        else:
            toks.append(t)
    falas = [falado(t, toks[i + 1] if i + 1 < len(toks) else '') for i, t in enumerate(toks)]

    wav, sr = torchaudio.load(arq_audio)
    if sr != SR:
        wav = torchaudio.functional.resample(wav, sr, SR)
    wav = wav.mean(0, keepdim=True)

    bundle = torchaudio.pipelines.MMS_FA
    model = bundle.get_model(with_star=False)
    model.eval()
    em = emissao(model, wav)
    probs = torch.softmax(em[0], dim=-1)

    sub = [w for f in falas for w in f]                         # as palavras faladas, em ordem
    tokenizer, aligner = bundle.get_tokenizer(), bundle.get_aligner()
    spans = aligner(em[0], tokenizer(sub))
    seg = wav.size(1) / em.size(1) / SR                         # segundos por quadro

    out, k = [], 0
    for tok, f in zip(toks, falas):
        if not f:                                               # palavra sem letras faladas (raro): junta à anterior
            if out:
                out[-1]['text'] += ' ' + tok
            continue
        sp = spans[k:k + len(f)]
        k += len(f)
        ini, fim = sp[0][0].start, sp[-1][-1].end
        conf = sum(float(probs[s.start:s.end, s.token].max()) for w in sp for s in w) / sum(len(w) for w in sp)
        out.append({'text': tok, 'start': round(ini * seg, 3), 'end': round(fim * seg, 3), 'conf': round(conf, 3)})

    json.dump({'words': out, 'duracao': round(wav.size(1) / SR, 3)}, open(arq_saida, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    main(*sys.argv[1:4])
