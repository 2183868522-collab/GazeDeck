// The host owns navigation, audio and readback. This view only paints snapshots
// and reports a directional gesture from an enabled zone.
import { artwork } from './gazemix-artwork.js';
import { innerLabels, outerLabels, NAV_CATEGORIES } from './gazedeck-navigation.js';

const sides = ['up', 'down', 'left', 'right'];
const gestures = ['上看', '下看', '左看', '右看'];
const innerText = ['取消选择', '同时控制', '控制', '控制'];
const segments = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
let instance = 0;

function clock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const n = Math.floor(seconds);
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

function setText(element, value) {
  if (element && element.textContent !== String(value)) element.textContent = String(value);
}

function setAttribute(element, key, value) {
  if (element && element.getAttribute(key) !== value) element.setAttribute(key, value);
}

function toggleClass(element, name, active) {
  if (element && element.classList.contains(name) !== active) element.classList.toggle(name, active);
}

function digits(element, value) {
  if (!element || element.getAttribute('aria-label') === value) return;
  const slots = element.querySelectorAll('[data-gazemix-digit]');
  const raw = value.replace(':', '');
  const chars = /^\d+$/.test(raw) && raw.length <= slots.length ? raw.padStart(slots.length, '0') : '-'.repeat(slots.length);
  slots.forEach((slot, i) => {
    const on = chars[i] === '-' ? 'g' : segments[Number(chars[i])];
    for (const segment of slot.children) {
      if (segment.hasAttribute('data-gazemix-segment')) setAttribute(segment, 'opacity', on.includes(segment.dataset.gazemixSegment) ? '1' : '.13');
    }
  });
  element.setAttribute('aria-label', value);
}

// Both profiles begin on the top straight and run clockwise. Opposite points
// are half a perimeter apart. Measure the actual profile once at mount, so a
// contour revision carries its three optical marks around the same shoulder.
function placeContourMarks(board) {
  const categoryRails = new Map();
  const clockwise = ['up','right','down','left'];
  for (const rail of board.querySelectorAll('[data-contour-rail]')) {
    const outer = rail.dataset.contourRail === 'outer';
    const profile = board.querySelector('defs path[id$="-outline-' + (outer ? 'shell' : 'target') + '"]');
    const length = profile.getTotalLength();
    const start = profile.getPointAtLength(0);
    const opposite = profile.getPointAtLength(length / 2);
    const centerX = (start.x + opposite.x) / 2;
    const top = centerX - start.x;
    const height = opposite.y - start.y;
    for (const group of rail.children) {
      const side = group.dataset.railSide;
      if (outer) categoryRails.set(side,group);
      const vertical = side === 'left' || side === 'right';
      const center = top + clockwise.indexOf(side) * length / 4;
      const shoulder = vertical ? height * .142 : height * .188;
      for (const mark of group.children) {
        const section = mark.dataset.railSection;
        const run = section === 'middle' ? height * (vertical ? .145 : .225) : height * .058;
        const at = center + (section === 'before' ? -shoulder : section === 'after' ? shoulder : 0);
        mark.setAttribute('stroke-dasharray',run + ' ' + (length - run));
        mark.setAttribute('stroke-dashoffset',String(run / 2 - at));
      }
    }
  }
  return categoryRails;
}

