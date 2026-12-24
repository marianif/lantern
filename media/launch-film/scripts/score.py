#!/usr/bin/env python3
"""Lantern launch film score: procedural music bed + aligned UI sound design."""
import os, subprocess, wave, json
import numpy as np
from scipy import signal

SR = 48000
DUR = 30.0
N = int(DUR * SR)
HERE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(HERE, '..', 'assets', 'audio')
os.makedirs(AUD, exist_ok=True)
rng = np.random.default_rng(7)

def M(m):  # midi to Hz
    return 440.0 * 2 ** ((m - 69) / 12.0)

def place(bus, x, t, gain=1.0, pan=0.0):
    """add mono/stereo array x into stereo bus at time t (seconds). pan -1..1"""
    i = int(round(t * SR))
    if i >= len(bus):
        return
    if i < 0:
        x = x[-i:]; i = 0
    n = min(len(x), len(bus) - i)
    if n <= 0:
        return
    if x.ndim == 1:
        l = np.cos((pan + 1) * np.pi / 4) * gain
        r = np.sin((pan + 1) * np.pi / 4) * gain
        bus[i:i+n, 0] += x[:n] * l
        bus[i:i+n, 1] += x[:n] * r
    else:
        bus[i:i+n, 0] += x[:n, 0] * gain
        bus[i:i+n, 1] += x[:n, 1] * gain

def tt(dur):
    return np.arange(int(dur * SR)) / SR

def env_adsr(n, a, d, s, r, dur):
    e = np.ones(n) * s
    na = int(a * SR); nd = int(d * SR); nr = int(r * SR)
    na = min(na, n)
    if na > 0:
        e[:na] = np.linspace(0, 1, na) ** 0.7
    if nd > 0 and na + nd <= n:
        e[na:na+nd] = np.linspace(1, s, nd)
    elif na + nd > n and na < n:
        e[na:] = np.linspace(1, s, n - na)
    if nr > 0 and nr < n:
        e[-nr:] *= np.linspace(1, 0, nr) ** 1.3
    return e

def lowpass(x, fc, order=2):
    sos = signal.butter(order, fc, 'low', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)

def highpass(x, fc, order=2):
    sos = signal.butter(order, fc, 'high', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)

def bandpass(x, f1, f2, order=2):
    sos = signal.butter(order, [f1, f2], 'band', fs=SR, output='sos')
    return signal.sosfilt(sos, x, axis=0)

# ------------------------------------------------------------------ instruments
def pad_note(f, dur, detune=0.0, harm=7, bright=1.0):
    t = tt(dur)
    ph = rng.uniform(0, 2*np.pi, harm)
    x = np.zeros_like(t)
    for k in range(1, harm + 1):
        amp = (1.0 / (k ** 1.35)) * np.exp(-k * 0.11 / bright)
        x += amp * np.sin(2 * np.pi * f * (1 + detune) * k * t + ph[k-1] + 0.12 * np.sin(2*np.pi*0.23*t + k))
    return x

def make_pad(chords, gain_curve):
    bus = np.zeros((N, 2))
    for start, dur, notes in chords:
        for j, m in enumerate(notes):
            f = M(m)
            for ch, det in ((0, -0.0035), (1, 0.0035)):
                lfo = 0.82 + 0.18 * np.sin(2 * np.pi * (0.11 + 0.03 * j) * np.arange(int(dur * SR)) / SR + j)
                x = pad_note(f, dur, det + (0.0005 if ch else -0.0005), harm=6, bright=0.9)
                e = env_adsr(len(x), 0.9, 0.4, 0.86, 1.1, dur)
                x = x * e * lfo * (0.85 + 0.15 * ((j % 3) - 1) * 0.3)
                i = int(start * SR); n = min(len(x), N - i)
                if n > 0:
                    pan = (-0.45 + 0.3 * (j % 3)) if ch == 0 else (0.45 - 0.3 * (j % 3))
                    g = np.cos((pan + 1) * np.pi / 4) * 0.5
                    bus[i:i+n, ch] += x[:n] * g * 0.22
    bus = lowpass(bus, 1650, 2)
    bus = highpass(bus, 150, 2)
    bus *= gain_curve[:, None]
    return bus

