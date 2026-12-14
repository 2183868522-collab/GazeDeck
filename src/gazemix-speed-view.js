import { make } from './gazemix-lcd-readout.js';
import { speedArtwork } from './gazemix-speed-artwork.js';

const XHTML = 'http://www.w3.org/1999/xhtml';
const deckIds = ['A', 'B'];
const gestures = { up:'上看', down:'下看', left:'左看', right:'右看' };
const ink = '#f2f2ec';
const muted = '#c5cace';
const amber = '#e5c794';
const neutral = '#c5cace';
const palettes = {
  A:{ ink:'#a8cbe3', print:'#c5cace', glass:'#323840', badge:'#182129' },
  B:{ ink:'#e9dafb', print:'#d6bcef', glass:'#312d38', badge:'#251e2f' },
};
const segments = {
  a:'M3.2 0H15.8L17.8 2L15.8 4H3.2L1.2 2Z',
  b:'M15 3.8L17 1.8L19 3.8V13.2L17 15.2L15 13.2Z',
  c:'M15 20.8L17 18.8L19 20.8V30.2L17 32.2L15 30.2Z',
  d:'M3.2 30H15.8L17.8 32L15.8 34H3.2L1.2 32Z',
  e:'M0 20.8L2 18.8L4 20.8V30.2L2 32.2L0 30.2Z',
  f:'M0 3.8L2 1.8L4 3.8V13.2L2 15.2L0 13.2Z',
  g:'M3.2 15H15.8L17.8 17L15.8 19H3.2L1.2 17Z',
};
const digitStates = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
const strings = {
  zh:{
    title:'速度控制', pair:'同时控制 Deck A + B', scope:'控制目标',
    pitch:'音高随速度变化', rate:'实际播放倍率', bpm:'计算 BPM', original:'原始 BPM',
    originalNote:'原始 BPM · 手动参考', reference:'匹配参考', preview:'匹配预览',
    target:'共同目标 BPM', current:'当前', wanted:'目标', proposed:'候选倍率', confirm:'确认后应用',
    up:'返回主界面', left:'恢复原速', right:'调节速度', linked:'联动调速',
    ratio:'保持倍率比例', down:'匹配另一轨 BPM', both:'匹配共同 BPM',
    rim:{ ratio:'保持比例' }, resetLabel:'恢复到原速（1 倍）',
    linkedLabel:'联动调节两轨速度，保持倍率比例',
    'demo-pair':'网页演示仅支持单轨匹配', 'needs-bpm':'请先填写两轨原始 BPM',
    'needs-target':'请填写共同目标 BPM', unread:'等待参考倍率回读', range:'候选倍率超出可调范围',
  },
  en:{
    title:'Speed Control', pair:'Controlling Deck A + B', scope:'Control target',
    pitch:'Pitch follows speed', rate:'Playback Rate', bpm:'Calculated BPM', original:'Source BPM',
    originalNote:'Source BPM · Manual reference', reference:'Match reference', preview:'Match preview',
    target:'Shared Target BPM', current:'Current', wanted:'Target', proposed:'Proposed rate', confirm:'Apply after confirmation',
    up:'Return to Home', left:'Reset Speed', right:'Adjust Speed', linked:'Linked Speed',
    ratio:'Keep rate ratio', down:'Match Other Deck', both:'Match Shared BPM',
    rim:{ left:'Reset', right:'Adjust', linked:'Linked', ratio:'Keep ratio' },
    resetLabel:'Reset speed to 1×', linkedLabel:'Adjust both deck speeds while keeping their rate ratio',
    'demo-pair':'Demo matching is single-deck only', 'needs-bpm':'Enter source BPM for both decks',
    'needs-target':'Enter a shared target BPM', unread:'Waiting for reference rate', range:'Proposed rate is out of range',
  },
};
let instance = 0;

function attr(node, name, value) {
  if (node.getAttribute(name) !== String(value)) node.setAttribute(name, value);
}

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function label(parent, x, y, size, fill = ink, anchor = 'middle', weight = 600) {
  return make(parent, 'text', { x, y, fill, font_size:size, text_anchor:anchor, font_weight:weight });
}

