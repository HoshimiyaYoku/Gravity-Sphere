"""Rebuild the original mono PCM samples using only Python's standard library."""

import math
import struct
import wave
from pathlib import Path


RATE = 22050
OUTPUT = Path(__file__).resolve().parents[1] / "src" / "audio" / "clips"
# Partial ratios, relative levels and decay rates of each resonator.
STEEL = [(1, 1, 1), (2.76, 0.48, 1.7), (4.18, 0.22, 2.3)]
BRASS = [(1, 1, 1), (1.98, 0.35, 1.4), (3.12, 0.19, 2)]
GLASS = [(1, 1, 1), (2.41, 0.28, 1.6), (3.87, 0.12, 2.5)]


def render(name, seconds, strikes):
    samples = [0.0] * round(seconds * RATE)
    for onset, frequency, level, decay, partials in strikes:
        start = round(onset * RATE)
        for i in range(start, len(samples)):
            t = (i - start) / RATE
            attack = min(1, t / 0.002)
            samples[i] += level * attack * sum(
                weight * math.exp(-t * damping / decay)
                * math.sin(math.tau * frequency * ratio * t)
                for ratio, weight, damping in partials
            )
    # A short final fade avoids a click when a resonator's tail reaches the cut.
    for i in range(min(160, len(samples))):
        samples[-1 - i] *= i / 160
    assert max(abs(sample) for sample in samples) < 0.85
    with wave.open(str(OUTPUT / (name + ".wav")), "wb") as out:
        out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes(struct.pack(f"<{len(samples)}h", *(round(s * 32767) for s in samples)))


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    render("impact", 0.068, [
        (0, 1360, 0.045, 0.010, STEEL), (0.001, 720, 0.024, 0.006, GLASS),
    ])
    render("rail", 0.13, [
        (0, 470, 0.22, 0.016, STEEL), (0.036, 920, 0.17, 0.019, STEEL),
    ])
    render("catch", 0.18, [
        (0, 680, 0.24, 0.035, BRASS), (0.032, 1060, 0.10, 0.03, STEEL),
    ])
    render("charge", 0.39, [
        (0, 294, 0.25, 0.068, GLASS), (0.10, 495, 0.24, 0.064, GLASS),
    ])
    # Short orchestral stab: low drum, open brass fifth and a detuned string attack.
    render("sector", 0.155, [
        (0, 92, 0.15, 0.038, [(1, 1, 1), (1.51, 0.3, 1.6)]),
        (0.003, 220, 0.12, 0.046, BRASS), (0.005, 330, 0.08, 0.041, BRASS),
        (0.008, 441.5, 0.048, 0.033, [(1, 1, 1), (3, 0.36, 1.2), (5, 0.18, 1.6)]),
    ])
    render("reveal", 0.46, [
        (0, 1080, 0.19, 0.018, STEEL), (0.045, 390, 0.25, 0.095, BRASS),
        (0.047, 655, 0.15, 0.087, GLASS),
    ])
    render("award", 0.76, [
        (0, 326, 0.27, 0.12, BRASS), (0.095, 490, 0.24, 0.12, GLASS),
        (0.19, 733, 0.21, 0.13, BRASS), (0.195, 978, 0.10, 0.12, GLASS),
    ])
    render("spark", 0.23, [(0, 660, 0.13, 0.055, GLASS), (0.045, 990, 0.07, 0.045, BRASS)])
    render("launch", 0.58, [
        (0, 147, 0.21, 0.10, BRASS), (0.065, 220, 0.18, 0.10, BRASS),
        (0.135, 440, 0.14, 0.12, GLASS), (0.205, 587, 0.12, 0.10, GLASS),
    ])
    render("rim", 0.84, [(i * 0.085, hz, 0.095 + i * 0.01, 0.11, GLASS)
                         for i, hz in enumerate([330, 440, 494, 587, 659, 880])])
    render("lock", 0.42, [
        (0, 86, 0.29, 0.07, BRASS), (0.008, 1110, 0.12, 0.036, STEEL),
        (0.034, 294, 0.19, 0.10, BRASS), (0.038, 440, 0.17, 0.096, BRASS),
    ])
    render("cascade", 0.78, [(i * 0.041, hz, 0.125, 0.076, STEEL)
                            for i, hz in enumerate([988, 880, 1175, 740, 988, 659, 880, 587, 740, 494, 440])])
    fanfare = [(i * 0.135, hz, 0.22, 0.15, BRASS)
               for i, hz in enumerate([294, 440, 587, 740, 880, 740, 880, 1175])]
    fanfare += [(0.945, hz, 0.105, 0.32, BRASS) for hz in [147, 294, 440, 740]]
    render("grand", 2.15, fanfare)