def sub_note(f, dur, vel=1.0):
    t = tt(dur)
    e = env_adsr(len(t), 0.012, 0.08, 0.82, 0.07, dur)
    x = np.sin(2*np.pi*f*t) + 0.28 * np.sin(2*np.pi*2*f*t + 0.3) + 0.08 * np.sin(2*np.pi*3*f*t)
    x = np.tanh(x * 1.2) * e * vel
    return x

def make_bass(events):
    bus = np.zeros((N, 2))
    for t0, dur, m, vel in events:
        x = sub_note(M(m), dur, vel)
        place(bus, x, t0, gain=0.5, pan=0)
    return bus

def make_kick(pattern):
    bus = np.zeros((N, 2)); env = np.zeros(N)
    def kick(vel):
        t = tt(0.46)
        f = 44 + 92 * np.exp(-t / 0.032)
        ph = 2 * np.pi * np.cumsum(f) / SR
        body = np.sin(ph) * np.exp(-t / 0.13)
        click = bandpass(rng.standard_normal(len(t)), 1500, 5000) * np.exp(-t / 0.006) * 0.25
        x = np.tanh((body + click) * 1.6) * vel
        return x
    for t0, vel in pattern:
        x = kick(vel)
        place(bus, x, t0, 1.0, 0.0)
        i = int(t0 * SR); n = min(len(x), N - i)
        if n > 0:
            env[i:i+n] = np.maximum(env[i:i+n], np.abs(x[:n]))
    # smooth sidechain envelope
    k = np.hanning(int(0.3 * SR)); k /= k.sum()
    scc = np.convolve(np.maximum(env, 0), k, mode='same')
    scc = np.clip(scc * 2.6, 0, 1)
    return bus, scc

def snap(t0, kind='clap', vel=1.0):
    t = tt(0.34 if kind == 'clap' else 0.28)
    if kind == 'clap':
        n = bandpass(rng.standard_normal(len(t)), 900, 3600, 2)
        env = np.zeros_like(t)
        for d in (0.0, 0.011, 0.023, 0.04):
            k = t >= d
            env[k] += np.exp(-(t[k] - d) / 0.055) * (0.6 if d else 1.0)
        body = np.sin(2 * np.pi * 185 * t) * np.exp(-t / 0.045) * 0.5
        x = n * env * 0.7 + body
        return np.tanh(x * vel * 1.4)
    else:
        n = bandpass(rng.standard_normal(len(t)), 1600, 5200, 2)
        env = np.exp(-t / 0.035)
        body = np.sin(2 * np.pi * 420 * t) * np.exp(-t / 0.02) * 0.35
        return (n * env * 0.8 + body) * vel

def make_hats(pattern, open_pattern):
    bus = np.zeros((N, 2))
    for t0, vel in pattern:
        t = tt(0.07)
        x = highpass(rng.standard_normal(len(t)), 7200, 2) * np.exp(-t / 0.014)
        place(bus, x, t0, gain=vel * 0.55, pan=0.12 if int(t0 * 8) % 2 else -0.1)
    for t0, vel in open_pattern:
        t = tt(0.22)
        x = highpass(rng.standard_normal(len(t)), 6500, 2) * np.exp(-t / 0.06)
        place(bus, x, t0, gain=vel * 0.4, pan=-0.18)
    return bus

def pluck_note(f, dur=0.9, idx=3.2, ratio=2.0):
    t = tt(dur)
    mod_env = np.exp(-t / 0.09) * idx
    car = np.sin(2 * np.pi * f * t + np.sin(2 * np.pi * f * ratio * t) * mod_env)
    body = 0.65 * np.sin(2 * np.pi * f * t)
    amp = np.exp(-t / 0.24) * (1 - np.exp(-t / 0.004))
    x = (car * 0.7 + body) * amp
    return x

