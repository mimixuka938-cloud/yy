#!/usr/bin/env python3
"""Render the project's original classroom adventure score. No sampled audio.

The note score, orchestration and seeded percussion below are original to this
project. NumPy/SciPy synthesize instruments offline; FFmpeg encodes the rendered
performances. Browser playback uses these recordings, not a series of beeps.
"""
from pathlib import Path
import argparse
import json
import math
import subprocess
import tempfile
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 32000
RNG = np.random.default_rng(731927)
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'audio'


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def fade(x, attack=.008, release=.06):
    x = np.asarray(x, dtype=np.float64)
    a, r = min(len(x), int(attack * SR)), min(len(x), int(release * SR))
    if a:
        x[:a] *= np.sin(np.linspace(0, math.pi / 2, a)) ** 2
    if r:
        x[-r:] *= np.cos(np.linspace(0, math.pi / 2, r)) ** 2
    return x


def note(kind, pitch, length, velocity=1):
    n = max(1, int(length * SR))
    t = np.arange(n) / SR
    f = midi(pitch)
    if kind == 'pluck':
        x = sum(np.sin(2 * math.pi * f * h * t + .06 * h) / h ** 1.6
                * np.exp(-t * (3.0 + h * .55)) for h in [1, 2, 3, 4, 6, 8])
        x += .09 * RNG.normal(size=n) * np.exp(-t * 85)
        x = fade(x, .002, .08)
    elif kind == 'bell':
        x = np.sin(2 * math.pi * f * t + 2.4 * np.exp(-t * 7)
                   * np.sin(2 * math.pi * f * 2.01 * t)) * np.exp(-t * 3.2)
        x += .18 * np.sin(2 * math.pi * f * 3.99 * t) * np.exp(-t * 7.5)
        x = fade(x, .004, .1)
    elif kind == 'pad':
        x = np.zeros(n)
        for h, a in [(1, .54), (2, .21), (3, .11), (4, .055), (5, .025)]:
            x += a * (np.sin(2 * math.pi * (f * h - .42) * t)
                      + np.sin(2 * math.pi * (f * h + .42) * t)) * .5
        x *= .92 + .08 * np.sin(2 * math.pi * .7 * t)
        x = fade(x, min(.32, length / 5), min(.48, length / 4))
    else:  # A round bass with enough upper harmonics for small TV speakers.
        x = np.sin(2 * math.pi * f * t) + .22 * np.sin(2 * math.pi * f * 2 * t)
        x += .08 * np.sin(2 * math.pi * f * 3 * t)
        x *= np.exp(-t * 1.7)
        x = fade(x, .008, .09)
    return x * velocity


def drum(kind, length=.22):
    n = int(length * SR)
    t = np.arange(n) / SR
    noise = RNG.normal(size=n)
    if kind == 'kick':
        frequency = 54 + 110 * np.exp(-t * 32)
        x = np.sin(2 * math.pi * np.cumsum(frequency) / SR) * np.exp(-t * 16)
        x += .14 * noise * np.exp(-t * 125)
    elif kind == 'snare':
        filtered = sosfilt(butter(2, [850, 6800], btype='bandpass', fs=SR, output='sos'), noise)
        x = .65 * filtered * np.exp(-t * 24) + .24 * np.sin(2 * math.pi * 185 * t) * np.exp(-t * 30)
    elif kind == 'wood':
        x = (.65 * np.sin(2 * math.pi * 1030 * t) + .28 * np.sin(2 * math.pi * 1480 * t)) * np.exp(-t * 74)
    else:
        filtered = sosfilt(butter(2, [4000, 11000], btype='bandpass', fs=SR, output='sos'), noise)
        x = filtered * np.exp(-t * 65)
    return fade(x, .0015, .025)


def empty(seconds):
    return np.zeros((int(seconds * SR), 2), dtype=np.float64)


def add(track, sound, at, volume=1, pan=0):
    start = int(at * SR)
    if start < 0:
        sound = sound[-start:]
        start = 0
    end = min(len(track), start + len(sound))
    if end <= start:
        return
    pan = max(-1, min(1, pan))
    left, right = math.sqrt((1 - pan) / 2), math.sqrt((1 + pan) / 2)
    track[start:end, 0] += sound[:end - start] * volume * left
    track[start:end, 1] += sound[:end - start] * volume * right


def room(track, strength=.16, wrap=False):
    wet = track.copy()
    for delay, gain, reverse in [(0.073, .58, True), (.127, .42, False), (.219, .28, True), (.367, .17, False)]:
        shift = int(delay * SR)
        src = track[:, ::-1] if reverse else track
        if wrap:
            wet += np.roll(src, shift, axis=0) * strength * gain
        else:
            wet[shift:] += src[:-shift] * strength * gain
    return wet


def master(track, ceiling=.76):
    track = np.tanh(track * 1.14)
    peak = float(np.max(np.abs(track))) or 1
    return track * min(1.7, ceiling / peak)


