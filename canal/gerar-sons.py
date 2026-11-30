"""Gera os efeitos sonoros e a trilha de fundo do canal por síntese (sem downloads, sem direitos de terceiros).

    python canal/gerar-sons.py            # cria/atualiza canal/sons/<categoria>/sintetico-N.wav e canal/trilhas/00-sintetica-pad.mp3

Os arquivos sintéticos começam com "sintetico" / "00-sintetica": para usar um som baixado no lugar, apague o sintético
da pasta e coloque o seu (o orquestrador usa o que estiver na pasta; a trilha é o 1º arquivo em ordem alfabética).
"""
import os, wave, subprocess, numpy as np

SR = 48000
AQUI = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(7)


def t_(d): return np.arange(int(d * SR)) / SR


def env(d, ataque=0.005, decai=8.0):
    t = t_(d); e = np.exp(-t * decai)
    a = max(1, int(ataque * SR)); e[:a] *= np.linspace(0, 1, a)
    return e


def banda(x, f1, f2):
    """Passa-faixa por FFT (suave nas bordas)."""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    m = 1 / (1 + (f1 / np.maximum(f, 1)) ** 4) / (1 + (f / f2) ** 4)
    return np.fft.irfft(X * m, len(x))


def ruido(d): return rng.standard_normal(int(d * SR))


def varredura(d, f_ini, f_fim, faixas=10, largura=1.6):
    """Ruído com filtro que varre de f_ini a f_fim (whoosh): faixas sobrepostas, cada uma acesa no seu momento."""
    n = int(d * SR); x = ruido(d); out = np.zeros(n); t = t_(d)
    for k in range(faixas):
        c = f_ini * (f_fim / f_ini) ** (k / (faixas - 1))
        centro = (k + 0.5) / faixas * d
        janela = np.exp(-((t - centro) / (d / faixas * 1.2)) ** 2)
        out += banda(x, c / largura, c * largura) * janela
    return out


def reverb(x, seg=2.2, mix=0.3, brilho=4000):
    ir = ruido(seg) * np.exp(-t_(seg) * (6.9 / seg)); ir = banda(ir, 150, brilho); ir /= np.abs(ir).sum() ** 0.5 * 4
    n = len(x) + len(ir) - 1; N = 1 << (n - 1).bit_length()
    w = np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(ir, N), N)[:n]
    seco = np.concatenate([x, np.zeros(len(ir) - 1)])
    return seco * (1 - mix) + w / (np.abs(w).max() + 1e-9) * np.abs(x).max() * mix * 1.4


def norm(x, pico=0.7):
    return x / (np.abs(x).max() + 1e-9) * pico


def estereo(x, lado=0.0):
    return np.stack([x * (1 - max(0, lado)), x * (1 + min(0, lado))], axis=1)