function html(parent, type, className) {
  const node = parent.ownerDocument.createElement(type);
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function instrumentLabel(parent, x, y, span, size) {
  const caption = label(parent, x, y, size, muted);
  for (const side of [-1, 1]) {
    make(parent, 'path', {
      d:'M' + (x + span * side) + ' ' + (y - 5) + 'h' + 22 * side,
      stroke:'currentColor', stroke_opacity:.42,
    });
  }
  return caption;
}

const fixed = (value, places) => Number.isFinite(value) ? value.toFixed(places) : '—';
const withUnit = (value, places, unit) => Number.isFinite(value) ? value.toFixed(places) + unit : '—';
function rateOffset(value) {
  if (!Number.isFinite(value)) return '';
  const percent = (value - 1) * 100;
  return (percent >= 0 ? '+' : '') + percent.toFixed(1).replace('-', '−');
}

function lcd(parent, prefix, center, y, scale, unit) {
  const group = make(parent, 'g', { role:'img' });
  let lastKey;
  return (number, places, color) => {
    const value = fixed(number, places);
    const key = value + '|' + color;
    if (lastKey === key) return;
    lastKey = key;
    group.replaceChildren();
    attr(group, 'aria-label', value === '—' ? value : value + ' ' + unit);
    if (value === '—') {
      text(label(group, center, y + 28 * scale, 23, muted), value);
      return;
    }
    const chars = Array.from(value);
    const width = (chars.reduce((sum, char) => sum + (char === '.' ? 8 : 23), 0) - 4) * scale;
    const start = center - (width + 8 + (unit === 'BPM' ? 29 : 18)) / 2;
    const run = make(group, 'g', { transform:'translate(' + start + ' ' + y + ') scale(' + scale + ')', fill:color });
    let offset = 0;
    for (const char of chars) {
      if (char === '.') {
        make(run, 'rect', { x:offset+1, y:31, width:3, height:3, rx:.5 });
        offset += 8;
      } else {
        const slot = make(run, 'g', { transform:'translate(' + offset + ' 0)' });
        for (const segment of Object.keys(segments)) {
          make(slot, 'use', { href:'#' + prefix + 'segment-' + segment, opacity:digitStates[Number(char)].includes(segment) ? 1 : .085 });
        }
        offset += 23;
      }
    }
    const unitX = start + width + 8, baseline = y + 34 * scale;
    if (unit === '×') {
      const length = Math.min(15, 12 * scale);
      make(group, 'path', { d:'M' + unitX + ' ' + (baseline-length-2) + 'l' + length + ' ' + length +
        'm' + -length + ' 0l' + length + ' ' + -length, fill:'none', stroke:color, stroke_width:1.85, stroke_linecap:'round' });
    } else {
      const caption = label(group, unitX, baseline, 13.5, color, 'start');
      attr(caption, 'style', 'font-family:Consolas,monospace;letter-spacing:.5px');
      text(caption, unit);
    }
  };
}

function boundedTrackName(node, value, width) {
  if (node.dataset.fullName === value) return;
  node.dataset.fullName = value;
  const chars = Array.from(value);
  const measure = () => node.getComputedTextLength?.() || Array.from(node.textContent).reduce(
    (total, char) => total + (/[\u3000-\u9fff]/u.test(char) ? 29 : 19), 0);
  text(node, value);
  if (measure() > width) {
    let low = 0, high = chars.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      text(node, chars.slice(0, mid).join('') + '…');
      if (measure() <= width) low = mid;
      else high = mid - 1;
    }
    text(node, chars.slice(0, low).join('') + '…');
  }
  attr(node, 'aria-label', value);
}

function trackPlate(block, x, width, pair) {
  const badge = make(block, 'rect', { x, y:334, width:31, height:31, rx:5 });
  const letter = label(block, x+15.5, 358, 24, ink, 'middle', 700);
  const name = label(block, x+46, 358, 29, ink, 'start', 700);
  const subtitle = pair ? label(block, x+47, 381, 14, muted, 'start') : null;
  return (deck, card) => {
    attr(badge, 'fill', palettes[deck].ink);
    attr(letter, 'fill', palettes[deck].badge);
    text(letter, deck);
    boundedTrackName(name, card.name || '—', width);
    if (subtitle) {
      attr(subtitle, 'fill', palettes[deck].ink);
      text(subtitle, 'Deck ' + deck);
    }
  };
}