def make_plucks(events):
    bus = np.zeros((N, 2))
    wet = np.zeros((N, 2))
    for t0, m, vel, pan in events:
        x = pluck_note(M(m), dur=1.1, idx=2.8 + 1.2 * vel, ratio=2.0 if m < 80 else 3.0)
        place(bus, x, t0, gain=0.42 * vel, pan=pan)
        place(wet, x, t0, gain=0.42 * vel, pan=pan)
    # ping-pong delay
    d1 = int(0.375 * SR); d2 = int(0.75 * SR)
    out = bus.copy()
    out[d1:, 0] += bus[:-d1, 1] * 0.34
    out[d1:, 1] += bus[:-d1, 0] * 0.34
    out[d2:, 0] += bus[:-d2, 0] * 0.16
    out[d2:, 1] += bus[:-d2, 1] * 0.16
    return out, wet

def make_bell(events):
    bus = np.zeros((N, 2))
    for t0, m, vel, pan in events:
        f = M(m)
        t = tt(2.2)
        x = (np.sin(2*np.pi*f*t) + 0.32*np.sin(2*np.pi*2.01*f*t) + 0.16*np.sin(2*np.pi*3.99*f*t)) * np.exp(-t / 0.85) * (1 - np.exp(-t / 0.003))
        place(bus, x, t0, gain=0.22 * vel, pan=pan)
    return bus

def make_riser(t0, t1):
    n = int((t1 - t0) * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    # sweeping bandpass via two static blends
    out = np.zeros((n, 2))
    cuts = np.geomspace(350, 5500, 8)
    for j, fc in enumerate(cuts):
        seg = np.zeros(n)
        w = np.exp(-((t / (t1 - t0)) * (len(cuts) - 1) - j) ** 2 / 0.9)
        sos = signal.butter(2, [fc * 0.7, fc * 1.4], 'band', fs=SR, output='sos')
        out[:, 0] += signal.sosfilt(sos, x, ) * w
        out[:, 1] += signal.sosfilt(sos, x[::-1])[::-1] * w
    amp = (t / (t1 - t0)) ** 2.2
    amp *= np.clip((t1 - t0 - t) / 0.03, 0, 1)
    return out * amp[:, None] * 0.5

def reverb(x, tau=0.5, length=2.4, wet=0.5, pre=0.02, lp=6500):
    n = int(length * SR)
    t = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-t / tau)[:, None]
    ir = lowpass(ir, lp, 2)
    ir[:int(pre * SR)] *= 0.0
    ir /= np.sqrt((ir ** 2).sum(axis=0)).mean()
    out = np.zeros_like(x)
    for ch in range(2):
        y = signal.fftconvolve(x[:, ch], ir[:, ch], mode='full')[:len(x)]
        out[:, ch] = y
    return out * wet

# ------------------------------------------------------------------ arrangement
BARS = lambda b: (b - 1) * 2.0  # bar n (1-based) start seconds
CH = {
    'D':  ([38, 57, 62, 66, 69, 73], [74, 78, 81, 85, 88], 38),
    'Bm': ([47, 57, 62, 66, 69, 73], [71, 74, 78, 81, 85], 35),
    'G':  ([43, 59, 62, 66, 69, 74], [67, 71, 74, 78, 81], 31),
    'A':  ([45, 57, 61, 66, 69, 71], [69, 73, 76, 78, 83], 33),
    'Em': ([40, 59, 62, 66, 71, 74], [64, 67, 71, 74, 78], 40),
}
prog = {1: 'D', 2: 'Bm', 3: 'Bm', 4: 'Bm', 5: 'G', 6: 'A', 7: 'D', 8: 'D', 9: 'Bm', 10: 'A', 11: 'Em', 12: 'A', 13: 'D', 14: 'D', 15: 'D'}

# pad chords
chords = []
for b in range(1, 16):
    name = prog[b]
    notes = CH[name][0]
    if b in (1, 2): notes = notes[:5]
    start = BARS(b) - 0.25 if b > 1 else 0.0
    dur = 2.0 + 0.75 + (0.4 if b == 1 else 0)
    chords.append((max(0.0, start), dur, notes))
