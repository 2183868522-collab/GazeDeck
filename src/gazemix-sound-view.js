import { soundArtwork } from './gazemix-sound-artwork.js';
import { digitWidth, digits, make } from './gazemix-lcd-readout.js';

const bands = ['low', 'mid', 'high'];
const effects = ['reverb', 'delay', 'chorus'];
const gestures = { up:'上看', down:'下看', left:'左看', right:'右看' };
const words = {
  zh:{ title:'声音与效果', both:'同时控制 Deck A + B', target:'控制目标',
    volume:'轨道音量', eq:'三段 EQ', fx:'效果器', mix:'干湿比',
    reverb:'混响', delay:'延迟', chorus:'合唱', on:'开启', off:'关闭', stored:'设定', unread:'待读取',
    up:'返回主界面', down:'进入效果器', left:'三段 EQ', right:'调节音量' },
  en:{ title:'Sound & Effects', both:'Controlling Deck A + B', target:'Control target',
    volume:'Track volume', eq:'3-band EQ', fx:'Effects', mix:'Wet/dry mix',
    reverb:'Reverb', delay:'Delay', chorus:'Chorus', on:'On', off:'Off', stored:'Set to', unread:'Not read',
    up:'Return to Home', down:'Open Effects', left:'3-band EQ', right:'Volume' },
};
const mint = '#a8cbe3';
const lilac = '#e9dafb';
const ink = '#f2f2ec';
const muted = '#c5cace';
let instance = 0;

function attr(node, key, value) {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key, value);
}