function ratePanel(block, prefix, center) {
  const headline = make(block, 'g');
  const title = instrumentLabel(headline, center, 437, 67, 16);
  const rate = lcd(block, prefix, center-24, 453, 1.46, '×');
  const delta = label(block, center+111, 503, 24, ink, 'end', 700);
  const percent = label(block, center+116, 502, 14, muted, 'start');
  const divider = make(block, 'path', { d:'M' + (center-128) + ' 523H' + (center+128), stroke_opacity:.33 });
  const bpmLabel = label(block, center-69, 557, 15, muted);
  const bpm = lcd(block, prefix, center+57, 533, .82, 'BPM');
  return (deck, card, words) => {
    const palette = palettes[deck];
    attr(headline, 'color', palette.print);
    attr(title, 'fill', palette.print);
    attr(delta, 'fill', palette.ink);
    attr(percent, 'fill', palette.print);
    attr(divider, 'stroke', palette.print);
    attr(bpmLabel, 'fill', palette.print);
    text(title, words.rate);
    text(delta, rateOffset(card.rate));
    text(percent, Number.isFinite(card.rate) ? '%' : '');
    text(bpmLabel, words.bpm);
    rate(card.rate, 3, palette.ink);
    bpm(card.bpm, 1, palette.ink);
  };
}

function numberInput(node, hostAttribute, deck) {
  node.type = 'number';
  node.min = '1';
  node.max = '999';
  node.step = '0.1';
  node.inputMode = 'decimal';
  node.placeholder = '—';
  node.setAttribute(hostAttribute, deck || '');
  return node;
}

function paintInput(input, number, name, blocked) {
  attr(input, 'aria-label', name);
  input.disabled = Boolean(blocked);
  const value = Number.isFinite(number) ? number.toFixed(1) : '';
  if (input.ownerDocument.activeElement !== input && input.value !== value) input.value = value;
}

function svgField(slot, center, y, width, height, deck) {
  const color = deck ? palettes[deck].ink : amber;
  const readout = label(slot, center+20, y+height*.69, 21, color, 'end', 700);
  attr(readout, 'style', 'font-family:Consolas,monospace;font-variant-numeric:tabular-nums');
  const field = make(slot, 'foreignObject', { x:center-width/2+7, y:y+3, width:width/2+14, height:height-6 });
  const input = slot.ownerDocument.createElementNS(XHTML, 'input');
  input.className = 'mix-speed-field-input';
  input.style.setProperty('--speed-ink', color);
  numberInput(input, deck ? 'data-deck-source-bpm' : 'data-deck-match-bpm', deck);
  field.append(input);
  const pencil = make(slot, 'path', {
    d:'M7 17L8 13L16 5L19 8L11 16ZM14 7L17 10',
    transform:'translate(' + (center+width/2-27) + ' ' + (y+height/2-8) + ') scale(.667)',
    fill:'none', stroke:color, stroke_width:1.75, stroke_linecap:'round', stroke_linejoin:'round',
  });
  return (value, name, live, blocked) => {
    attr(field, 'display', live ? 'inline' : 'none');
    attr(pencil, 'display', live ? 'inline' : 'none');
    attr(readout, 'display', live ? 'none' : 'inline');
    if (live) paintInput(input, value, name, blocked);
    else text(readout, fixed(value, 1));
  };
}

function speedBlocks(board, layout) {
  return Object.fromEntries([...board.querySelectorAll('[data-speed-layout="' + layout + '"]')].map(block =>
    [block.dataset.speedBlock, block.querySelector('[data-speed-content]')]));
}

function matchStatus(match, words) {
  return match.available ? words.confirm : words[match.reason] || '—';
}