# pad gain curve by section
tfull = np.arange(N) / SR
pg = np.ones(N) * 0.55
pg = np.where(tfull < 4.0, 0.85, pg)
pg = np.where((tfull >= 4.0) & (tfull < 12.0), 0.52, pg)
pg = np.where((tfull >= 12.0) & (tfull < 20.0), 0.6, pg)
pg = np.where((tfull >= 20.0) & (tfull < 24.0), 0.62, pg)
pg = np.where(tfull >= 24.0, 0.74, pg)
# fade out
tail = np.clip((29.6 - tfull) / 1.8, 0, 1)
pg *= np.where(tfull > 27.8, tail, 1.0)
pad = make_pad(chords, pg)

# bass events (t0, dur, midi, vel)
bass_ev = [(1.2, 2.6, 38, 0.5)]  # intro soft sub
for b in range(3, 7):
    r = CH[prog[b]][2]; s = BARS(b)
    for off, d, add, v in [(0.0, 0.55, 0, 1.0), (0.75, 0.33, 0, 0.8), (1.25, 0.28, 0, 0.85), (1.75, 0.2, 12, 0.7)]:
        bass_ev.append((s + off, d, r + add, v))
for b in range(7, 13):
    r = CH[prog[b]][2]; s = BARS(b)
    if b == 12:
        evs = [(0.0, 0.5, 0, 1.0), (0.75, 0.22, 0, 0.8), (1.0, 0.35, 0, 0.9), (1.5, 0.24, 12, 0.85), (1.75, 0.22, 12, 0.8)]
    else:
        evs = [(0.0, 0.52, 0, 1.0), (0.75, 0.22, 0, 0.8), (1.0, 0.36, 0, 0.9), (1.5, 0.24, 12, 0.82), (1.75, 0.22, 7, 0.75)]
    for off, d, add, v in evs:
        bass_ev.append((s + off, d, r + add, v))
# endcard bass
for b in (13, 14, 15):
    s = BARS(b)
    if b == 13:
        bass_ev += [(s, 0.9, 38, 1.05), (s + 1.0, 0.5, 38, 0.85), (s + 1.5, 0.25, 45, 0.7), (s + 1.75, 0.22, 38, 0.7)]
    elif b == 14:
        bass_ev += [(s, 0.7, 38, 0.95), (s + 0.75, 0.22, 38, 0.75), (s + 1.0, 0.4, 38, 0.85), (s + 1.5, 0.25, 45, 0.75), (s + 1.75, 0.22, 38, 0.65)]
    else:
        bass_ev += [(s, 1.2, 38, 0.85), (s + 1.25, 0.5, 45, 0.55), (s + 1.75, 0.25, 38, 0.45)]
bass = make_bass(bass_ev)

# kicks & snares
kick_ev = []
snare_ev = []
for b in range(3, 7):
    s = BARS(b)
    kick_ev += [(s + 0.0, 0.95), (s + 0.75, 0.6)]
    snare_ev += [(s + 1.0, 'rim', 0.7)]
for b in range(7, 13):
    s = BARS(b)
    kick_ev += [(s + 0.0, 1.0), (s + 0.75, 0.72), (s + 1.5, 0.55)]
    snare_ev += [(s + 1.0, 'clap', 0.9)]
    if b in (11, 12):
        snare_ev += [(s + 1.75, 'rim', 0.55)]
for b in (13, 14, 15):
    s = BARS(b)
    kick_ev += [(s + 0.0, 0.95), (s + 1.0, 0.62)]
    if b < 15:
        kick_ev += [(s + 0.75, 0.5)]
        snare_ev += [(s + 1.0, 'clap', 0.7)]
    else:
        snare_ev += [(s + 1.0, 'rim', 0.45)]
kick_bus, sidechain = make_kick(kick_ev)
snare_bus = np.zeros((N, 2))
for t0, kind, vel in snare_ev:
    x = snap(t0, kind, vel)
    place(snare_bus, x, t0, gain=0.42, pan=-0.05)

# hats
hat_ev, ohat_ev = [], []
for b in range(3, 7):
    s = BARS(b)
    for i in range(8):
        hat_ev.append((s + i * 0.25, 0.42 + (0.2 if i % 2 == 1 else 0.0) + rng.uniform(-0.05, 0.05)))
