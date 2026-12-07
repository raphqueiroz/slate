#!/usr/bin/env python3
"""Gera os dois sons do painel (originais, sintetizados aqui): python3 scripts/generate-sounds.py"""
import math, struct, wave, os

TAXA = 44100

def gravar(nome, amostras):
    caminho = os.path.join(os.path.dirname(__file__), '..', 'sounds', nome)
    with wave.open(caminho, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(TAXA)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, a)) * 32767)) for a in amostras))

def nota(freq, dur, ataque=0.004, queda=8.0, inicio=0.0, volume=1.0):
    """Uma nota senoidal com um leve harmônico, ataque curto e queda exponencial."""
    n = int(dur * TAXA)
    out = []
    for i in range(n):
        t = i / TAXA
        env = min(1.0, t / ataque) * math.exp(-queda * t)
        s = math.sin(2 * math.pi * freq * t) + 0.25 * math.sin(2 * math.pi * freq * 2 * t)
        out.append(volume * env * s / 1.25)
    return [0.0] * int(inicio * TAXA) + out

def mistura(*faixas):
    n = max(len(f) for f in faixas)
    return [sum(f[i] if i < len(f) else 0.0 for f in faixas) for i in range(n)]

# Tique: uma nota curta e aguda, quase um toque de madeira.
gravar('tick.wav', nota(1320, 0.09, ataque=0.002, queda=45, volume=0.35))

# Acorde: dó, mi, sol e dó em arpejo rápido, que soam juntos e se apagam devagar.
gravar('chord.wav', mistura(
    nota(523.25, 0.9, queda=4.5, inicio=0.00, volume=0.18),
    nota(659.25, 0.85, queda=4.5, inicio=0.05, volume=0.16),
    nota(783.99, 0.8, queda=4.5, inicio=0.10, volume=0.15),
    nota(1046.5, 0.75, queda=5.0, inicio=0.15, volume=0.12),
))