def render_lobby():
    """16 original bars at 120 BPM, D minor with an open adventure melody."""
    score = empty(32)
    chords = [([50, 57, 62, 65], 38), ([46, 53, 58, 62], 34),
              ([43, 50, 58, 62], 31), ([45, 52, 57, 61], 33)]
    melody = [
        [(0, 74), (.75, 77), (1.5, 76), (2.5, 69), (3.25, 72)],
        [(0, 74), (1.0, 69), (1.75, 65), (2.75, 67)],
        [(0, 70), (.75, 74), (1.5, 77), (2.5, 74), (3.25, 72)],
        [(.5, 69), (1.5, 73), (2.25, 76), (3.0, 73)],
    ]
    for bar in range(16):
        at = bar * 2
        chord, bass = chords[(bar // 2) % 4]
        for j, pitch in enumerate(chord):
            add(score, note('pad', pitch, 2.0), at, .052, (j - 1.5) * .18)
        for beat in [0, 2]:
            add(score, note('bass', bass, .58), at + beat * .5, .15)
        arpeggio = [chord[1] + 12, chord[2] + 12, chord[3] + 12, chord[2] + 12]
        for j, pitch in enumerate(arpeggio):
            add(score, note('pluck', pitch, .65), at + (.25 + j) * .5, .105, [-.3, .1, .3, -.1][j])
        phrase = melody[(bar // 2) % 4]
        if bar >= 8:
            phrase = [(beat, pitch + (12 if bar in [10, 14] and beat >= 2.5 else 0)) for beat, pitch in phrase]
        for beat, pitch in phrase:
            if bar % 2 == 0 or beat < 2.5:
                add(score, note('bell', pitch, 1.2), at + beat * .5, .092, .12 * math.sin(bar))
        for beat in [0, 2]:
            add(score, drum('kick'), at + beat * .5, .13)
        for beat in [1, 3]:
            add(score, drum('wood', .12), at + beat * .5, .055, -.08)
        for eighth in range(8):
            add(score, drum('shaker', .09), at + eighth * .25, .025 if eighth % 2 else .018, .2 * (-1) ** eighth)
    score = master(room(score, .18, wrap=True), .68)
    # A tiny zero crossing fade prevents a pop at the loop boundary; the phrase
    # itself resolves from A to D on the next first beat.
    for ch in range(2):
        score[:, ch] = fade(score[:, ch], .008, .018)
    return score


def render_spin(length=7):
    scale = length / 7
    body, rhythm, air = empty(length), empty(length), empty(length)
    progression = [([50, 57, 62, 65], 38), ([46, 53, 58, 62], 34), ([45, 52, 57, 61], 33)]
    for j, (chord, bass) in enumerate(progression):
        at = [.18, 2.15, 4.1][j] * scale
        duration = [2.05, 2.05, 1.55][j] * scale
        for i, pitch in enumerate(chord):
            add(body, note('pad', pitch, duration), at, .085, (i - 1.5) * .17)
        add(body, note('bass', bass, duration), at, .23)
    motif = [62, 69, 74, 77, 76, 74, 81, 77, 73, 76, 81, 85]
    for i, pitch in enumerate(motif):
        at = (.85 + i * .34) * scale
        add(body, note('pluck', pitch, min(.85, .7 * scale + .2)), at, .16, .25 * (-1) ** i)
        if i in [3, 7, 11]:
            add(air, note('bell', pitch + 12, .75), at, .065, .35)
    for i in range(10):
        at = (.85 + i * .45) * scale
        volume = .24 if at / scale < 3.85 else .24 * max(.2, (5.65 - at / scale) / 1.8)
        add(rhythm, drum('kick'), at, volume)
        add(rhythm, drum('shaker', .1), at + .225 * scale, .06, -.2)
        if i % 2:
            add(rhythm, drum('snare'), at, volume * .52, .1)
    n = int(5.45 * scale * SR)
    t = np.arange(n) / SR
    noise = sosfilt(butter(2, [1800, 7500], btype='bandpass', fs=SR, output='sos'), RNG.normal(size=n))
    envelope = np.sin(np.linspace(0, math.pi / 2, n)) ** 2
    noise = fade(noise * envelope, .2 * scale, .24 * scale)
    add(air, noise, .18 * scale, .058, .18)
    # A short musical breathing space starts at the actual stop, before reveal.
    end = int(5.65 * scale * SR)
    for track in [body, rhythm, air]:
        if end < len(track):
            for ch in range(2):
                track[:end, ch] = fade(track[:end, ch], .01, .12 * scale)
            track[end:] = 0
    tracks = [room(body, .13), room(rhythm, .08), room(air, .17)]
    common = .78 / max(float(np.max(np.abs(sum(tracks)))), .01)
    return [np.tanh(track * common) for track in tracks]


def cue(kind):
    durations = {'click': .12, 'tick': .10, 'stop': .42, 'page': .25,
                 'reveal': .8, 'lucky': 1.35, 'multiplier': 1.05, 'twin': 1.25,
                 'revive': 1.25, 'shield': 1.2, 'safe': 1.5, 'encourage': 1.05}
    result = empty(durations[kind])
    if kind in ['click', 'tick']:
        add(result, drum('wood', durations[kind]), 0, .5 if kind == 'click' else .28)
    elif kind == 'page':
        n = len(result)
        hiss = sosfilt(butter(2, [800, 6200], btype='bandpass', fs=SR, output='sos'), RNG.normal(size=n))
        add(result, fade(hiss * np.sin(np.linspace(0, math.pi, n)) ** 2, .04, .08), 0, .2)
    elif kind == 'stop':
        add(result, drum('kick', .3), 0, .48)
        add(result, note('pluck', 50, .35), .025, .35)
    else:
        phrases = {'reveal': [74, 81, 86], 'lucky': [74, 78, 81, 86],
                   'multiplier': [50, 53, 56, 62], 'twin': [74, 81, 76, 83],
                   'revive': [62, 65, 69, 74, 81], 'shield': [62, 69, 74, 78],
                   'safe': [62, 66, 69, 74, 78, 81], 'encourage': [69, 65, 67, 74]}
        pitches = phrases[kind]
        step = .075 if kind == 'reveal' else .12
        for i, pitch in enumerate(pitches):
            pan = (-.3 if i % 2 == 0 else .3) if kind == 'twin' else (i / max(1, len(pitches)-1) - .5) * .35
            add(result, note('bell' if kind not in ['multiplier', 'encourage'] else 'pluck', pitch, .75), i * step, .22, pan)
        add(result, note('pad', pitches[0] - 12, durations[kind] * .85), 0, .12)
        if kind in ['multiplier', 'twin', 'shield']:
            add(result, drum('kick', .3), 0, .18)
            add(result, drum('wood', .12), .16, .11)
        if kind == 'revive':
            reverse = note('bell', 86, .45)[::-1].copy()
            add(result, fade(reverse, .06, .05), 0, .12)
    return master(room(result, .16), .72)


def write_wav(path, data):
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((np.clip(data, -.999, .999) * 32767).astype('<i2').tobytes())


def encode(name, data, temp):
    wav = Path(temp) / (name + '.wav')
    target = OUT / (name + '.ogg')
    write_wav(wav, data)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav),
                    '-c:a', 'libvorbis', '-q:a', '1', '-metadata', 'artist=Vong quay classroom project',
                    '-metadata', 'title=' + name, str(target)], check=True)
    return {'file': target.name, 'duration': round(len(data) / SR, 5),
            'bytes': target.stat().st_size, 'peak': round(float(np.max(np.abs(data))), 5),
            'rms': round(float(np.sqrt(np.mean(data ** 2))), 5)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', type=Path)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = {'version': 1, 'sampleRate': SR, 'originalScore': True, 'assets': {}, 'cues': {}}
    with tempfile.TemporaryDirectory(prefix='classroom-score-') as tmp:
        lobby = render_lobby()
        manifest['assets']['lobby'] = encode('lobby-adventure', lobby, tmp)
        body, rhythm, air = render_spin(7)
        for name, data in [('spinBody', body), ('spinRhythm', rhythm), ('spinAir', air)]:
            manifest['assets'][name] = encode({'spinBody': 'spin-harmony', 'spinRhythm': 'spin-drums', 'spinAir': 'spin-magic'}[name], data, tmp)
        fast, normal = sum(render_spin(3)), sum(render_spin(4.5))
        manifest['assets']['spinFast'] = encode('spin-fast', fast, tmp)
        manifest['assets']['spinNormal'] = encode('spin-normal', normal, tmp)
        pieces = []
        offset = 0
        cues = {}
        for kind in ['click', 'tick', 'stop', 'page', 'reveal', 'lucky', 'multiplier', 'twin', 'revive', 'shield', 'safe', 'encourage']:
            data = cue(kind)
            cues[kind] = data
            manifest['cues'][kind] = {'offset': round(offset / SR, 5), 'duration': round(len(data) / SR, 5)}
            silence = empty(.15)
            pieces.extend([data, silence])
            offset += len(data) + len(silence)
        sprite = np.concatenate(pieces)
        manifest['assets']['cues'] = encode('classroom-cues', sprite, tmp)
        if args.preview:
            # This review mix is not shipped. It previews lobby, spin and cues
            # at audible production balance for a human listening check.
            preview = empty(22)
            preview[:int(7 * SR)] += lobby[:int(7 * SR)] * .7
            preview[int(7 * SR):int(14 * SR)] += (body + rhythm + air) * .8
            for at, kind in [(13, 'reveal'), (15, 'lucky'), (17, 'twin'), (19, 'safe')]:
                data = cues[kind]
                start = int(at * SR)
                preview[start:start+len(data)] += data * .8
            args.preview.parent.mkdir(parents=True, exist_ok=True)
            write_wav(args.preview, master(preview, .8))
    (OUT / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'files': {k: v['bytes'] for k, v in manifest['assets'].items()},
                      'totalBytes': sum(v['bytes'] for v in manifest['assets'].values()),
                      'preview': str(args.preview) if args.preview else None}, ensure_ascii=False))


if __name__ == '__main__':
    main()
