const lowHz = 31.25, highHz = 16000;
const pitchX = 8, pitchY = 7;
const maxDpr = 2;

export function createSpectrumBackdrop() {
  const canvas = document.createElement('canvas');
  canvas.className = 'mix-spectrum-backdrop';
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

export function createAnalyser(context) {
  const analyser = context.createAnalyser();
  analyser.fftSize = 8192;
  analyser.smoothingTimeConstant = 0.68;
  return analyser;
}

function rgb(value, fallback) {
  const channels = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim());
  return channels ? channels.slice(1).map(v => parseInt(v, 16)) : fallback;
}

// X is log frequency (31.25 Hz -> 16 kHz) and Y is recent time flowing smoothly downward.
// Sub-bin linear-power interpolation eliminates low-frequency staircase blocks while preserving
// exact log-frequency peaks; per-band phosphor persistence turns staccato hits into cohesive trails.
export function spectrumDisplay() {
  let canvas, paint, analyser, frequencyData, bands, history, envelope, spatialBuf, texture, pixels, grid;
  let w = 0, h = 0, cols = 0, rows = 0, head = 0, filled = 0, frame = 0, last = -Infinity;
  let ramp, stageMask, lastPalette;
  const doc = globalThis.document;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const canAnimate = () => !doc.hidden && !reduced?.matches;
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;

  function clear() {
    head = 0; filled = 0; last = -Infinity;
    if (envelope) envelope.fill(0);
    if (history) history.fill(0);
    if (paint) paint.clearRect(0, 0, w, h);
  }

  function mapBins() {
    if (!analyser || !cols || !frequencyData) return;
    const binWidth = analyser.context.sampleRate / analyser.fftSize;
    const maxBin = frequencyData.length - 1;
    const exactBin = u => (lowHz * (highHz / lowHz) ** u) / binWidth;
    bands = Array.from({ length: cols }, (_, i) => {
      const b0 = exactBin(i / cols);
      const b1 = exactBin((i + 1) / cols);
      const bMid = exactBin((i + 0.5) / cols);
      const span = b1 - b0;
      const i0 = Math.max(1, Math.min(maxBin, Math.floor(b0)));
      const i1 = Math.max(i0 + 1, Math.min(maxBin + 1, Math.ceil(b1)));
      return { bMid: Math.min(maxBin, bMid), span, i0, i1 };
    });
  }

  function buildStageMask() {
    if (!cols || !rows) return;
    stageMask = new Float32Array(cols * rows);
    const maxCol = Math.max(1, cols - 1);
    const maxRow = Math.max(1, rows - 1);
    for (let y = 0; y < rows; y++) {
      const edgeY = Math.min(1, (y + 0.65) * pitchY / 20, (rows - y - 0.35) * pitchY / 18);
      const ny = (y / maxRow - 0.5) * 2;
      for (let x = 0; x < cols; x++) {
        const edgeX = Math.min(1, (x + 0.65) * pitchX / 22, (cols - x - 0.35) * pitchX / 22);
        const nx = (x / maxCol - 0.5) * 2;
        // Stadium distance matching the Casio watch silhouette: calm under the opaque dial,
        // luminous aura around the bezel perimeter (d ~ 0.78..1.08), gentle vignette in far corners.
        const sx = Math.max(0, Math.abs(nx) - 0.22) / 0.78;
        const d = Math.hypot(sx * 0.96, ny * 0.98);
        let bezelFrame;
        if (d < 0.68) {
          bezelFrame = 0.42 + 0.58 * (d / 0.68) ** 1.35;
        } else if (d <= 1.06) {
          bezelFrame = 1.0 + 0.08 * Math.sin(((d - 0.68) / 0.38) * Math.PI);
        } else {
          bezelFrame = Math.max(0.76, 1.0 - 0.20 * ((d - 1.06) / 0.42));
        }
        stageMask[y * cols + x] = edgeX * edgeY * bezelFrame;
      }
    }
  }

  function resize() {
    if (!canvas?.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const width = Math.round(rect.width), height = Math.round(rect.height);
    if (!width || !height || (w === width && h === height && canvas.width === Math.round(w * dpr))) return;

    const prevCols = cols, prevRows = rows, prevHistory = history, prevHead = head, prevFilled = filled;
    w = width; h = height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    paint = canvas.getContext('2d');
    if (!paint) return;
    paint.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    cols = Math.ceil(w / pitchX); rows = Math.ceil(h / pitchY);
    history = new Uint8Array(cols * rows);
    envelope = new Float32Array(cols);
    spatialBuf = new Float32Array(cols);

    // Preserve existing waterfall rows across layout resizes (e.g. debug toolbar toggle)
    if (prevHistory && prevFilled > 0 && prevCols > 0 && prevRows > 0) {
      const copyRows = Math.min(prevFilled, rows);
      const prevNewest = (prevHead - 1 + prevRows) % prevRows;
      for (let ageIdx = 0; ageIdx < copyRows; ageIdx++) {
        const srcRow = (prevNewest - ageIdx + prevRows) % prevRows;
        const dstRow = copyRows - 1 - ageIdx;
        for (let x = 0; x < cols; x++) {
          const srcX = Math.min(prevCols - 1, Math.round((x / Math.max(1, cols - 1)) * (prevCols - 1)));
          history[dstRow * cols + x] = prevHistory[srcRow * prevCols + srcX];
        }
      }
      head = copyRows % rows;
      filled = copyRows;
    } else {
      head = 0; filled = 0;
    }

    const backing = doc.createElement('canvas');
    backing.width = cols; backing.height = rows;
    texture = backing.getContext('2d'); pixels = texture.createImageData(cols, rows);
    const tile = doc.createElement('canvas');
    tile.width = pitchX; tile.height = pitchY;
    tile.getContext('2d').fillRect(1, 2, 5, 2);
    grid = paint.createPattern(tile, 'repeat');
    lastPalette = undefined;
    buildStageMask();
    mapBins();
    if (!analyser) paint.clearRect(0, 0, w, h);
  }

  function palette() {
    const rootStyle = doc?.documentElement ? getComputedStyle(doc.documentElement) : null;
    const style = getComputedStyle(canvas);
    const a = (style.getPropertyValue('--p-ink-a') || rootStyle?.getPropertyValue('--p-ink-a') || '').trim();
    const b = (style.getPropertyValue('--p-ink-b') || rootStyle?.getPropertyValue('--p-ink-b') || '').trim();
    if (ramp && lastPalette === a + '|' + b) return;
    lastPalette = a + '|' + b;
    const left = rgb(a, [168, 203, 227]), right = rgb(b, [233, 218, 251]);
    ramp = Array.from({ length: cols }, (_, x) => {
      const t = x / Math.max(1, cols - 1);
      const blend = t * t * (3 - 2 * t);
      return left.map((v, i) => v + (right[i] - v) * blend);
    });
  }

  function sampleDb(band) {
    const { bMid, span, i0, i1 } = band;
    if (span < 1.65) {
      // Sub-bin linear-power interpolation eliminates multi-column low-frequency block staircases
      const idx = Math.floor(bMid);
      const frac = bMid - idx;
      const d0 = frequencyData[idx];
      const d1 = frequencyData[Math.min(frequencyData.length - 1, idx + 1)];
      if (d0 <= -110 && d1 <= -110) return -120;
      const p0 = 10 ** (Math.max(-120, d0) / 20);
      const p1 = 10 ** (Math.max(-120, d1) / 20);
      return 20 * Math.log10(Math.max(1e-6, p0 + (p1 - p0) * frac));
    }
    let peak = -Infinity;
    let sumPower = 0;
    const count = Math.max(1, i1 - i0);
    for (let bin = i0; bin < i1; bin++) {
      const db = frequencyData[bin];
      if (db > peak) peak = db;
      if (db > -115) sumPower += 10 ** (db / 20);
    }
    if (peak <= -110) return -120;
    const meanDb = sumPower > 0 ? 20 * Math.log10(sumPower / count) : peak;
    return peak * 0.72 + meanDb * 0.28;
  }

  function draw() {
    analyser.getFloatFrequencyData(frequencyData);
    const maxCol = Math.max(1, cols - 1);
    let anySignal = false;

    for (let x = 0; x < cols; x++) {
      const db = sampleDb(bands[x]);
      if (db > -94) anySignal = true;
      const normX = x / maxCol;
      // Gentle equal-loudness tilt (+4.5 dB/oct above 220 Hz) while keeping digital silence strictly zero
      const tilted = db > -94 ? db + (normX - 0.24) * 16.5 : -120;
      const raw = Math.max(0, Math.min(1, (tilted + 91) / 64));
      spatialBuf[x] = raw;
    }

    // Subtle 3-tap lateral diffusion (0.14 / 0.72 / 0.14) keeps single-bin peaks sharp
    // while giving harmonic bands organic STN dot-matrix continuity; fast attack + phosphor release.
    for (let x = 0; x < cols; x++) {
      const c = spatialBuf[x];
      const l = x > 0 ? spatialBuf[x - 1] : c;
      const r = x < maxCol ? spatialBuf[x + 1] : c;
      const shaped = anySignal ? (c * 0.74 + (l + r) * 0.13) : 0;
      const prev = envelope[x];
      const next = !anySignal
        ? prev * 0.65
        : shaped >= prev
          ? prev + (shaped - prev) * 0.76
          : prev * 0.85 + shaped * 0.15;
      envelope[x] = next < 0.008 ? 0 : next;
      history[head * cols + x] = envelope[x] > 0 ? Math.round(255 * envelope[x] ** 0.74) : 0;
    }

    const newest = head;
    head = (head + 1) % rows;
    filled = Math.min(filled + 1, rows);
    palette();
    pixels.data.fill(0);

    const maxRow = Math.max(1, rows - 1);
    const frontRamp = filled < rows ? 7 : 0;

    for (let y = 0; y < filled; y++) {
      const age = y / maxRow;
      const index = (newest - y + rows) % rows;
      const headGlow = y === 0 ? 1.08 : y === 1 ? 1.03 : 1;
      // Balanced full-height phosphor persistence so lower stage stays alive instead of fading to black
      const trail = (0.76 - 0.38 * age ** 1.08) * headGlow;
      const frontFade = frontRamp > 0 && y > filled - frontRamp
        ? Math.max(0.08, (filled - y) / frontRamp)
        : 1;
      const rowGain = trail * frontFade;
      const rowOffset = y * cols;
      const histOffset = index * cols;

      for (let x = 0; x < cols; x++) {
        const value = history[histOffset + x];
        if (!value) continue;
        const i = 4 * (rowOffset + x);
        const color = ramp[x];
        const alpha = value * rowGain * stageMask[rowOffset + x];
        if (alpha < 1) continue;
        pixels.data[i] = color[0];
        pixels.data[i + 1] = color[1];
        pixels.data[i + 2] = color[2];
        pixels.data[i + 3] = Math.min(255, alpha);
      }
    }

    texture.putImageData(pixels, 0, 0);
    paint.clearRect(0, 0, w, h);
    paint.imageSmoothingEnabled = false;
    paint.drawImage(texture.canvas, 0, 0, cols * pitchX, rows * pitchY);
    paint.globalCompositeOperation = 'destination-in';
    paint.fillStyle = grid;
    paint.fillRect(0, 0, w, h);
    paint.globalCompositeOperation = 'source-over';
  }

  function tick(now) {
    frame = 0;
    if (!analyser || !canvas?.isConnected || !canAnimate()) return;
    if (paint && bands && now - last >= 32) {
      draw();
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }

  function schedule() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (canvas && analyser && canAnimate()) frame = requestAnimationFrame(tick);
  }

  doc?.addEventListener('visibilitychange', schedule);
  reduced?.addEventListener?.('change', () => {
    clear();
    schedule();
  });

  return {
    mount(next) {
      if (canvas === next) { if (next) resize(); return; }
      observer?.disconnect(); clear();
      canvas = next; paint = null; w = h = 0;
      if (canvas) { observer?.observe(canvas); resize(); }
      schedule();
    },
    listen(next) {
      if (next === analyser) return;
      analyser = next; clear();
      if (next) { frequencyData = new Float32Array(next.frequencyBinCount); mapBins(); }
      schedule();
    },
  };
}
