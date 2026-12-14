import { digits, digitWidth, make } from './gazemix-lcd-readout.js';
import { eqArtwork } from './gazemix-eq-artwork.js';

const deckIds = ['A', 'B'];
const bands = ['low', 'mid', 'high'];
const directions = { up:'上看', down:'下看', left:'左看', right:'右看' };
const bandForSide = { down:'low', left:'mid', right:'high' };
const ink = '#f2f2ec';
const muted = '#c5cace';
const amber = '#e5c794';
const mono = 'Consolas,monospace';
const face = 'DIN Alternate,Bahnschrift,Segoe UI,Arial,sans-serif';
const palettes = {
  A:{ color:'#a8cbe3', print:'#a8cbe3', badge:'#182129' },
  B:{ color:'#e9dafb', print:'#d6bcef', badge:'#251e2f' },
};
const labels = {
  zh:{
    title:'EQ 均衡器', single:'三段增益', linked:'三段增益 · AB 联动',
    up:'返回声音与效果', low:'低频', mid:'中频', high:'高频',
    current:'当前增益', shared:'共同偏移', draft:'草稿 · 待确认',
    idle:'选择一个频段，联动调节两轨', enabled:'EQ 已启用',
    missing:'尚未添加 EQ', unavailable:'EQ 不可调节', demo:'网页演示',
  },
  en:{
    title:'EQ', single:'3-band gain', linked:'3-band gain · Linked A + B',
    up:'Back to Sound & Effects', low:'Low', mid:'Mid', high:'High',
    current:'Current Gain', shared:'Shared Offset', draft:'Draft · Pending Confirmation',
    idle:'Select a band to adjust both decks', enabled:'EQ Enabled',
    missing:'EQ Not Installed', unavailable:'EQ Unavailable', demo:'Web Demo',
  },
};
let instance = 0;