export function mountInstrument(host, { part = 'board', label, material = 'lcd', onGesture } = {}) {
  const prefix = 'mix' + ++instance + '-';
  // SVG paint servers, aperture paths and clipping masks have local IDs. They travel
  // with them when several specimens share the same HTML document.
  host.innerHTML = artwork.replaceAll('id="gazemix-', 'id="' + prefix).replaceAll('url(#gazemix-', 'url(#' + prefix)
    .replaceAll('href="#gazemix-', 'href="#' + prefix);
  const board = host.firstElementChild;
  setMaterial(material);
  if (part !== 'board') {
    const group = [...board.querySelectorAll('[data-mix-piece]')].find(node => node.dataset.mixPiece === part);
    if (!group) throw new RangeError('Unknown instrument part: ' + part);
    const bounds = group.getBBox();
    const pad = Math.max(5, Math.min(24, bounds.height * .1));
    board.replaceChildren(board.querySelector('defs'), group);
    board.setAttribute('viewBox', [bounds.x-pad, bounds.y-pad, bounds.width+pad*2, bounds.height+pad*2].join(' '));
  }
  if (label) board.setAttribute('aria-label', label);
  const fields = new Map([...board.querySelectorAll('[data-gazemix-value]')].map(el => [el.dataset.gazemixValue, el]));
  const effectMeters = new Map([...board.querySelectorAll('[data-gazemix-fx-meter]')]
    .map(meter => [meter.dataset.gazemixFxMeter, meter.querySelectorAll('[data-gazemix-fx-step]')]));
  const bpmIndicators = [...board.querySelectorAll('[data-gazemix-sync]')];
  const deckBpms = { A: null, B: null };
  const zones = [...board.querySelectorAll('[data-mix-nav]')];
  const categoryRails = placeContourMarks(board);
  const axis = [...board.querySelectorAll('[data-gazemix-tick]')];
  const waves = Object.fromEntries([...board.querySelectorAll('[data-mix-wave]')].map(el => [el.dataset.mixWave, el]));
  const units = Object.fromEntries(['A','B'].map(id => [id, board.querySelector('[data-mix-piece="' + id.toLowerCase() + '-volume"] [data-mix-unit]')]));
  function activate(event) {
    const zone = event.target.closest('[data-mix-command]');
    if (!zone || !board.contains(zone)) return;
    if (event.type === 'keydown') {
      if (!['Enter',' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    event.stopPropagation();
    onGesture?.(zone.dataset.deckCommand);
  }
  board.addEventListener('click', activate);
  board.addEventListener('keydown', activate);
  function setMaterial(value) { board.dataset.material = value === 'original' ? 'original' : 'lcd'; }
  function setNavigation(nav, observing = false) {
    for (const zone of zones) {
      const outer = zone.dataset.mixNav === 'outer';
      const i = sides.indexOf(zone.dataset.side);
      const enabled = Boolean(onGesture) && zone.dataset.mixNav === nav.stage && !observing;
      zone.setAttribute('role', 'button');
      zone.setAttribute('aria-disabled', String(!enabled));
      zone.setAttribute('tabindex', enabled ? '0' : '-1');
      zone.setAttribute('aria-label', gestures[i] + ' · ' + (outer ? outerLabels : innerLabels)[i]);
      if (enabled) {
        zone.dataset.mixCommand = '';
        zone.dataset.deckCommand = gestures[i];
      } else {
        delete zone.dataset.mixCommand;
        delete zone.dataset.deckCommand;
      }
      setText(zone.querySelector('[data-mix-nav-label]'), (outer ? outerLabels : innerText)[i]);
      const selected = outer && NAV_CATEGORIES[nav.category] === outerLabels[i];
      toggleClass(zone, 'mix-svg-selected', selected);
      if (outer) {
        setAttribute(zone, 'aria-pressed', String(selected));
        categoryRails.get(zone.dataset.side)?.classList.toggle('is-category-selected',selected);
      }
    }
  }
  function setAxis(duration) {
    const shared = Number.isFinite(duration) && duration > 0;
    toggleClass(board, 'mix-shared-axis', shared);
    for (const tick of axis) setText(tick, shared ? clock(duration * Number(tick.dataset.gazemixTick)) : '');
  }
  function setPosition(id, elapsed) {
    const field = fields.get('deck.' + id.toLowerCase() + '.elapsed');
    digits(field, Number.isFinite(elapsed) && elapsed < 6000 ? clock(elapsed) : '—');
  }
  function setDeck(id, { name, elapsed, duration, bpm, volume, meterLevel, volumeUnit = '%', eq = {}, effects = {}, playing = null, live = false }) {
    const field = key => fields.get('deck.' + id.toLowerCase() + '.' + key);
    const title = field('trackName');
    setText(title, name || '—');
    setAttribute(title, 'title', name || '—');
    setPosition(id, elapsed);
    digits(field('bpm'), Number.isFinite(bpm) && bpm > 0 && bpm < 1000 ? String(Math.round(bpm)) : '—');
    deckBpms[id] = Number.isFinite(bpm) && bpm > 0 ? bpm : null;
    const temposMatch = deckBpms.A !== null && deckBpms.B !== null && Math.abs(deckBpms.A - deckBpms.B) < 0.05;
    for (const indicator of bpmIndicators) setAttribute(indicator, 'fill-opacity', temposMatch ? '.82' : '0');
    setText(field('duration'), '/ ' + clock(duration));
    for (const band of ['low','mid','high']) {
      const gain = eq[band], known = Number.isFinite(gain);
      const readout = field('eq.' + band + 'Db');
      setText(readout, known ? (gain > 0 ? '+' : '') + Number(gain.toFixed(1)) : '—');
      const step = known ? Math.max(0, Math.min(10, Math.round(5 + gain * 5 / (live ? 24 : 12)))) : -1;
      const low = Math.min(5, step), high = Math.max(5, step);
      for (const tick of readout?.parentElement.querySelectorAll('[data-gazemix-eq-tick]') || []) {
        const idx = Number(tick.dataset.gazemixEqTick);
        toggleClass(tick, 'mix-eq-tick-active', idx === step);
        toggleClass(tick, 'mix-eq-tick-fill', step >= 0 && idx !== step && idx >= low && idx <= high);
      }
    }
    for (const effect of ['reverb','delay','chorus']) {
      const value = effects[effect];
      setText(field('fx.' + effect + 'Pct'), Number.isFinite(value) ? Math.round(value) : '—');
      const activeSteps = Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value)) / 20) : 0;
      for (const step of effectMeters.get('deck.' + id.toLowerCase() + '.fx.' + effect) || []) {
        setAttribute(step, 'opacity', Number(step.dataset.gazemixFxStep) <= activeSteps ? '.92' : '.18');
      }
    }
    setText(field('volumePct'), Number.isFinite(volume) ? Number(volume.toFixed(1)) : '—');
    setText(units[id], volumeUnit);
    setAttribute(field('volumePct'), 'font-size', volumeUnit === 'dB' ? '22' : '27');
    const meterSteps = Number.isFinite(meterLevel) ? Math.max(0, Math.min(10, Math.round(meterLevel * 10))) : 0;
    for (const step of field('volumeMeter')?.querySelectorAll('[data-gazemix-level-step]') || []) {
      setAttribute(step, 'opacity', Number(step.dataset.gazemixLevelStep) <= meterSteps ? '1' : '.20');
    }
    const transport = field('transportIcon');
    if (transport) {
      setAttribute(transport, 'opacity', playing === null ? '.24' : '1');
      setAttribute(transport, 'aria-label', playing === null ? '—' : playing ? 'Playing' : 'Paused');
      setAttribute(transport, 'd', playing ? 'M8 4V20M16 4V20' : 'M7 4L20 12L7 20Z');
    }
    if (live) setAttribute(waves[id], 'data-real-waveform', id);
  }
  setAxis(null);
  setDeck('A', {});
  setDeck('B', {});
  setNavigation({stage:'outer', category:null});
  return { board, waves, setDeck, setPosition, setAxis, setNavigation, setMaterial };
}
