"""Build a portable two-deck project using SoundCraft's own session writer."""
from array import array
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave


def write_audio(path, deck):
    rate = 48000
    notes = (220, 261.63, 329.63, 293.66)
    samples = array('h')
    for i in range(12 * rate):
        t = i / rate
        beat = t % 0.5
        if deck == 'A':
            value = .16 * math.exp(-beat * 16) * math.sin(2 * math.pi * (65 * beat + .8 * (1 - math.exp(-beat * 25))))
        else:
            f = notes[int(t * 2) % len(notes)]
            value = .09 * min(1, beat * 70) * math.exp(-beat * 8) * math.sin(2 * math.pi * f * beat)
        level = int(32767 * value * min(1, (12 - t) * 30))
        samples.extend((level, level))
    with wave.open(str(path), 'wb') as out:
        out.setparams((2, 2, rate, 0, 'NONE', ''))
        out.writeframes(samples.tobytes())


def build_demo(folder, cli):
    audio = folder / 'Audio Files'
    audio.mkdir(parents=True)
    wavs = [audio / ('Deck ' + deck + '.wav') for deck in ('A', 'B')]
    for deck, path in zip(('A', 'B'), wavs):
        write_audio(path, deck)
    with TemporaryDirectory(prefix='gazedeck-demo-') as scratch:
        source = Path(scratch) / 'session.scraft'
        args = {'paths': [str(p) for p in wavs], 'new_tracks': True, 'at': 0}
        subprocess.run([cli, 'run', '--cmd', 'file.import_audio=' + json.dumps(args), '--save', source],
                       cwd=scratch, check=True, stdout=subprocess.DEVNULL)
        document = json.loads(source.read_text(encoding='utf-8'))
    if len(document['sources']) != 2 or len(document['tracks']) != 2:
        raise ValueError('Expected two synthetic audio tracks in the demo')
    document['name'] = 'GazeDeck Demo'
    for src, wav, track in zip(document['sources'], wavs, document['tracks']):
        src.update(name=wav.stem, path='Audio Files/' + wav.name)
        track['name'] = wav.stem
        track['playlists'][0]['clips'][0]['name'] = wav.stem
    project = folder / 'GazeDeck Demo.scraft'
    project.write_text(json.dumps(document, indent=2, ensure_ascii=False), encoding='utf-8')
    checked = subprocess.run([cli, 'run', '--in', project, '--inspect', '--compact'],
                             check=True, capture_output=True, cwd=folder)
    state = json.loads(checked.stdout)
    if state['length_samples'] != 12 * 48000 or len(state['tracks']) != 2:
        raise ValueError('SoundCraft could not reopen the portable two-deck project')