function buildSingle(board, prefix) {
  const blocks = speedBlocks(board, 'single');
  const track = trackPlate(blocks['a-track'], 506, 420, false);
  const scope = label(blocks.scope, 1125, 344, 14, muted);
  const deckLabel = label(blocks.scope, 1125, 373, 26, ink, 'middle', 700);
  const rate = ratePanel(blocks['a-readouts'], prefix, 681);
  const pitch = label(blocks['a-readouts'], 976, 573, 14, muted, 'end');
  const reference = label(blocks['b-reference'], 1175, 454, 18, muted);
  const referenceLabel = instrumentLabel(blocks['b-reference'], 1175, 492, 62, 14);
  const referenceValue = lcd(blocks['b-reference'], prefix, 1175, 509, .88, 'BPM');
  const sources = blocks['source-inputs'];
  const note = label(sources, 517, 646, 16, muted);
  const slots = sources.querySelectorAll('[data-speed-field]');
  text(label(sources, 714, 648, 16, muted), 'Deck A');
  text(label(sources, 998, 648, 16, muted), 'Deck B');
  const inputA = svgField(slots[0], 834, 620, 129, 37, 'A');
  const inputB = svgField(slots[1], 1118, 620, 129, 37, 'B');
  const match = blocks['single-match'];
  const heading = instrumentLabel(match, 840, 716, 97, 15);
  attr(heading, 'fill', amber);
  const beforeLabel = label(match, 713, 744, 14, muted);
  const before = lcd(match, prefix, 713, 753, .78, 'BPM');
  make(match, 'path', { d:'M820 760H857M850 753L857 760L850 767', fill:'none', stroke:muted,
    stroke_width:1.2, stroke_linecap:'round', stroke_linejoin:'round' });
  const targetLabel = label(match, 967, 744, 14, amber);
  const target = lcd(match, prefix, 967, 753, .78, 'BPM');
  const status = label(match, 840, 787, 14, muted);

  return (model, words) => {
    const deck = model.scope, peer = deck === 'A' ? 'B' : 'A';
    for (const key of ['a-track', 'scope', 'a-readouts']) {
      blocks[key].parentElement.style.setProperty('--speed-glass', palettes[deck].glass);
    }
    track(deck, model.decks[deck]);
    rate(deck, model.decks[deck], words);
    text(scope, words.scope);
    text(deckLabel, 'Deck ' + deck);
    attr(deckLabel, 'fill', palettes[deck].ink);
    text(pitch, model.live ? words.pitch : '');
    text(reference, words.reference + ' · Deck ' + peer);
    attr(reference, 'fill', palettes[peer].print);
    text(referenceLabel, words.bpm);
    referenceValue(model.decks[peer].bpm, 1, palettes[peer].print);
    text(note, words.originalNote);
    inputA(model.decks.A.sourceBpm, 'Deck A · ' + words.original, model.live, model.inputBlocked);
    inputB(model.decks.B.sourceBpm, 'Deck B · ' + words.original, model.live, model.inputBlocked);
    text(heading, 'Deck ' + deck + ' · ' + words.preview);
    text(beforeLabel, words.current);
    before(model.decks[deck].bpm, 1, neutral);
    text(targetLabel, words.wanted);
    target(model.match.target, 1, amber);
    text(status, matchStatus(model.match, words));
  };
}

