#!/usr/bin/env python3
"""Offline BGM + UI Foley. Stdlib wave plus numpy (already on the machine). Peaks stay under 0.85."""

from __future__ import annotations

import math
import wave
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public" / "audio"
PEAK = 0.82


def fade(sig: np.ndarray, ms: float = 5) -> np.ndarray:
    n = min(len(sig), int(SR * ms / 1000))
    if n <= 1:
        return sig
    sig = sig.copy()
    ramp = np.linspace(0, 1, n)
    if sig.ndim == 2:
        ramp = ramp[:, None]
    sig[:n] *= ramp
    sig[-n:] *= ramp[::-1]
    return sig


def write_wav(path: Path, data: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(data, -1, 1)
    if clipped.ndim == 1:
        channels = 1
        pcm = (clipped * 32767).astype(np.int16)
    else:
        channels = clipped.shape[1]
        pcm = (clipped * 32767).astype(np.int16).reshape(-1)
    with wave.open(str(path), "w") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(pcm.tobytes())


def normalize(sig: np.ndarray, peak: float) -> np.ndarray:
    hot = float(np.max(np.abs(sig))) or 1
    return sig * (peak / hot)


def lowpass(noise: np.ndarray, cutoff: float) -> np.ndarray:
    # One-pole. cutoff is roughly Hz.
    coeff = math.exp(-2 * math.pi * cutoff / SR)
    out = np.empty_like(noise)
    state = 0.0
    for i, sample in enumerate(noise):
        state = (1 - coeff) * sample + coeff * state
        out[i] = state
    return out


def add_tone(mix: np.ndarray, freq: float, start: float, length: float, amp: float, decay: float, harmonic: float = 0.18) -> None:
    i0 = int(start * SR)
    i1 = min(len(mix), i0 + int(length * SR))
    if i1 <= i0 or i0 >= len(mix):
        return
    tt = np.arange(i1 - i0) / SR
    env = np.exp(-tt / decay)
    sig = amp * env * (np.sin(2 * math.pi * freq * tt) + harmonic * np.sin(2 * math.pi * freq * 2 * tt + 0.4))
    mix[i0:i1] += fade(sig, 6)


def synth_foley() -> None:
    rng = np.random.default_rng(11)

    def save(name: str, sig: np.ndarray, peak: float = 0.25) -> None:
        write_wav(OUT / name, fade(normalize(sig, peak), 5))

    tt = np.arange(int(0.22 * SR)) / SR
    freq = 720 * np.exp(-tt * 9)
    phase = 2 * math.pi * np.cumsum(freq) / SR
    pop = np.sin(phase) * np.exp(-tt / 0.04) + 0.35 * np.sin(2 * math.pi * 210 * tt) * np.exp(-tt / 0.07)
    save("bubble_pop.wav", pop, 0.28)

    tt = np.arange(int(0.7 * SR)) / SR
    noise = lowpass(rng.uniform(-1, 1, len(tt)), 1800) * np.linspace(0.2, 1, len(tt)) * np.exp(-tt / 0.28)
    chime = 0.45 * np.sin(2 * math.pi * 1480 * tt) * np.exp(-tt / 0.18)
    chime += 0.25 * np.sin(2 * math.pi * 1980 * tt) * np.exp(-(np.maximum(0, tt - 0.08)) / 0.16)
    save("sparkle_whoosh.wav", noise * 0.55 + chime, 0.32)

    tt = np.arange(int(0.09 * SR)) / SR
    tap = np.sin(2 * math.pi * 240 * tt) * np.exp(-tt / 0.02) + 0.45 * np.sin(2 * math.pi * 1680 * tt) * np.exp(-tt / 0.012)
    save("tap.wav", tap, 0.26)

    tt = np.arange(int(0.42 * SR)) / SR
    raw = rng.uniform(-1, 1, len(tt))
    slide = (lowpass(raw, 700) * (1 - tt / 0.42) + lowpass(raw, 2400) * (tt / 0.42))
    slide *= np.sin(np.pi * np.clip(tt / 0.42, 0, 1))
    save("sheet_slide.wav", slide, 0.24)

    land = np.zeros(int(0.45 * SR))
    add_tone(land, 392, 0.0, 0.28, 0.7, 0.07, 0.05)
    add_tone(land, 588, 0.07, 0.3, 0.55, 0.09, 0.08)
    spark = np.arange(len(land)) / SR
    land += 0.15 * np.sin(2 * math.pi * 1760 * spark) * np.exp(-np.maximum(0, spark - 0.08) / 0.05)
    save("icon_land.wav", land, 0.3)

    like = np.zeros(int(0.46 * SR))
    add_tone(like, 660, 0.0, 0.28, 0.55, 0.09, 0.02)
    add_tone(like, 990, 0.09, 0.32, 0.48, 0.11, 0.02)
    save("swipe_like.wav", like, 0.28)

    tt = np.arange(int(0.28 * SR)) / SR
    dislike = lowpass(rng.uniform(-1, 1, len(tt)), 420) * np.exp(-tt / 0.09)
    dislike += 0.35 * np.sin(2 * math.pi * 168 * tt) * np.exp(-tt / 0.08)
    save("swipe_dislike.wav", dislike, 0.22)

    tt = np.arange(int(0.16 * SR)) / SR
    step = lowpass(rng.uniform(-1, 1, len(tt)), 1400) * np.sin(np.pi * np.clip(tt / 0.16, 0, 1)) ** 0.6
    save("swipe_step.wav", step, 0.22)

    unlock = np.zeros(int(0.9 * SR))
    for index, freq in enumerate((523.25, 659.25, 783.99)):
        add_tone(unlock, freq, index * 0.11, 0.55, 0.42, 0.22, 0.04)
    save("recipe_unlock.wav", unlock, 0.3)

    tt = np.arange(int(0.07 * SR)) / SR
    tick = np.sin(2 * math.pi * 1860 * tt) * np.exp(-tt / 0.012) + 0.25 * np.sin(2 * math.pi * 920 * tt) * np.exp(-tt / 0.02)
    save("copy_tick.wav", tick, 0.24)

    tt = np.arange(int(0.9 * SR)) / SR
    sigh = lowpass(rng.uniform(-1, 1, len(tt)), 500) * np.sin(np.pi * np.clip(tt / 0.9, 0, 1))
    sigh += 0.2 * np.sin(2 * math.pi * 220 * np.exp(-tt * 0.4) * tt)
    save("sigh.wav", sigh, 0.2)


def synth_bgm() -> None:
    dur = 75.0
    n = int(SR * dur)
    mix = np.zeros(n)
    beat = 60 / 98
    # Intro: muffled drone + clock ticks, silence from 8.5s.
    tt = np.arange(int(8.5 * SR)) / SR
    drone = 0.08 * np.sin(2 * math.pi * 110 * tt) + 0.05 * np.sin(2 * math.pi * 82.4 * tt)
    drone *= 0.65 + 0.35 * np.sin(2 * math.pi * 0.18 * tt)
    mix[: len(drone)] += drone * np.linspace(0, 1, len(drone))
    tick_at = 0.25
    while tick_at < 8.35:
        add_tone(mix, 1480, tick_at, 0.03, 0.08, 0.01, 0.0)
        add_tone(mix, 220, tick_at, 0.05, 0.05, 0.02, 0.0)
        tick_at += 0.5
    # Fade the last half-beat into silence.
    a, b = int(8.15 * SR), int(8.5 * SR)
    mix[a:b] *= np.linspace(1, 0, b - a)

    chords = [
        (261.63, 329.63, 392.00, 493.88),  # Cmaj7
        (220.00, 261.63, 329.63, 392.00),  # Am7
        (174.61, 220.00, 261.63, 329.63),  # Fmaj7
        (196.00, 246.94, 293.66, 392.00),  # G
    ]
    bar = beat * 4
    start = 9.0
    bar_index = 0
    while start < 68.2:
        tones = chords[bar_index % 4]
        for tone in tones:
            add_tone(mix, tone, start, bar * 0.96, 0.045, 0.85, 0.22)
            add_tone(mix, tone / 2, start, bar * 0.9, 0.05, 0.7, 0.05)
        # Soft guitar plucks on 1 and 3.
        for step in (0, 2):
            when = start + step * beat
            add_tone(mix, tones[0] * 2, when, 0.28, 0.05, 0.09, 0.35)
            add_tone(mix, tones[2] * 2, when + 0.02, 0.22, 0.03, 0.08, 0.2)
        bar_index += 1
        start += bar

    # Drums 9s–68s.
    when = 9.0
    step = 0
    while when < 68.0:
        i0 = int(when * SR)
        length = int(0.16 * SR)
        tt = np.arange(length) / SR
        freq = 150 * np.exp(-tt * 22) + 46
        phase = 2 * math.pi * np.cumsum(freq) / SR
        kick = 0.34 * np.exp(-tt / 0.055) * np.sin(phase)
        end = min(n, i0 + length)
        mix[i0:end] += kick[: end - i0]
        if step % 2 == 1:
            noise = np.random.default_rng(step + 3).uniform(-1, 1, int(0.08 * SR))
            clap = fade(lowpass(noise, 2200) * np.exp(-np.arange(len(noise)) / SR / 0.03), 3) * 0.08
            j1 = min(n, i0 + len(clap))
            mix[i0:j1] += clap[: j1 - i0]
        if step % 2 == 0:
            hat_n = int(0.03 * SR)
            hat = fade(np.random.default_rng(1000 + step).uniform(-1, 1, hat_n) * np.exp(-np.arange(hat_n) / SR / 0.008), 2)
            # crude highpass
            hat = hat - lowpass(hat, 900)
            j1 = min(n, i0 + len(hat))
            mix[i0:j1] += hat[: j1 - i0] * 0.05
        when += beat
        step += 1

    # Outro: warm electric piano + music box, fade to zero at 75s.
    for index, tone in enumerate((261.63, 329.63, 392.00, 493.88)):
        add_tone(mix, tone, 68.0, 6.6, 0.06, 2.4, 0.15)
    box = (1567.98, 1975.53, 2349.32, 1567.98)
    for index, tone in enumerate(box):
        add_tone(mix, tone, 68.4 + index * 0.7, 1.4, 0.035, 0.45, 0.02)
    add_tone(mix, 2093.0, 71.6, 2.2, 0.03, 0.8, 0.0)
    fade_out = np.ones(n)
    a = int(68.0 * SR)
    fade_out[a:] = np.linspace(1, 0, n - a) ** 1.15
    mix *= fade_out
    # Keep the cream-pop section from overwhelming foley: target a gentle bed.
    mix = normalize(mix, 0.42)
    left = mix
    right = np.roll(mix, 320) * 0.92 + mix * 0.08
    stereo = np.stack([left, right], axis=1)
    write_wav(OUT / "bgm.wav", fade(stereo, 12))
    peak = float(np.max(np.abs(stereo)))
    print(f"bgm peak {peak:.3f} duration {dur:.1f}s")


def main() -> None:
    synth_foley()
    synth_bgm()
    print(f"audio → {OUT}")


if __name__ == "__main__":
    main()