for b in range(7, 13):
    s = BARS(b)
    for i in range(16):
        v = 0.22 + (0.34 if i % 4 == 0 else 0.0) + (0.16 if i % 4 == 2 else 0.0) + rng.uniform(-0.04, 0.04)
        hat_ev.append((s + i * 0.125, max(0.08, v)))
    for off in (0.75, 1.75):
        ohat_ev.append((s + off, 0.6 if b >= 11 else 0.45))
for b in (13, 14):
    s = BARS(b)
    for i in range(8):
        hat_ev.append((s + i * 0.25, 0.3 + (0.14 if i % 2 == 1 else 0.0)))
    ohat_ev.append((s + 0.75, 0.35))
hats = make_hats(hat_ev, ohat_ev)

# pluck arps
pl_ev = []   # (t, midi, vel, pan)
arp8 = [0, 2, 1, 3, 2, 4, 3, 2]
arp16 = [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1, 2, 4, 5, 3]
def pan_for(i):
    return (-0.42, 0.2, 0.42, -0.15, 0.1, -0.35, 0.35, 0.0)[i % 8]
for b in range(3, 7):
    s = BARS(b); pool = CH[prog[b]][1]
    for i, k in enumerate(arp8[:6]):
        if b in (3, 4) and i in (4, 5):
            continue
        m = pool[min(k, len(pool) - 1)] - 12
        pl_ev.append((s + i * 0.25, m + 12, 0.62 + 0.12 * (i % 2), pan_for(i)))
for b in range(7, 13):
    s = BARS(b); pool = CH[prog[b]][1]
    seq = arp16 if b != 12 else arp16[:12]
    for i, k in enumerate(seq):
        if b == 12 and i >= 10:
            break
        m = pool[min(k, len(pool) - 1)]
        vel = 0.58 + (0.2 if i % 4 == 0 else 0.0) + (0.1 if i % 4 == 2 else 0.0)
        pl_ev.append((s + i * 0.125, m, vel, pan_for(i)))
# endcard melody
end_mel = [
    (24.0, 74, 0.9, -0.15), (24.5, 78, 0.7, 0.2), (25.0, 81, 0.85, -0.1), (25.5, 78, 0.65, 0.25), (26.0, 76, 0.6, 0.05),
    (26.5, 74, 0.75, -0.2), (27.0, 81, 0.7, 0.15), (27.5, 78, 0.6, -0.05), (28.0, 76, 0.55, 0.2), (28.5, 78, 0.5, -0.15),
    (29.0, 74, 0.45, 0.0),
]
for t0, m, v, p in end_mel:
    pl_ev.append((t0, m, v, p))
plucks, pluck_wet = make_plucks(pl_ev)

# bells (intro + endcard)
bell_ev = [(0.6, 81, 0.7, -0.2), (1.6, 78, 0.55, 0.25), (2.6, 76, 0.6, -0.1), (3.4, 74, 0.55, 0.15),
           (24.0, 86, 0.75, 0.2), (24.5, 90, 0.5, -0.25), (25.0, 86, 0.55, 0.1), (26.0, 88, 0.5, -0.15), (28.0, 81, 0.5, 0.1)]
bells = make_bell(bell_ev)

# sidechain ducking for pad/plucks/bells (light)
duck = 1 - 0.34 * sidechain
pad *= duck[:, None]
plucks *= (0.55 + 0.45 * duck)[:, None]
bells *= (0.65 + 0.35 * duck)[:, None]

# endcard impact: sub boom + airy crash
imp = np.zeros((N, 2))
t = tt(1.8)
boom = np.sin(2 * np.pi * (40 + 38 * np.exp(-t / 0.09)) * t) * np.exp(-t / 0.55)
place(imp, boom, 24.0, gain=0.55)
crash = highpass(rng.standard_normal((int(1.8 * SR), 2)), 2500, 2) * np.exp(-tt(1.8) / 0.5)[:, None]
imp[int(24.0 * SR):int(24.0 * SR) + len(crash)] += crash * 0.09

