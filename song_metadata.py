"""Read local DJ tags; conservatively estimate missing values for PCM WAVE files."""
import math
import re
import struct
from functools import lru_cache
from statistics import mean, median


def _tag(meta, field, value):
    value = value.strip(' \t\r\n\0')
    if field == 'bpm':
        try:
            bpm = float(value)
        except ValueError:
            return
        if not 5 <= bpm <= 1000:
            return
        value = bpm
    elif not re.fullmatch(r'(?:[A-Ga-g][#b♭♯]?(?:\s*(?:m|maj|min|major|minor))?|(?:1[0-2]|[1-9])[AB])', value, re.I):
        return
    meta[field] = value
    meta[field + 'Origin'] = 'tag'


def _syncsafe(data):
    value = 0
    for byte in data:
        if byte >= 128:
            return -1
        value = (value << 7) | byte
    return value


def _id3(data, meta):
    if len(data) < 10 or data[:3] != b'ID3' or data[3] not in (3, 4) or data[5] & 0xc0:
        return
    pos = 10
    end = min(len(data), 10 + _syncsafe(data[6:10]))
    while pos + 10 <= end:
        frame = data[pos:pos + 4]
        size_bytes = data[pos + 4:pos + 8]
        size = _syncsafe(size_bytes) if data[3] == 4 else int.from_bytes(size_bytes, 'big')
        flags = data[pos + 9]
        pos += 10
        if size <= 0 or pos + size > end:
            break
        if not flags and frame in (b'TBPM', b'TKEY') and size <= 256:
            codecs = ('latin1', 'utf-16', 'utf-16-be', 'utf8')
            if data[pos] < len(codecs):
                try:
                    value = data[pos + 1:pos + size].decode(codecs[data[pos]])
                    _tag(meta, 'bpm' if frame == b'TBPM' else 'key', value)
                except UnicodeError:
                    pass
        pos += size


def _wav_info(data, meta):
    if not data.startswith(b'INFO'):
        return
    pos = 4
    while pos + 8 <= len(data):
        tag, size = struct.unpack_from('<4sI', data, pos)
        pos += 8
        if pos + size > len(data):
            break
        if tag in (b'IBPM', b'IKEY') and size <= 256:
            _tag(meta, 'bpm' if tag == b'IBPM' else 'key', data[pos:pos + size].decode('latin1'))
        pos += size + size % 2