function buildPair(board, prefix) {
  const blocks = speedBlocks(board, 'pair');
  const match = blocks['pair-match'];
  const heading = instrumentLabel(match, 840, 719, 75, 15);
  attr(heading, 'fill', amber);
  const input = svgField(match.querySelector('[data-speed-field]'), 840, 730, 133, 34);
  const status = label(match, 840, 788, 14, amber);
  make(match, 'path', { d:'M725 720V780M955 720V780', stroke:'#718682', stroke_opacity:.38 });
  const cards = deckIds.map((deck, index) => {
    const key = deck.toLowerCase(), center = index ? 1090 : 590;
    const plate = trackPlate(blocks[key+'-track'], index ? 874 : 506, index ? 289 : 242, true);
    const rate = ratePanel(blocks[key+'-readouts'], prefix, center);
    const sources = blocks[key+'-source-bpm'];
    const original = label(sources, center-85, 648, 16, muted);
    const field = svgField(sources.querySelector('[data-speed-field]'), center+70, 620, 129, 37, deck);
    const caption = label(match, center, 736, 15, muted);
    const candidate = lcd(match, prefix, center, 751, .79, '×');
    return (model, words) => {
      const card = model.decks[deck];
      plate(deck, card);
      rate(deck, card, words);
      text(original, words.original);
      field(card.sourceBpm, 'Deck ' + deck + ' · ' + words.original, model.live, model.inputBlocked);
      text(caption, deck + ' · ' + words.proposed);
      candidate(model.match.candidates[deck], 3, neutral);
    };
  });
  return (model, words) => {
    for (const paintCard of cards) paintCard(model, words);
    text(heading, words.target);
    input(model.match.target, words.target, model.live, model.inputBlocked);
    text(status, matchStatus(model.match, words));
  };
}

function compactField(parent, deck) {
  const field = html(parent, 'label', 'mix-speed-compact-field');
  const caption = html(field, 'span');
  const input = numberInput(html(field, 'input'), deck ? 'data-deck-source-bpm' : 'data-deck-match-bpm', deck);
  const readout = html(field, 'strong');
  return (value, name, live, blocked, visible = true) => {
    field.style.display = visible ? '' : 'none';
    text(caption, name);
    input.hidden = !live;
    readout.hidden = live;
    if (live) paintInput(input, value, name, blocked);
    else text(readout, fixed(value, 1));
  };
}

function buildCompact(host) {
  const section = html(host, 'section', 'mix-speed-compact');
  const heading = html(section, 'h2');
  const operations = html(section, 'div', 'mix-speed-compact-controls');
  const buttons = Object.fromEntries(Object.keys(gestures).map(side => {
    const button = html(operations, 'button');
    button.type = 'button';
    button.dataset.speedSide = side;
    return [side, button];
  }));
  const decks = html(section, 'div', 'mix-speed-compact-decks');
  const cards = deckIds.map(deck => {
    const card = html(decks, 'article', 'mix-speed-compact-card');
    card.dataset.deck = deck;
    const title = html(card, 'h3');
    const rate = html(card, 'p', 'mix-speed-compact-rate');
    const bpm = html(card, 'p');
    const field = compactField(card, deck);
    return (model, words) => {
      const data = model.decks[deck], selected = model.scope === 'AB' || model.scope === deck;
      attr(card, 'data-speed-reference', !selected);
      text(title, 'Deck ' + deck + ' · ' + (selected ? data.name || '—' : words.reference));
      const delta = rateOffset(data.rate);
      rate.hidden = !selected;
      text(rate, words.rate + ' · ' + withUnit(data.rate, 3, '×') + (delta ? ' / ' + delta + '%' : ''));
      text(bpm, words.bpm + ' · ' + withUnit(data.bpm, 1, ' BPM'));
      field(data.sourceBpm, 'Deck ' + deck + ' · ' + words.original, model.live, model.inputBlocked);
    };
  });
  const match = html(section, 'section', 'mix-speed-compact-match');
  const matchTitle = html(match, 'h3');
  const summary = html(match, 'p');
  const target = compactField(match);
  const status = html(match, 'p');
  return { buttons, paint(model, words) {
    const pair = model.scope === 'AB';
    text(heading, words.title + ' · Deck ' + (pair ? 'A + B' : model.scope));
    for (const paintCard of cards) paintCard(model, words);
    text(matchTitle, words.preview);
    const targetValue = withUnit(model.match.target, 1, ' BPM');
    text(summary, pair
      ? words.proposed + ' · ' + deckIds.map(deck => deck + ' ' +
        withUnit(model.match.candidates[deck], 3, '×')).join(' / ')
      : withUnit(model.decks[model.scope].bpm, 1, ' BPM') + ' → ' + targetValue);
    target(model.match.target, words.target, model.live, model.inputBlocked, pair && model.live);
    text(status, matchStatus(model.match, words));
  }};
}