# riser 22.55 -> 24.0
riser = make_riser(22.55, 23.98)

# sends -> reverb
send = pad * 0.35 + pluck_wet * 0.6 + bells * 0.9 + snare_bus * 0.25 + np.pad(riser, ((int(22.55 * SR), N - int(22.55 * SR) - len(riser)), (0, 0))) * 0.25
wet = reverb(send, tau=0.55, length=2.4, wet=1.0, pre=0.025)

riser_bus = np.zeros((N, 2)); riser_bus[int(22.55 * SR):int(22.55 * SR) + len(riser)] = riser
music = pad * 0.70 + bass * 0.84 + kick_bus * 0.60 + snare_bus * 0.95 + hats * 1.95 + plucks * 1.05 + bells * 1.05 + imp + riser_bus + wet * 0.55
# tone: low cut rumble, add air/presence, tame sub slightly
music = highpass(music, 30, 2)
music = music + 0.34 * highpass(music, 3200, 1) + 0.12 * bandpass(music, 700, 2200, 1)

# gentle intro fade in and end fade
fade = np.ones(N)
fi = int(0.25 * SR); fade[:fi] = np.linspace(0, 1, fi) ** 0.8
fo = int(1.4 * SR); fade[-fo:] = np.linspace(1, 0, fo) ** 1.2
music *= fade[:, None]

# soft saturation + normalize peak to -3 dBFS
music = np.tanh(music * 1.15) / 1.15
peak = np.abs(music).max()
music = music / peak * 0.72

def write_wav(path, x):
    y = np.clip(x, -1, 1)
    pcm = (y * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())

write_wav(os.path.join(AUD, 'music.wav'), music)
print('music peak', float(np.abs(music).max()), 'rms', float(np.sqrt((music**2).mean())))

# ------------------------------------------------------------------ SFX
RAW = os.path.join(AUD, 'raw')
def load_sample(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(RAW, name + '.mp3'), '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

samples = {}
for nm in ['click', 'tick_box', 'latch', 'whoosh', 'pop', 'riser', 'impact', 'flip']:
    x = load_sample(nm)
    env = np.abs(x)
    k = int(0.008 * SR); sm = np.convolve(env, np.ones(k) / k, mode='same')
    pk = int(np.argmax(sm)); peak_t = pk / SR
    # trim: start a little before onset, end when decayed
    thr = env.max() * 0.02
    after = np.where(env[pk:] < thr)[0]
    end = pk + (after[0] if len(after) else len(x) - pk)
    end = min(len(x), end + int(0.12 * SR))
    on = int(np.argmax(env > 0.08 * env.max()))
    start = max(0, on - int(0.012 * SR))
    seg = x[start:end].copy()
    seg[-min(len(seg), int(0.05 * SR)):] *= np.linspace(1, 0, min(len(seg), int(0.05 * SR)))
    samples[nm] = {'x': seg, 'peak': peak_t - start / SR}

def variant(name, rate):
    s = samples[name]
    x = s['x']
    if abs(rate - 1.0) < 1e-3:
        return x, s['peak']
    n = int(len(x) / rate)
    xi = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)
    return xi, s['peak'] / rate

sfx = np.zeros((N, 2))
def add_sfx(name, t_event, gain=1.0, rate=1.0, pan=0.0, align=0.0167):
    x, peak = variant(name, rate)
    start = t_event + align - peak
    place(sfx, x, max(0.0, start), gain=gain, pan=pan)