def _mono_excerpt(stream, fmt, start, nbytes):
    if len(fmt) < 16:
        return [], 0
    encoding, channels, rate, _, block, bits = struct.unpack_from('<HHIIHH', fmt)
    if encoding == 0xfffe and len(fmt) >= 40:
        encoding = struct.unpack_from('<I', fmt, 24)[0]
    if not 4000 <= rate <= 384000 or channels not in range(1, 9) or block != channels * (bits // 8):
        return [], 0
    code = {(1, 8):'B', (1, 16):'h', (1, 24):'3s', (1, 32):'i', (3, 32):'f', (3, 64):'d'}.get((encoding, bits))
    if not code or nbytes < rate * block * 3:
        return [], 0
    hop = max(1, round(rate / 8000))
    samples = []
    read_frame = struct.Struct('<' + str(channels) + code).unpack_from if code != '3s' else struct.Struct('<' + '3s'*channels).unpack_from
    remaining = min(nbytes // block, rate * 24)
    # Skip a long file's lead-in and take at most 24 seconds in small chunks.
    skip = min(rate * 10, max(0, (nbytes // block - remaining) // 2))
    stream.seek(start + skip * block)
    scale = 1 if encoding == 3 else 2 ** (bits - 1)
    while remaining:
        count = min(remaining, 512 * hop)
        raw = stream.read(count * block)
        if len(raw) != count * block:
            return [], 0
        for offset in range(0, len(raw), hop * block):
            frame = read_frame(raw, offset)
            if code == '3s':
                values = [int.from_bytes(v, 'little', signed=True) for v in frame]
            else:
                values = frame
            sample = sum(values) / (channels * scale) - (1 if code == 'B' else 0)
            samples.append(min(1, max(-1, sample)) if math.isfinite(sample) else 0)
        remaining -= count
    return samples, rate / hop


def _tempo(samples, rate):
    hop = round(rate / 100)
    rms = [math.sqrt(sum(x*x for x in samples[i:i+hop]) / hop) for i in range(0, len(samples)-hop, hop)]
    if len(rms) < 500 or max(rms) < .0001:
        return None
    floor = max(rms) * .015
    energy = [math.log(x + floor) for x in rms]
    onset = [max(0, v - p) for v,p in zip(energy[2:], energy)]
    avg = mean(onset)
    if avg < .003:
        return None
    x = [v-avg for v in onset]
    power = sum(v*v for v in x)
    def correlation(lag):
        return sum(a*b for a,b in zip(x, x[lag:])) / max(1e-12,power)
    low, high = round(60 * rate / hop / 190), round(60 * rate / hop / 65)
    ac = [correlation(i) for i in range(2*high+2)]
    peaks = [i for i in range(low, high+1) if ac[i] > ac[i-1] and ac[i] >= ac[i+1]]
    if not peaks:
        return None
    def score(i):
        return ac[i] + .45 * ac[2*i] - .025 * abs(math.log2(i / 50))
    best = max(peaks, key=score)
    competing = [i for i in peaks if abs(math.log2(i/best)-round(math.log2(i/best))) > .08]
    if ac[best] < .29 or ac[2*best] < .18 or any(score(best)-score(i)<.07 for i in competing):
        return None
    curvature = 2*ac[best] - ac[best-1] - ac[best+1]
    delta = .5*(ac[best+1]-ac[best-1])/curvature if curvature > 0 else 0
    return round(60*(rate/hop)/(best+delta), 1)


def _key(samples, rate):
    # Accumulate prominent pitched peaks in separated windows. A persistent
    # single pitch or a broadband transient does not establish a musical key.
    from cmath import exp
    n = 2048
    if len(samples) < 4*n:
        return None
    hann = [.5-.5*math.cos(2*math.pi*i/(n-1)) for i in range(n)]
    indices = [int(format(i, '011b')[::-1], 2) for i in range(n)]
    twiddle = [exp(-2j*math.pi*i/n) for i in range(n//2)]
    chroma = [0.0]*12
    windows = 32
    tonal_frames = 0
    for t in range(windows):
        off = (len(samples)-n)*t//(windows-1)
        frame = [samples[off+i]*hann[i] for i in indices]
        width = 2
        while width <= n:
            half = width//2
            for i in range(0,n,width):
                for j in range(half):
                    a = frame[i+j]
                    b = frame[i+j+half] * twiddle[j*n//width]
                    frame[i+j], frame[i+j+half] = a+b,a-b
            width *= 2
        mag = [abs(z) for z in frame[:n//2]]
        lo,hi = max(2,round(70*n/rate)), min(len(mag)-1,round(1500*n/rate))
        strongest = max(mag[lo:hi])
        floor = max(strongest*.18, 7*median(mag[lo:hi]), .005)
        peaks = [k for k in range(lo,hi) if mag[k]>floor and mag[k-1]<mag[k]>=mag[k+1]]
        if not peaks:
            continue
        tonal_frames += 1
        for k in peaks:
            offset = .5*(mag[k+1]-mag[k-1])/(2*mag[k]-mag[k-1]-mag[k+1])
            note = 69 + 12*math.log2((k+offset)*rate/(n*440))
            if abs(note-round(note)) < .32:
                chroma[round(note)%12] += mag[k]
    top = max(chroma)
    if tonal_frames < 12 or not top or sum(v>top*.18 for v in chroma)<4:
        return None
    centered = [v-mean(chroma) for v in chroma]
    variance = sum(v*v for v in centered)
    profiles = {'':(6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88),
                'm':(6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17)}
    candidates = []
    for mode,profile in profiles.items():
        p = [v-mean(profile) for v in profile]
        norm = math.sqrt(variance*sum(v*v for v in p))
        if norm < 1e-8:
            return None
        for root in range(12):
            score = sum(v*p[(i-root)%12] for i,v in enumerate(centered))/norm
            candidates.append((score, root, mode))
    candidates.sort(reverse=True)
    score, root, mode = candidates[0]
    if score < .70 or score-candidates[1][0] < .10:
        return None
    return ('C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B')[root]+mode


@lru_cache(maxsize=256)
def _metadata(path, size, modified):
    meta = {}
    with path.open('rb') as f:
        header = f.read(12)
        if header.startswith(b'ID3'):
            f.seek(0)
            _id3(f.read(min(1048576,10+max(0,_syncsafe(header[6:10])))), meta)
            return meta
        if header[:4] != b'RIFF' or header[8:] != b'WAVE':
            return meta
        fmt = b''
        audio = None
        for _ in range(256):
            chunk = f.read(8)
            if len(chunk) != 8:
                break
            tag, length = struct.unpack('<4sI',chunk)
            start = f.tell()
            if start+length > size:
                return {}
            if tag == b'fmt ':
                fmt = f.read(min(length,40))
            elif tag == b'data':
                audio = (start,length)
            elif tag == b'acid' and length >= 24:
                flags, _, _, _, _, _, _, tempo = struct.unpack('<IHHfIHHf', f.read(24))
                if not flags & 1:  # one-shots do not specify a musical loop tempo
                    _tag(meta,'bpm',str(tempo))
            elif tag in (b'id3 ',b'ID3 ',b'LIST') and length <= 1048576:
                block = f.read(length)
                (_wav_info if tag==b'LIST' else _id3)(block,meta)
            f.seek(start+length+length%2)
        if audio and fmt and ('bpm' not in meta or 'key' not in meta):
            samples,rate = _mono_excerpt(f,fmt,*audio)
            if samples:
                for field,analyse in [('bpm',_tempo),('key',_key)]:
                    if field not in meta:
                        value = analyse(samples,rate)
                        if value is not None:
                            meta[field],meta[field+'Origin'] = value,'estimated'
    return meta


def song_metadata(path):
    try:
        stat = path.stat()
        if path.is_file():
            return _metadata(path,stat.st_size,stat.st_mtime_ns)
    except (ValueError, OSError, struct.error, OverflowError):
        pass
    return {}