function text(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function label(parent, x, y, size, fill = ink, anchor = 'start', weight = 600) {
  return make(parent, 'text', { x, y, font_size:size, fill, text_anchor:anchor, font_weight:weight });
}

function html(parent, tag, className) {
  const node = parent.ownerDocument.createElement(tag);
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function bounded(node, full, width) {
  if (node.dataset.fullTitle === full) return;
  node.dataset.fullTitle = full;
  attr(node, 'aria-label', full);
  text(node, full);
  const fontSize = Number(node.getAttribute('font-size'));
  const measure = () => node.getComputedTextLength() || Array.from(node.textContent).reduce(
    (sum, char) => sum + fontSize * (char.codePointAt(0) > 255 ? 1 : .69), 0);
  if (measure() <= width) return;
  const chars = Array.from(full);
  let low = 0, high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    text(node, chars.slice(0, mid).join('') + '…');
    if (measure() <= width) low = mid;
    else high = mid - 1;
  }
  text(node, chars.slice(0, low).join('') + '…');
}

function lcd(parent, center, y, scale, unitSize) {
  const numeral = make(parent, 'g');
  const suffix = label(parent, center, y + 45 * scale, unitSize);
  return (value, unit, color) => {
    const hasValue = value !== '—';
    const width = hasValue ? digitWidth(value) * scale : 0;
    const left = center - (width + unitSize * 1.4) / 2;
    digits(numeral, value, hasValue ? left + width / 2 : center, y, color, scale);
    attr(suffix, 'x', left + width + 4);
    attr(suffix, 'fill', color);
    text(suffix, hasValue ? unit : '');
  };
}

function paintEffect(cell, reading, w, color) {
  const enabled = reading?.enabled;
  const known = typeof enabled === 'boolean';
  const amount = Number.isFinite(reading?.amount) ? String(Number(reading.amount.toFixed(1))) : '—';
  text(cell.name, w[cell.key]);
  text(cell.state, known ? (enabled ? w.on : w.off) : '');
  attr(cell.pill, 'display', known ? 'inline' : 'none');
  attr(cell.pill, 'fill', enabled ? color : '#9faeaa');
  attr(cell.state, 'fill', enabled ? color : '#bac6c0');
  cell.value(enabled ? amount : '—', '%', color);
  attr(cell.run, 'display', enabled ? 'inline' : 'none');
  const detail = known ? (amount === '—' ? '—' : w.stored + ' ' + amount + '%') : w.unread;
  text(cell.detail, enabled ? '' : detail);
  return {
    title: known ? w[cell.key] + ' · ' + w[enabled ? 'on' : 'off'] : w[cell.key],
    detail: enabled && amount !== '—' ? amount + '%' : detail,
  };
}

function buildDeck(board, layout, deck) {
  const blocks = {};
  const wells = [...board.querySelectorAll('[data-sound-layout="' + layout + '"][data-deck="' + deck + '"]')];
  for (const well of wells) {
    const group = well.querySelector('[data-sound-block]');
    blocks[group.dataset.soundBlock] = group;
  }
  const pair = layout === 'pair';
  const axes = pair ? (deck === 'A' ? [465,609,753] : [927,1071,1215]) : [541,840,1139];
  const start = pair ? (deck === 'A' ? 404 : 865) : 405;
  const trackX = deck === 'A' ? 506 : 874;
  const badge = make(blocks.identity, 'rect', { x:trackX, y:334, width:31, height:31, rx:5 });
  const deckLetter = label(blocks.identity, trackX + 15.5, 358.18, 24.18, ink, 'middle', 700);
  const trackName = label(blocks.identity, trackX + 46, 358, 29, ink, 'start', 700);
  const trackDeck = pair ? label(blocks.identity, trackX + 47, 381, 14) : null;
  const targetCaption = pair ? null : label(blocks.target, 1105, 344, 14, muted, 'middle');
  const target = pair ? null : label(blocks.target, 1105, 373, 26, ink, 'middle', 700);
  const volumeCaption = label(blocks.volume, pair ? axes[1] - 142 : 633, 455, 19);
  const volume = lcd(blocks.volume, pair ? axes[1] + 76 : 902, 430, .9, 17);
  const eqCaption = label(blocks.eq, start, 526, 17);
  const eqDot = make(blocks.eq, 'circle', { cx:start+84, cy:521, r:3 });
  const eqState = label(blocks.eq, start + 95, 526, 16);
  const eq = axes.map((x, i) => {
    const width = pair ? 64 : 86;
    const value = lcd(blocks.eq, x, 568, .63, 13.5);
    if (i) make(blocks.eq, 'path', {d:'M' + (axes[i-1]+x)/2 + ' 543V614', stroke:'#77968d', stroke_opacity:.32 });
    text(label(blocks.eq, x, 560, 15, muted, 'middle'), bands[i].toUpperCase());
    const ticks = make(blocks.eq, 'g');
    for (let j = -6; j <= 6; j++) {
      make(ticks, 'path', { d:'M' + (x + j * width / 12) + ' 609v' + (j === 0 ? 7 : 4),
        stroke:'currentColor', stroke_opacity:j === 0 ? .48 : .23 });
    }
    const cursor = make(ticks, 'path', { d:'M' + x + ' 607v11', stroke:'currentColor', stroke_width:2 });
    return { value, cursor, ticks, width };
  });
  const headings = make(blocks['fx-reverb'].parentElement.parentElement, 'g', { pointer_events:'none' });
  const fxCaption = label(headings, start, 661, 17);
  const fxMix = label(headings, axes[2] + 49, 661, 14, muted, 'end');
  const fx = effects.map((key, i) => {
    const x = axes[i], group = blocks['fx-' + key];
    const name = label(group, x - 46, 712, 17, ink, 'start', 700);
    const pill = make(group, 'rect', { x:x+3, y:693, width:45, height:24, rx:5, fill_opacity:.12 });
    const state = label(group, x + 25.5, 711, 16, ink, 'middle');
    const run = make(group, 'g');
    const value = lcd(run, x, 729, .56, 14);
    const detail = label(group, x, 754, 15, muted, 'middle');
    return { key, name, pill, state, run, value, detail };
  });
  return { layout, deck, wells, headings, badge, deckLetter, trackName, trackDeck, targetCaption, target,
    volumeCaption, volume, eqCaption, eqDot, eqState, eq, fxCaption, fxMix, fx };
}

function makeCompact(host) {
  const section = html(host, 'section', 'mix-sound-compact');
  const heading = html(section, 'h2');
  const controls = html(section, 'div', 'mix-sound-compact-controls');
  const buttons = Object.fromEntries(Object.keys(gestures).map(side => {
    const button = html(controls, 'button');
    button.type = 'button';
    button.dataset.soundSide = side;
    return [side, button];
  }));
  const decks = html(section, 'div', 'mix-sound-compact-decks');
  const cards = {};
  for (const deck of ['A', 'B']) {
    const card = html(decks, 'article', 'mix-sound-compact-card');
    card.dataset.deck = deck;
    const title = html(card, 'h3');
    const volume = html(card, 'p', 'mix-sound-compact-volume');
    const volumeCaption = html(volume, 'span');
    const value = html(volume, 'strong');
    const eqCaption = html(card, 'h4');
    const eqGroup = html(card, 'div', 'mix-sound-compact-eq');
    const eq = bands.map(() => html(eqGroup, 'span'));
    const fxCaption = html(card, 'h4');
    const fxGroup = html(card, 'div', 'mix-sound-compact-fx');
    const fx = effects.map(() => {
      const cell = html(fxGroup, 'div', 'mix-sound-compact-effect');
      return { title:html(cell, 'strong'), detail:html(cell, 'small') };
    });
    cards[deck] = { card, title, volumeCaption, value, eqCaption, eq, fxCaption, fx };
  }
  return { section, heading, buttons, cards };
}

function db(value, signed = false) {
  if (!Number.isFinite(value)) return '—';
  return (signed && value > 0 ? '+' : '') + value.toFixed(1).replace('-', '−');
}

export function mountSoundView(host, { onGesture }) {
  const prefix = 'mixsound' + ++instance + '-';
  host.innerHTML = soundArtwork.replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')')
    .replace(/\bhref="#([^"]+)"/g, (_, id) => 'href="#' + prefix + id + '"');
  host.setAttribute('data-i18n-skip', '');
  const board = host.firstElementChild;
  const title = board.querySelector('[data-sound-title]');
  const subtitle = board.querySelector('[data-sound-subtitle]');
  const zones = [...board.querySelectorAll('[data-mix-nav="inner"]')];
  const decks = [buildDeck(board, 'single', 'A'), buildDeck(board, 'pair', 'A'), buildDeck(board, 'pair', 'B')];
  const compact = makeCompact(host);
  let blocked = true, previousModel = '';

  function activate(event) {
    const zone = event.target.closest('[data-mix-nav="inner"], [data-sound-side]');
    if (!zone || blocked || !host.contains(zone)) return;
    if (event.type === 'keydown') {
      if (zone.tagName === 'BUTTON' || !['Enter', ' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    onGesture(gestures[zone.dataset.side || zone.dataset.soundSide]);
  }
  host.addEventListener('click', activate);
  host.addEventListener('keydown', activate);

  let lastLayout;
  function setModel(model) {
    const signature = JSON.stringify(model);
    if (signature === previousModel) return;
    previousModel = signature;
    blocked = model.blocked;
    const w = model.language.startsWith('en') ? words.en : words.zh;
    const pair = model.scope === 'AB';
    const layout = pair ? 'pair' : 'single';
    const unit = model.live ? 'dB' : '%';
    text(title, w.title);
    text(subtitle, pair ? w.both : 'SOUND & EFFECTS');
    attr(board, 'aria-label', w.title + ' · Deck ' + model.scope);
    attr(board, 'data-scope', model.scope);
    text(compact.heading, w.title + ' · Deck ' + model.scope);
    for (const zone of zones) {
      const side = zone.dataset.side;
      text(zone.querySelector('[data-sound-nav-label]'), w[side]);
      attr(zone, 'aria-label', w[side]);
      attr(zone, 'aria-disabled', blocked);
      attr(zone, 'tabindex', blocked ? -1 : 0);
      text(compact.buttons[side], w[side]);
      compact.buttons[side].disabled = blocked;
    }
    for (const item of decks) {
      const visible = item.layout === layout;
      const id = pair ? item.deck : model.scope;
      if (layout !== lastLayout) {
        for (const well of item.wells) attr(well, 'display', visible ? 'inline' : 'none');
        attr(item.headings, 'display', visible ? 'inline' : 'none');
        delete item.trackName.dataset.fullTitle;
      }
      if (!visible) continue;
      const color = id === 'A' ? mint : lilac;
      for (const well of item.wells) attr(well.querySelector('[data-sound-glass]'), 'fill',
        'url(#' + prefix + 'tracks-glass-' + id.toLowerCase() + ')');
      const data = model.decks[id];
      attr(item.badge, 'fill', color);
      attr(item.deckLetter, 'fill', id === 'A' ? '#182129' : '#251e2f');
      text(item.deckLetter, id);
      bounded(item.trackName, data.name || '—', pair ? (id === 'A' ? 270 : 315) : 400);
      if (item.trackDeck) {
        attr(item.trackDeck, 'fill', color);
        text(item.trackDeck, 'Deck ' + id);
      } else {
        text(item.targetCaption, w.target);
        text(item.target, 'Deck ' + id);
        attr(item.target, 'fill', color);
      }
      const volume = db(data.volume);
      text(item.volumeCaption, w.volume);
      item.volume(volume, unit, color);
      const state = data.eq?.enabled === true ? w.on : data.eq?.enabled === false ? w.off : '—';
      const stateColor = data.eq?.enabled === true ? color : muted;
      text(item.eqCaption, w.eq);
      text(item.eqState, state);
      attr(item.eqState, 'fill', stateColor);
      attr(item.eqDot, 'fill', stateColor);
      for (let index = 0; index < item.eq.length; index++) {
        const band = bands[index], row = item.eq[index], gain = data.eq?.[band];
        row.value(db(gain, true), 'dB', stateColor);
        attr(row.ticks, 'color', stateColor);
        attr(row.cursor, 'display', Number.isFinite(gain) ? 'inline' : 'none');
        if (Number.isFinite(gain)) attr(row.cursor, 'transform', 'translate(' + gain * row.width / 48 + ' 0)');
      }
      text(item.fxCaption, w.fx);
      text(item.fxMix, w.mix);
      const card = compact.cards[id];
      text(card.title, 'Deck ' + id + ' · ' + (data.name || '—'));
      text(card.volumeCaption, w.volume);
      text(card.value, volume === '—' ? volume : volume + ' ' + unit);
      text(card.eqCaption, w.eq + ' · ' + state);
      item.eq.forEach((_, index) => {
        const band = bands[index], gain = db(data.eq?.[band], true);
        text(card.eq[index], band.toUpperCase() + ' ' + gain + (gain === '—' ? '' : ' dB'));
      });
      text(card.fxCaption, w.fx);
      item.fx.forEach((cell, index) => {
        const reading = paintEffect(cell, data.fx?.[cell.key], w, color);
        text(card.fx[index].title, reading.title);
        text(card.fx[index].detail, reading.detail);
      });
    }
    for (const deck of ['A', 'B']) compact.cards[deck].card.hidden = !pair && deck !== model.scope;
    lastLayout = layout;
  }

  return { board, setModel, destroy() {
    host.removeEventListener('click', activate);
    host.removeEventListener('keydown', activate);
    host.replaceChildren();
  } };
}
