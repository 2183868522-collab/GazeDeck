import { digitWidth, digits, make } from './gazemix-lcd-readout.js';

export function formatPlaybackClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const tenths = Math.round(seconds * 10);
  const minutes = String(Math.floor(tenths / 600)).padStart(2, '0');
  return minutes + ':' + ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
}

export function paintPlaybackTicks(container, min, max) {
  const span = max - min;
  const step = Math.max(.5, 10 ** Math.ceil(Math.log10(span / 120)));
  const ticks = [];
  for (let index = Math.ceil(min / step); index <= Math.floor(max / step); index++) {
    const time = index * step;
    const level = index === 0 ? 'zero' : time % 5 === 0 ? 'major' : time % 1 === 0 ? 'regular' : 'minor';
    const position = span > 0 ? (time-min)/span*100 : 50;
    ticks.push(`<span data-tick="${level}" style="left:${position}%"></span>`);
  }
  container.innerHTML = ticks.join('');
}

// Render the same seven-segment geometry as the instrument panels.
export function paintPlaybackNumber(node, value) {
  const raw = String(value);
  if (node.dataset.playbackNumber === raw) return;
  node.dataset.playbackNumber = raw;
  if (!/^[+−-]?\d+(?::\d+)?(?:\.\d+)?$/.test(raw)) {
    node.textContent = raw;
    return;
  }
  node.replaceChildren();
  const caption = node.ownerDocument.createElement('span');
  caption.className = 'playback-number-label';
  caption.textContent = raw;
  node.append(caption);
  const runs = raw.split(':');
  const widths = runs.map(digitWidth);
  const width = widths.reduce((sum, run) => sum + run, 0) + (runs.length === 2 ? 9 : 0);
  const art = make(node, 'svg', { viewBox:'-2 0 ' + (width+2) + ' 47', width:width+2, height:47,
    aria_hidden:'true', focusable:'false' });
  digits(make(art, 'g'), runs[0], widths[0]/2, 0, 'currentColor', 1);
  if (runs.length === 2) {
    const colon = widths[0]+1;
    for (const y of [12, 30]) make(art, 'rect', { x:colon, y, width:4, height:4, rx:1, fill:'currentColor' });
    digits(make(art, 'g'), runs[1], widths[0]+9+widths[1]/2, 0, 'currentColor', 1);
  }
}