export function mountSpeedView(host, { onGesture }) {
  const prefix = 'mixspeed' + ++instance + '-';
  host.innerHTML = speedArtwork.replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')')
    .replace(/\bhref="#([^"]+)"/g, (_, id) => 'href="#' + prefix + id + '"');
  host.setAttribute('data-i18n-skip', '');
  const board = host.firstElementChild;
  attr(board, 'role', 'group');
  const defs = board.querySelector('defs');
  for (const [segment, shape] of Object.entries(segments)) {
    make(defs, 'path', { id:prefix+'segment-'+segment, d:shape });
  }
  const title = board.querySelector('[data-speed-title]');
  const subtitle = board.querySelector('[data-speed-subtitle]');
  const zones = Object.fromEntries([...board.querySelectorAll('[data-mix-nav="inner"]')].map(zone => [zone.dataset.side, zone]));
  const single = buildSingle(board, prefix), pair = buildPair(board, prefix);
  const compact = buildCompact(host);
  const wells = [...board.querySelectorAll('[data-speed-layout]')];
  let lastModel;

  function activate(event) {
    const zone = event.target.closest?.('[data-mix-nav="inner"], [data-speed-side]');
    if (!zone || !host.contains(zone) || zone.disabled || zone.getAttribute('aria-disabled') !== 'false') return;
    if (event.type === 'keydown') {
      if (zone.tagName === 'BUTTON' || !['Enter',' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    onGesture(gestures[zone.dataset.side || zone.dataset.speedSide]);
  }
  function commitInput(event) {
    if (event.key === 'Enter' && event.target.matches?.('input[type=number]')) event.target.blur();
  }
  host.addEventListener('click', activate);
  host.addEventListener('keydown', activate);
  host.addEventListener('keydown', commitInput);

  return {
    board,
    setModel(model) {
      const key = JSON.stringify(model);
      if (lastModel === key) return;
      lastModel = key;
      const words = model.language.startsWith('en') ? strings.en : strings.zh;
      const paired = model.scope === 'AB';
      attr(board, 'aria-label', words.title + ' · Deck ' + model.scope);
      attr(board, 'data-scope', model.scope);
      text(title, words.title);
      const scaleNote = paired ? words.pair + (model.live ? ' · ' + words.pitch : '') : 'PLAYBACK RATE';
      text(subtitle, scaleNote);
      for (const [side, zone] of Object.entries(zones)) {
        const linked = side === 'right' && paired;
        const captionKey = linked ? 'linked' : side === 'down' && paired ? 'both' : side;
        const caption = words[captionKey];
        const disabled = Boolean(model.blocked || side === 'down' && paired && !model.live);
        text(zone.querySelector('[data-speed-nav-label]'), words.rim[captionKey] ?? caption);
        const secondary = zone.querySelector('[data-speed-nav-secondary]');
        const hint = side === 'left' ? '1×' : linked ? words.ratio : '';
        if (secondary) text(secondary, linked ? words.rim.ratio : hint);
        const accessibleLabel = side === 'left' ? words.resetLabel : linked ? words.linkedLabel : caption;
        attr(zone, 'aria-label', accessibleLabel);
        attr(zone, 'aria-disabled', disabled);
        attr(zone, 'tabindex', disabled ? -1 : 0);
        const button = compact.buttons[side];
        text(button, hint ? caption + ' · ' + hint : caption);
        attr(button, 'aria-label', accessibleLabel);
        attr(button, 'aria-disabled', disabled);
        button.disabled = disabled;
      }
      for (const well of wells) attr(well, 'display', well.dataset.speedLayout === (paired ? 'pair' : 'single') ? 'inline' : 'none');
      (paired ? pair : single)(model, words);
      compact.paint(model, words);
    },
    focusSide(side) {
      const zone = zones[side], button = compact.buttons[side];
      if (zone?.getClientRects().length && zone.getAttribute('aria-disabled') === 'false') zone.focus();
      else if (button?.getClientRects().length && !button.disabled) button.focus();
    },
    destroy() {
      host.removeEventListener('click', activate);
      host.removeEventListener('keydown', activate);
      host.removeEventListener('keydown', commitInput);
      host.replaceChildren();
    },
  };
}