function content(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function svgText(parent, x, y, size, color = ink, anchor = 'middle', options = {}) {
  return make(parent, 'text', { x, y, fill:color, font_size:size, text_anchor:anchor, font_weight:600, ...options });
}

function html(parent, tag, className) {
  const node = parent.ownerDocument.createElement(tag);
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function gainValue(value) {
  if (!Number.isFinite(value)) return '—';
  const rounded = value.toFixed(1);
  if (Number(rounded) === 0) return '0.0';
  return value > 0 ? '+' + rounded : rounded.replace('-', '−');
}

function withUnit(value) {
  return Number.isFinite(value) ? gainValue(value) + ' dB' : '—';
}

function trackName(node, value, maxWidth) {
  const name = String(value || '—');
  if (node.dataset.name === name) return;
  node.dataset.name = name;
  node.setAttribute('aria-label', name);
  const chars = Array.from(name);
  const measure = () => node.getComputedTextLength?.() || Array.from(node.textContent).reduce(
    (sum, char) => sum + (/[^\x00-\xff]/u.test(char) ? 29 : 16), 0);
  content(node, name);
  if (measure() <= maxWidth) return;
  let low = 0, high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    content(node, chars.slice(0, middle).join('') + '…');
    if (measure() <= maxWidth) low = middle;
    else high = middle - 1;
  }
  content(node, chars.slice(0, low).join('') + '…');
}

function trackPlate(parent, x, maxWidth, statusX, statusY) {
  const badge = make(parent, 'rect', { x, y:334, width:31, height:31, rx:5 });
  const letter = svgText(parent, x+15.5, 358, 24, ink, 'middle', { font_weight:700 });
  const name = svgText(parent, x+46, 358, 29, ink, 'start', { font_weight:700 });
  const indicator = make(parent, 'circle', { cx:statusX, cy:statusY-5, r:3.2 });
  const status = svgText(parent, statusX+11, statusY, 16, muted, 'start');
  const detail = make(parent, 'title');
  return (deck, card, words) => {
    const palette = palettes[deck];
    const state = card.status || 'unavailable';
    const statusColor = state === 'enabled' ? palette.color : state === 'unavailable' ? amber : muted;
    badge.setAttribute('fill', palette.color);
    letter.setAttribute('fill', palette.badge);
    indicator.setAttribute('fill', statusColor);
    status.setAttribute('fill', statusColor);
    content(letter, deck);
    trackName(name, card.name, maxWidth);
    content(status, words[state] || words.unavailable);
    content(detail, card.detail || words[state] || words.unavailable);
  };
}

function divider(parent, x, top, bottom, color) {
  make(parent, 'line', { x1:x, y1:top, x2:x, y2:bottom, stroke:color,
    stroke_opacity:.26, stroke_width:1.1, aria_hidden:true });
}

function bandCaption(parent, band, center, y, size) {
  const caption = svgText(parent, center, y, size, muted, 'middle',
    { font_family:mono, font_weight:700, letter_spacing:'1.1' });
  caption.append(band.toUpperCase());
  const localized = make(caption, 'tspan', { dx:13, font_size:size-2, font_weight:600,
    font_family:'PingFang SC,Microsoft YaHei,Segoe UI,sans-serif', letter_spacing:'.4' });
  return (words, color) => {
    caption.setAttribute('fill', color);
    content(localized, words === labels.zh ? words[band] : '');
  };
}

function bandInstrument(parent, band, center, baseline, fontSize, rulerY, rulerScale) {
  const group = make(parent, 'g', { data_eq_band:band, role:'img' });
  const readout = svgText(group, center+fontSize*.60, baseline, fontSize, ink, 'end', { font_family:face, font_weight:700 });
  const unit = svgText(group, center+fontSize*.81, baseline-1, Math.round(fontSize*.39), ink, 'start',
    { font_family:mono });
  const ruler = make(group, 'g', { data_eq_ruler:'', aria_hidden:true });
  const ticks = Array.from({ length:11 }, (_, index) => {
    const step = index-5;
    const height = step === 0 ? 8.5 : Math.abs(step) === 5 ? 7.2 : 4;
    const x = center+step*10.7*rulerScale;
    return make(ruler, 'line', { x1:x, x2:x, y1:rulerY-height*rulerScale, y2:rulerY, data_eq_tick:step });
  });
  return (gain, deck, words, selected = false) => {
    const palette = palettes[deck];
    const available = Number.isFinite(gain);
    const paint = selected || fontSize > 40 ? palette.color : palette.print;
    group.setAttribute('aria-label', words[band] + ' · ' + withUnit(gain));
    group.setAttribute('data-eq-deck', deck);
    group.toggleAttribute('data-eq-selected', selected);
    content(readout, gainValue(gain));
    content(unit, available ? 'dB' : '');
    readout.setAttribute('fill', available ? paint : muted);
    unit.setAttribute('fill', paint);
    const steps = available ? gain*5/24 : 0;
    for (const [index, tick] of ticks.entries()) {
      const step = index-5;
      const fill = step*steps > 0 ? Math.max(0, Math.min(1, Math.abs(steps)-Math.abs(step)+1)) : 0;
      tick.setAttribute('stroke', palette.color);
      tick.setAttribute('stroke-opacity', available ? step === 0 ? .66 : .27+.65*fill : .16);
      tick.setAttribute('stroke-width', (step === 0 ? 1.35 : 1.1)*rulerScale+1.1*fill);
    }
  };
}

function part(board, layout, key) {
  return board.querySelector('[data-eq-layout="' + layout + '"][data-eq-block="' + key + '"] [data-eq-content]');
}

function drawSingle(board) {
  const track = trackPlate(part(board, 'single', 'a-track'), 506, 398, 1011, 355);
  const strip = part(board, 'single', 'a-eq-strip');
  [680, 1000].forEach(x => divider(strip, x, 508, 679, muted));
  const bandViews = bands.map((band, index) => {
    const center = 520+320*index;
    return {
      band,
      caption:bandCaption(strip, band, center, 540, 23),
      instrument:bandInstrument(strip, band, center, 614, 57, 660, 1.82),
    };
  });
  return (model, words) => {
    const deck = model.scope, card = model.cards[deck] || {};
    track(deck, card, words);
    for (const { band, caption, instrument } of bandViews) {
      const selected = model.draft?.band === band;
      caption(words, selected ? amber : palettes[deck].print);
      instrument(card.values?.[band], deck, words, selected);
    }
  };
}

function pairPreview(parent) {
  const start = 553, end = 1127, rulerY = 752;
  const idle = make(parent, 'g');
  const idleTitle = svgText(idle, 840, 717, 22);
  const idlePrompt = svgText(idle, 840, 755, 18, muted);
  const reading = make(parent, 'g');
  const title = svgText(reading, start, 676, 21, ink, 'start', { font_weight:700 });
  const status = svgText(reading, end, 676, 19, amber, 'end', { font_weight:700 });
  const number = make(reading, 'g', { role:'img' });
  const unit = svgText(reading, 0, 726, 14, amber, 'start', { font_family:mono });
  content(unit, 'dB');
  make(reading, 'path', { d:`M${start} ${rulerY}H${end}`, stroke:'#667d76', stroke_width:1.25, stroke_opacity:.5 });
  for (let tick = 0; tick <= 20; tick++) {
    const x = start+(end-start)*tick/20;
    make(reading, 'line', { x1:x, x2:x, y1:rulerY-(tick%5 === 0 ? 7 : 4), y2:rulerY-2,
      stroke:muted, stroke_opacity:.40 });
  }
  const zero = make(reading, 'path', { stroke:ink, stroke_width:1.5, stroke_opacity:.75 });
  const thumb = make(reading, 'path', { stroke:amber, stroke_width:3, data_eq_thumb:'' });
  const limits = [svgText(reading, start, 779, 16, muted, 'middle', { font_family:mono }),
    svgText(reading, end, 779, 16, muted, 'middle', { font_family:mono })];
  const candidates = deckIds.map((deck, index) =>
    svgText(reading, index === 0 ? 823 : 857, 784, 20, palettes[deck].color,
      index === 0 ? 'end' : 'start', { font_family:mono, font_weight:700 }));
  divider(reading, 840, 769, 789, muted);
  return (draft, words) => {
    idle.style.display = draft ? 'none' : '';
    reading.style.display = draft ? '' : 'none';
    if (!draft) {
      content(idleTitle, words.shared);
      content(idlePrompt, words.idle);
      return;
    }
    const { band, value, min, max, rows } = draft;
    const coord = updateValue => min === max ? (start+end)/2
      : start+(end-start)*Math.max(0, Math.min(1, (updateValue-min)/(max-min)));
    const x = coord(value), zeroX = coord(0), scale = .83;
    const formatted = gainValue(value);
    const half = digitWidth(formatted)*scale/2;
    const numberCenter = x-12;
    digits(number, formatted, numberCenter, 688, amber, scale);
    number.setAttribute('aria-label', withUnit(value));
    unit.setAttribute('x', numberCenter+half+5);
    zero.setAttribute('d', `M${zeroX} ${rulerY-10}v15`);
    thumb.setAttribute('d', `M${x} ${rulerY-18}v22`);
    content(title, words[band] + ' · ' + words.shared);
    content(status, words.draft);
    content(limits[0], gainValue(min));
    content(limits[1], gainValue(max));
    for (const [index, deck] of deckIds.entries()) {
      const row = rows?.find(candidate => candidate.deck === deck);
      content(candidates[index], row ? deck + ' ' + gainValue(row.before) + ' → ' + withUnit(row.after) : '');
    }
  };
}

function drawPair(board) {
  const centers = [675, 932, 1189];
  const legend = part(board, 'pair', 'band-legend');
  const heading = svgText(legend, 447, 430, 18, muted);
  const legendViews = bands.map((band, index) => {
    const center = centers[index];
    const caption = bandCaption(legend, band, center, 430, 20);
    const mark = make(legend, 'path', { d:`M${center-24} 439h48`, fill:'none', stroke:amber,
      stroke_width:2.6, stroke_linecap:'round' });
    return (active, words) => {
      caption(words, active ? amber : muted);
      mark.style.visibility = active ? 'visible' : 'hidden';
    };
  });
  const tracks = deckIds.map((deck, index) => {
    const key = deck.toLowerCase(), top = index === 0 ? 454 : 547, palette = palettes[deck];
    const plate = trackPlate(part(board, 'pair', key+'-track'), index === 0 ? 506 : 870,
      index === 0 ? 257 : 263, index === 0 ? 691 : 1118, 379);
    const strip = part(board, 'pair', key+'-eq-strip');
    make(strip, 'rect', { x:425, y:top+24, width:44, height:32, rx:5, fill:palette.color,
      fill_opacity:.14, stroke:palette.color, stroke_opacity:.36 });
    content(svgText(strip, 447, top+47, 21, palette.color, 'middle', { font_weight:700 }), deck);
    [530, 804, 1061].forEach(x => divider(strip, x, top+15, top+68, palette.print));
    const instruments = bands.map((band, bandIndex) =>
      bandInstrument(strip, band, centers[bandIndex], top+46, 38, top+69, 1.16));
    return (model, words) => {
      const card = model.cards[deck] || {};
      plate(deck, card, words);
      for (const [bandIndex, band] of bands.entries()) {
        instruments[bandIndex](card.values?.[band], deck, words, model.draft?.band === band);
      }
    };
  });
  const draftView = pairPreview(part(board, 'pair', 'paired-editing'));
  return (model, words) => {
    content(heading, words.current);
    legendViews.forEach((paint, index) => paint(model.draft?.band === bands[index], words));
    tracks.forEach(paint => paint(model, words));
    draftView(model.draft, words);
  };
}

function compactView(host) {
  const section = html(host, 'section', 'mix-eq-compact');
  const heading = html(section, 'h2');
  const operations = html(section, 'div', 'mix-eq-compact-controls');
  const buttons = Object.fromEntries(Object.keys(directions).map(side => {
    const button = html(operations, 'button');
    button.type = 'button';
    button.dataset.side = side;
    button.dataset.eqCommand = '';
    return [side, button];
  }));
  const cards = html(section, 'div', 'mix-eq-compact-cards');
  const trackViews = deckIds.map(deck => {
    const card = html(cards, 'article', 'mix-eq-compact-card');
    card.dataset.deck = deck;
    const title = html(card, 'h3');
    const status = html(card, 'p', 'mix-eq-compact-status');
    const row = html(card, 'div', 'mix-eq-compact-bands');
    const views = bands.map(band => {
      const cell = html(row, 'div', 'mix-eq-compact-band');
      const label = html(cell, 'span');
      const value = html(cell, 'strong');
      return (model, track, words) => {
        cell.toggleAttribute('data-selected', model.draft?.band === band);
        content(label, words[band]);
        content(value, withUnit(track.values?.[band]));
      };
    });
    return (model, words) => {
      const track = model.cards[deck] || {};
      const name = 'Deck ' + deck + ' · ' + (track.name || '—');
      card.style.display = model.scope === 'AB' || model.scope === deck ? '' : 'none';
      content(title, name);
      title.title = name;
      content(status, words[track.status] || words.unavailable);
      status.title = track.detail || '';
      views.forEach(paint => paint(model, track, words));
    };
  });
  const preview = html(section, 'section', 'mix-eq-compact-preview');
  const previewTitle = html(preview, 'h3');
  const previewValue = html(preview, 'p');
  const previewRows = html(preview, 'p');
  return { buttons, update(model, words) {
    content(heading, words.title + ' · Deck ' + (model.scope === 'AB' ? 'A + B' : model.scope));
    trackViews.forEach(paint => paint(model, words));
    const draft = model.scope === 'AB' ? model.draft : null;
    preview.style.display = draft ? '' : 'none';
    if (!draft) return;
    content(previewTitle, words[draft.band] + ' · ' + words.shared);
    content(previewValue, withUnit(draft.value) + ' · ' + words.draft);
    content(previewRows, (draft.rows || []).map(row =>
      row.deck + ' ' + gainValue(row.before) + ' → ' + withUnit(row.after)).join(' / '));
  }};
}

export function mountEqView(host, { onGesture }) {
  const prefix = 'mixeq' + ++instance + '-';
  host.innerHTML = eqArtwork.replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')')
    .replace(/\bhref="#([^"]+)"/g, (_, id) => 'href="#' + prefix + id + '"');
  host.setAttribute('data-i18n-skip', '');
  const board = host.firstElementChild;
  const title = board.querySelector('[data-eq-title]');
  const subtitle = board.querySelector('[data-eq-subtitle]');
  const wells = [...board.querySelectorAll('[data-eq-layout]')];
  const zones = Object.fromEntries([...board.querySelectorAll('[data-mix-nav="inner"]')].map(zone => [zone.dataset.side, zone]));
  const single = drawSingle(board), pair = drawPair(board);
  const compact = compactView(host);
  let lastModel = '';

  function activate(event) {
    const target = event.target.closest?.('[data-mix-nav="inner"], [data-eq-command]');
    if (!target || !host.contains(target) || target.getAttribute('aria-disabled') !== 'false') return;
    if (event.type === 'keydown') {
      if (target.tagName === 'BUTTON' || !['Enter', ' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    onGesture(directions[target.dataset.side]);
  }

  host.addEventListener('click', activate);
  host.addEventListener('keydown', activate);
  return {
    board,
    update(model) {
      const key = JSON.stringify(model);
      if (key === lastModel) return;
      lastModel = key;
      const words = model.language?.startsWith('en') ? labels.en : labels.zh;
      const paired = model.scope === 'AB', layout = paired ? 'pair' : 'single';
      const enabled = !model.observing && !model.blocked;
      board.dataset.scope = model.scope;
      board.setAttribute('aria-label', words.title + ' · Deck ' + model.scope);
      content(title, words.title);
      content(subtitle, paired ? words.linked : words.single);
      if (model.scope === 'B') {
        board.style.setProperty('--eq-glass', '#312d38');
        board.style.setProperty('--eq-glass-edge', 'url(#' + prefix + 'gazemix-glass-edge-b)');
        board.style.setProperty('--eq-cut-slope', 'url(#' + prefix + 'gazemix-cut-slope-b)');
      } else {
        for (const name of ['--eq-glass', '--eq-glass-edge', '--eq-cut-slope']) board.style.removeProperty(name);
      }
      wells.forEach(well => { well.style.display = well.dataset.eqLayout === layout ? '' : 'none'; });
      (paired ? pair : single)(model, words);
      compact.update(model, words);
      for (const [side, zone] of Object.entries(zones)) {
        const band = bandForSide[side], button = compact.buttons[side];
        const caption = side === 'up' ? words.up : words[band];
        const abbreviated = band ? band.toUpperCase() : '';
        const secondary = zone.querySelector('[data-eq-nav-secondary]');
        const active = !!band && model.draft?.band === band;
        const visibleLabel = words === labels.zh && side === 'down' ? caption + ' ' + abbreviated
          : words === labels.en && side === 'up' ? 'Back to Sound & FX' : caption;
        content(zone.querySelector('[data-eq-nav-label]'), visibleLabel);
        if (secondary) content(secondary, words === labels.zh ? abbreviated : '');
        for (const command of [zone, button]) {
          command.setAttribute('aria-label', caption);
          command.setAttribute('aria-disabled', String(!enabled));
          command.toggleAttribute('data-eq-active', active);
        }
        zone.setAttribute('tabindex', enabled ? '0' : '-1');
        button.disabled = !enabled;
        content(button, caption);
      }
    },
    focusDirection(side) {
      const target = board.getClientRects().length ? zones[side] : compact.buttons[side];
      if (target?.getAttribute('aria-disabled') === 'false') target.focus();
    },
    destroy() {
      host.removeEventListener('click', activate);
      host.removeEventListener('keydown', activate);
      host.replaceChildren();
    },
  };
}