# --- common timings (mirrors film.js) ---
# intro
add_sfx('whoosh', 0.06, 0.30, 0.85); add_sfx('whoosh', 0.44, 0.62, 0.95); add_sfx('latch', 1.02, 0.5, 1.0)
for i, t in enumerate([0.92, 0.98, 1.04, 1.10]): add_sfx('tick_box', t, 0.42, 1.0 + 0.02 * i)
for i, t in enumerate([1.16, 1.21, 1.26, 1.31]): add_sfx('tick_box', t, 0.38, 1.04 - 0.015 * i)
add_sfx('pop', 1.36, 0.34, 1.0); add_sfx('tick_box', 1.26, 0.3, 0.95)
for i, t in enumerate([1.53, 1.60, 1.67, 1.74, 1.81, 1.88]): add_sfx('tick_box', t, 0.24 + 0.02 * i, 0.96 + 0.02 * (i % 3))
add_sfx('pop', 1.88, 0.26, 0.9)
# act 2
add_sfx('whoosh', 4.04, 0.45, 1.0); add_sfx('tick_box', 4.2, 0.32, 1.05); add_sfx('whoosh', 4.64, 0.26, 1.05)
add_sfx('click', 5.24, 0.62, 1.0); add_sfx('flip', 5.3, 0.55, 0.92); add_sfx('tick_box', 5.42, 0.32, 1.0)
for i in range(6): add_sfx('tick_box', 5.5 + i * 0.052, 0.18, 1.1 + 0.015 * i, pan=0.1)
add_sfx('click', 6.16, 0.58, 1.04); add_sfx('flip', 6.22, 0.5, 0.96)
for i in range(3): add_sfx('tick_box', 6.52 + i * 0.07, 0.3, 0.94 + 0.04 * i)
add_sfx('click', 7.06, 0.58, 0.98); add_sfx('flip', 7.12, 0.5, 0.9); add_sfx('tick_box', 7.3, 0.28, 0.9)
add_sfx('whoosh', 7.84, 0.38, 0.92)
for i in range(4):
    add_sfx('tick_box', 8.06 + i * 0.075, 0.36, 0.9 + 0.03 * i); add_sfx('pop', 8.13 + i * 0.075, 0.26, 1.06 - 0.02 * i, pan=0.15)
add_sfx('whoosh', 9.22, 0.34, 1.05)
add_sfx('click', 9.82, 0.58, 1.0); add_sfx('flip', 9.88, 0.5, 1.02)
for i in range(5): add_sfx('tick_box', 9.98 + i * 0.047, 0.24, 0.95 + 0.02 * (i % 3))
# act 3
add_sfx('whoosh', 11.86, 0.5, 0.9, pan=0.2); add_sfx('latch', 12.5, 0.8, 1.0, pan=0.15); add_sfx('pop', 12.54, 0.46, 1.02, pan=0.1)
add_sfx('pop', 12.66, 0.34, 1.18); add_sfx('tick_box', 12.82, 0.3, 1.0); add_sfx('tick_box', 12.88, 0.26, 1.08)
add_sfx('pop', 12.98, 0.28, 1.12, pan=0.2); add_sfx('pop', 13.06, 0.3, 0.97, pan=-0.15); add_sfx('pop', 13.13, 0.28, 1.05, pan=0); add_sfx('pop', 13.2, 0.32, 1.14, pan=0.2); add_sfx('tick_box', 13.45, 0.26, 1.02)
add_sfx('whoosh', 13.8, 0.36, 0.95)
add_sfx('click', 14.56, 0.6, 1.0); add_sfx('tick_box', 14.62, 0.3, 0.92); add_sfx('tick_box', 14.86, 0.28, 1.02)
add_sfx('click', 15.08, 0.56, 1.02); add_sfx('flip', 15.18, 0.52, 1.0); add_sfx('flip', 15.22, 0.46, 1.08); add_sfx('flip', 15.26, 0.4, 1.15)
add_sfx('click', 15.54, 0.56, 0.98); add_sfx('flip', 15.62, 0.5, 0.94); add_sfx('flip', 15.66, 0.44, 1.0)
add_sfx('whoosh', 15.9, 0.4, 0.9)
add_sfx('tick_box', 16.36, 0.34, 0.95, pan=-0.2); add_sfx('tick_box', 16.82, 0.34, 1.0, pan=-0.2)
add_sfx('pop', 17.24, 0.32, 1.12, pan=0.15); add_sfx('tick_box', 17.32, 0.34, 1.04, pan=-0.2)
add_sfx('whoosh', 18.14, 0.36, 1.0)
# act 4
add_sfx('tick_box', 18.78, 0.3, 1.0); add_sfx('tick_box', 19.02, 0.22, 0.92)
for t0, rate in [(19.14, 1.0), (19.48, 1.04), (19.88, 0.98), (20.28, 1.02), (20.64, 0.96), (20.98, 1.0), (21.32, 1.04), (22.3, 0.98), (23.24, 1.02)]:
    add_sfx('click', t0, 0.6, rate, pan=-0.05)