def gravar_wav(caminho, x, fade_final=True):
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    if x.ndim == 1: x = estereo(x)
    if fade_final: fade = int(0.004 * SR); x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    d = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(caminho, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(d.tobytes())


def seno(f, d, fase=0): return np.sin(2 * np.pi * f * t_(d) + fase)


# ---------------- efeitos ----------------
def pop(alt):
    # "toc" bem discreto: grave, sem estalo de ruído, ataque macio
    d = 0.14; t = t_(d); f = (330 + 40 * alt) + 120 * np.exp(-t * 35)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(d, 0.004, 32)
    x += 0.15 * np.sin(2 * np.pi * np.cumsum(f * 2) / SR) * env(d, 0.004, 60)
    return norm(banda(x, 120, 2500), 0.5)


def clique(alt):
    d = 0.07
    x = banda(ruido(d), 1800, 9000) * env(d, 0.0005, 260 + 60 * alt)
    x += 0.5 * seno(2300 + 400 * alt, d) * env(d, 0.0005, 180)
    x += 0.35 * seno(180, d) * env(d, 0.001, 90)
    return norm(x, 0.65)


def whoosh(d, f_ini, f_fim, ataque, sai):
    x = varredura(d, f_ini, f_fim); t = t_(d)
    e = np.minimum(1, t / ataque) * np.clip((d - t) / sai, 0, 1) ** 1.5
    return norm(reverb(x * e, 0.8, 0.2), 0.55)


def chime(notas, d, decai=3.0):
    x = sum(a * seno(f, d) * env(d, 0.004, decai + k) for k, (f, a) in enumerate(notas))
    x += sum(0.08 * a * seno(f * 2.01, d) * env(d, 0.002, decai * 2) for f, a in notas)
    return x


def biblia_aparece(alt):
    d = 1.6
    pagina = banda(ruido(0.35), 1500, 7000) * env(0.35, 0.03, 9)
    x = chime([(1318.5 * (1 + 0.06 * alt), 0.35), (1975.5, 0.22), (2637, 0.12), (987.8, 0.18)], d, 2.6)
    x[: len(pagina)] += pagina * 0.5
    return norm(reverb(x, 1.8, 0.35, 6000), 0.6)


def biblia_fecha(alt):
    d = 1.1
    baque = banda(ruido(0.25), 80, 500) * env(0.25, 0.002, 22)
    x = chime([(880 * (1 - 0.04 * alt), 0.25), (659.3, 0.2), (440, 0.15)], d, 4.5)
    x[: len(baque)] += baque * 0.9
    return norm(reverb(x, 1.4, 0.3, 4500), 0.6)


def impacto(alt):
    d = 1.3; t = t_(d); f = (42 + 6 * alt) + 70 * np.exp(-t * 14)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(d, 0.003, 3.2)
    x += 0.5 * banda(ruido(d), 40, 400) * env(d, 0.002, 9)
    x += 0.12 * banda(ruido(d), 2000, 8000) * env(d, 0.001, 40)
    return norm(reverb(x, 1.6, 0.25, 2500), 0.75)


def transicao(alt):
    sobe = 1.15; t = t_(sobe)
    x = varredura(sobe, 300, 5000 + 1000 * alt, faixas=12) * (t / sobe) ** 2.2
    x += 0.15 * np.sin(2 * np.pi * np.cumsum(180 + 500 * (t / sobe) ** 2) / SR) * (t / sobe) ** 2
    golpe = impacto(alt) * 0.55
    out = np.zeros(int((sobe + 1.0) * SR)); out[: len(x)] += norm(x, 0.5)
    out[int(sobe * SR) - 200: int(sobe * SR) - 200 + len(golpe)] += golpe[: len(out) - int(sobe * SR) + 200]
    return norm(reverb(out, 1.2, 0.2), 0.65)


def tecla(alt):
    # tecla de teclado discreta: estalo curto + "toc" grave
    d = 0.09
    x = banda(ruido(d), 1400 + 300 * alt, 6500) * env(d, 0.0008, 170 + 25 * alt)
    x += 0.45 * seno(160 + 25 * alt, d) * env(d, 0.002, 70)
    return norm(x, 0.55)


EFEITOS = {
    'pop': pop, 'clique': clique, 'digitar': tecla,
    'painel-sobe': lambda a: whoosh(0.65 + 0.05 * a, 400, 3500, 0.42, 0.25),
    'painel-desce': lambda a: whoosh(0.5 + 0.05 * a, 3000, 350, 0.08, 0.4),
    'biblia-move': lambda a: whoosh(0.42, 900 + 200 * a, 5000, 0.2, 0.2),
    'biblia-aparece': biblia_aparece, 'biblia-fecha': biblia_fecha,
    'impacto': impacto, 'transicao': transicao,
}


# ---------------- trilha ----------------
def nota(n): return 440 * 2 ** ((n - 69) / 12)        # MIDI -> Hz


def trilha(ciclos=4, acorde_s=6.0):
    # C - Am - F - G (Dó maior), pad quente + baixo + notas de piano esparsas; loop sem emenda.
    acordes = [[48, 60, 64, 67, 74], [45, 57, 60, 64, 71], [41, 57, 60, 65, 69], [43, 55, 59, 62, 69]]
    arpejo = [[72, 76, 79, 74], [69, 72, 76, 71], [69, 72, 77, 72], [67, 71, 74, 79]]
    total = ciclos * len(acordes) * acorde_s; cauda = 6.0
    n = int((total + cauda) * SR); L = np.zeros(n); R = np.zeros(n)
    for c in range(ciclos):
        for k, ac in enumerate(acordes):
            t0 = (c * len(acordes) + k) * acorde_s; d = acorde_s + 3.5; t = t_(d)
            e = np.minimum(1, t / 2.2) * np.clip((d - t) / 3.0, 0, 1)
            for j, m in enumerate(ac):
                f = nota(m); a = 0.55 if j == 0 else 0.22
                for det, lado in ((0.9988, -0.5), (1.0012, 0.5)):
                    v = a * (np.sin(2 * np.pi * f * det * t) + 0.12 * np.sin(4 * np.pi * f * det * t)) * e
                    i = int(t0 * SR); L[i:i + len(v)] += v * (1 - lado) * 0.5; R[i:i + len(v)] += v * (1 + lado) * 0.5
            for q, m in enumerate(arpejo[k]):                       # uma nota a cada 1,5 s, alternando os lados
                tq = t0 + q * 1.5 + 0.3; dq = 3.2; tt = t_(dq); f = nota(m)
                v = (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 1.6) + 0.3 * np.sin(4 * np.pi * f * tt) * np.exp(-tt * 3)) * 0.16
                v[: int(0.004 * SR)] *= np.linspace(0, 1, int(0.004 * SR)); lado = 0.35 if q % 2 else -0.35
                i = int(tq * SR); L[i:i + len(v)] += v * (1 - lado); R[i:i + len(v)] += v * (1 + lado)
    L = reverb(L, 3.5, 0.4, 3500)[:n]; R = reverb(R, 3.6, 0.4, 3500)[:n]
    m = int(total * SR)
    L[: n - m] += L[m:]; R[: n - m] += R[m:]                           # a cauda volta para o início: emenda invisível
    x = np.stack([L[:m], R[:m]], axis=1)
    return x / np.abs(x).max() * 0.5


if __name__ == '__main__':
    import sys
    so = set(sys.argv[1:])                      # ex.: python canal/gerar-sons.py pop   (refaz só essas categorias)
    for cat, f in EFEITOS.items():
        if so and cat not in so: continue
        for a in ((0, 1, 2) if cat == 'digitar' else (0, 1)):
            gravar_wav(os.path.join(AQUI, 'sons', cat, f'sintetico-{a + 1}.wav'), f(a))
        print('ok', cat)
    if so and 'trilha' not in so: sys.exit(0)
    tmp = os.path.join(AQUI, 'trilhas', '_tmp.wav'); gravar_wav(tmp, trilha(), fade_final=False)
    mp3 = os.path.join(AQUI, 'trilhas', '00-sintetica-pad.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:a', 'libmp3lame', '-b:a', '192k', mp3], check=True)
    os.remove(tmp); print('ok trilha', mp3)