add_sfx('tick_box', 19.2, 0.26, 0.9); add_sfx('tick_box', 19.54, 0.26, 1.0); add_sfx('flip', 19.92, 0.36, 0.82, pan=0.2)
add_sfx('flip', 20.31, 0.3, 0.92, pan=0.2); add_sfx('tick_box', 20.7, 0.26, 0.94); add_sfx('tick_box', 21.04, 0.26, 1.0)
add_sfx('tick_box', 21.38, 0.28, 0.94); add_sfx('pop', 21.58, 0.26, 0.88); add_sfx('pop', 21.66, 0.28, 1.0)
add_sfx('pop', 22.36, 0.36, 1.05, pan=-0.1); add_sfx('tick_box', 22.42, 0.3, 1.0)
for i, t0 in enumerate([22.68, 22.80, 22.92, 23.04]):
    add_sfx('click', t0, 0.5, 1.0 + 0.02 * i, pan=-0.1 + 0.07 * i); add_sfx('pop', t0 + 0.03, 0.26, 1.1 + 0.05 * i, pan=-0.05 + 0.08 * i)
add_sfx('flip', 23.3, 0.45, 1.05); add_sfx('pop', 23.32, 0.3, 1.0, pan=0.2); add_sfx('tick_box', 23.4, 0.26, 1.05)
add_sfx('whoosh', 23.42, 0.42, 0.95)
# endcard
add_sfx('impact', 24.0, 0.85, 1.0); add_sfx('pop', 24.07, 0.4, 0.9, pan=-0.1); add_sfx('tick_box', 24.32, 0.34, 0.95); add_sfx('flip', 24.38, 0.3, 0.9, pan=-0.1)
for i, t0 in enumerate([24.5, 24.575, 24.65, 24.725]): add_sfx('tick_box', t0, 0.24, 0.96 + 0.03 * i)
add_sfx('flip', 24.94, 0.34, 0.85); add_sfx('pop', 25.3, 0.38, 0.95); add_sfx('tick_box', 25.5, 0.26, 0.95); add_sfx('tick_box', 25.66, 0.2, 1.05); add_sfx('flip', 25.74, 0.28, 0.92)
add_sfx('tick_box', 26.62, 0.24, 1.1)

# reverb tail for sfx (short airy space) - send to light reverb
sfx_wet = reverb(sfx * 0.22, tau=0.35, length=1.2, wet=1.0, pre=0.015, lp=5500)
sfx_out = sfx + sfx_wet * 0.35

# keep hero portion + master limits
def limiter(x, ceiling=0.92):
    return np.tanh(x / ceiling) * ceiling

write_wav(os.path.join(AUD, 'sfx.wav'), np.clip(sfx_out, -1, 1))
print('sfx peak', float(np.abs(sfx_out).max()), 'rms', float(np.sqrt((sfx_out**2).mean())))

# premix (music + sfx) for master
mix = music * 0.9 + sfx_out * 1.18
mix = limiter(mix, 0.9)
write_wav(os.path.join(AUD, 'mix.wav'), mix)
print('mix peak', float(np.abs(mix).max()), 'rms', float(np.sqrt((mix**2).mean())))

# hero cut 0..24s with gentle fade-out at the end (music resolves on the 24.0 hit)
hero = mix[:int(24.0 * SR)].copy()
fo = int(0.55 * SR); hero[-fo:] *= (np.linspace(1, 0, fo) ** 1.4)[:, None]
fi = int(0.12 * SR); hero[:fi] *= np.linspace(0, 1, fi)[:, None]
write_wav(os.path.join(AUD, 'hero.wav'), hero)
print('hero rms', float(np.sqrt((hero**2).mean())))
