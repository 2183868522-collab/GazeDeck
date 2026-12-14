import { fxArtwork } from './gazemix-fx-artwork.js';
import { make } from './gazemix-lcd-readout.js';
import { EFFECTS } from './soundcraft-effects-client.js';

const gestures = { up:'上看', down:'下看', left:'左看', right:'右看' };
const words = {
  zh: {
    title:'效果器', linked:'AB 联动', up:'返回声音与效果', right:'下一效果',
    reverb:'混响', delay:'延迟', chorus:'合唱', on:'开启', off:'关闭',
    bypass:'旁路', missing:'未添加', unread:'待读取', unavailable:'不可用', stored:'设定值',
    adjust:effect => '调节' + effect,
    toggle:(effect, enabled, pair) => (pair ? '两轨' : '') + (enabled ? '关闭' : '开启') + effect,
  },
  en: {
    title:'Effects', linked:'Linked Decks', up:'Back to Sound & FX', right:'Next FX',
    reverb:'Reverb', delay:'Delay', chorus:'Chorus', on:'On', off:'Off',
    bypass:'Bypassed', missing:'Not installed', unread:'Not read', unavailable:'Unavailable', stored:'Stored',
    adjust:effect => 'Adjust ' + effect,
    toggle:(effect, enabled, pair) => (enabled ? 'Disable ' : 'Enable ') + effect + (pair ? ' · A+B' : ''),
  },
};
const mint = '#a8cbe3';
const lilac = '#e9dafb';
const ink = '#f2f2ec';
const muted = '#c5cace';
const amber = '#f1f3f2';
const deckIds = ['A', 'B'];
const percentFormat = new Intl.NumberFormat('en', { maximumFractionDigits:1, useGrouping:false });
let instances = 0;

function label(parent, x, y, size, weight = 600) {
  return make(parent, 'text', { x, y, font_size:size, fill:ink, text_anchor:'middle', font_weight:weight });
}

function fitted(node, text, maxWidth) {
  node.textContent = text;
  const width = node.getComputedTextLength();
  if (!width || width <= maxWidth) return width;
  const characters = Array.from(text);
  let low = 0, high = characters.length;
  while (low < high) {
    const count = Math.ceil((low + high) / 2);
    node.textContent = characters.slice(0, count).join('') + '…';
    if (node.getComputedTextLength() <= maxWidth) low = count;
    else high = count - 1;
  }
  node.textContent = characters.slice(0, low).join('') + '…';
  return node.getComputedTextLength();
}

function titleTip(parent) {
  return make(parent, 'title');
}

function identity(block, paired, deck) {
  const y = paired ? (deck === 'A' ? 338 : 780) : 426.5;
  const group = block.querySelector('[data-fx-track]');
  const tip = titleTip(group);
  const badge = make(group, 'rect', { x:0, y:y-15.5, width:31, height:31, rx:5 });
  const letter = label(group, 15.5, y+8.5, 24, 700);
  const name = label(group, 46, y+8.5, 29, 700);
  name.setAttribute('text-anchor', 'start');
  return {group, tip, badge, letter, name};
}

function paintIdentity(item, paired, deck, name) {
  const full = name || '—';
  item.tip.textContent = 'Deck ' + deck + ' · ' + full;
  item.badge.setAttribute('fill', deck === 'A' ? mint : lilac);
  item.letter.setAttribute('fill', deck === 'A' ? '#182129' : '#251e2f');
  item.letter.textContent = deck;
  const measured = fitted(item.name, full, paired ? 470 : 550);
  const x = paired ? 840 - (46 + measured) / 2 : 506;
  item.group.setAttribute('transform', 'translate(' + x + ' 0)');
}

function drawCells(block, paired, deck) {
  const xs = paired ? [661.5, 936.5, 1211.5] : [520, 840, 1160];
  const y = paired ? (deck === 'A' ? 465 : 653) : 600;
  return EFFECTS.map((effect, index) => {
    const group = block.querySelector('[data-fx-effect="' + effect + '"]');
    const x = xs[index];
    const tip = titleTip(group);
    const heading = paired ? null : label(group, x, 556, 27, 700);
    const mark = paired ? null : make(group, 'path', {
      d:'M' + (x-28) + ' 570h56', stroke:amber, stroke_width:2.6, stroke_linecap:'round',
    });
    const dot = paired ? null : make(group, 'circle', { cx:x, cy:550, r:3.2 });
    const number = label(group, x, paired ? y-4 : 627, paired ? 38 : 53, 700);
    const value = make(number, 'tspan');
    const percent = make(number, 'tspan', { dx:6, font_size:paired ? 16 : 21 }, '%');
    const status = label(group, x, paired ? y+22 : 556, paired ? 17 : 18);
    const width = paired ? 122 : 143, pitch = width / 10;
    const meter = make(group, 'g', { aria_hidden:'true' });
    const steps = Array.from({length:10}, (_, i) => {
      const attributes = { x:x-width/2+i*pitch, y:paired ? y+37 : 650, height:4, rx:1 };
      const inactive = make(meter, 'rect', {...attributes, width:pitch-3, opacity:.16});
      const active = make(meter, 'rect', {...attributes, width:0, opacity:.85});
      return {inactive, active};
    });
    return {effect, x, group, tip, heading, mark, dot, number, value, percent, status, meter, steps, pitch};
  });
}

function displayReading(reading, labels, paired) {
  const state = reading?.status || 'unread';
  const amount = Number.isFinite(reading?.amount) ? reading.amount : null;
  const value = amount === null ? '—' : percentFormat.format(amount);
  const stored = amount !== null && (state === 'off' || state === 'bypass');
  const status = paired && stored ? labels.stored + ' · ' + labels[state] : labels[state];
  return {state, amount, value, stored, status};
}

function paintCell(cell, reading, labels, selected, color, paired) {
  const {state, amount, value, stored, status} = displayReading(reading, labels, paired);
  cell.group.dataset.fxStatus = state;
  cell.group.toggleAttribute('data-fx-selected', selected);
  const active = state === 'on';
  cell.status.textContent = status;
  cell.status.setAttribute('fill', active ? color : muted);
  if (cell.heading) {
    cell.heading.textContent = labels[cell.effect];
    cell.heading.setAttribute('fill', selected ? amber : ink);
    cell.heading.setAttribute('font-size', selected ? 33 : 27);
    cell.mark.style.display = selected ? '' : 'none';
    const headingWidth = cell.heading.getComputedTextLength();
    const statusWidth = cell.status.getComputedTextLength();
    const start = cell.x - (headingWidth + 27 + statusWidth) / 2;
    cell.heading.setAttribute('x', start + headingWidth / 2);
    cell.mark.setAttribute('d', 'M' + start + ' 570h' + headingWidth);
    cell.dot.setAttribute('cx', start + headingWidth + 12);
    cell.dot.setAttribute('fill', active ? color : muted);
    cell.status.setAttribute('x', start + headingWidth + 27 + statusWidth / 2);
  }
  cell.value.textContent = !paired && stored ? labels.stored + ' ' + value : value;
  cell.percent.style.display = amount === null ? 'none' : '';
  cell.number.setAttribute('fill', active ? color : muted);
  if (!paired) cell.number.setAttribute('font-size', active ? (selected ? 60 : 44) : stored ? 25 : 36);
  cell.meter.style.display = amount === null ? 'none' : '';
  cell.meter.setAttribute('fill', color);
  cell.steps.forEach(({active:step}, index) => {
    const fraction = active ? Math.max(0, Math.min(1, amount / 10 - index)) : 0;
    step.setAttribute('width', (cell.pitch - 3) * fraction);
  });
  cell.tip.textContent = labels[cell.effect] + ' · ' + status + (amount === null ? '' : ' · ' + value + '%')
    + (reading?.reason && labels === words.zh ? ' · ' + reading.reason : '');
}

function html(parent, tag, className) {
  const element = parent.ownerDocument.createElement(tag);
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function compactView(host) {
  const section = html(host, 'section', 'mix-fx-compact');
  const heading = html(section, 'h2');
  const keys = html(section, 'div', 'mix-fx-compact-controls');
  const buttons = Object.fromEntries(Object.keys(gestures).map(side => {
    const button = html(keys, 'button');
    button.type = 'button';
    button.dataset.fxSide = side;
    return [side, button];
  }));
  const decks = html(section, 'div', 'mix-fx-compact-decks');
  const cards = Object.fromEntries(deckIds.map(deck => {
    const card = html(decks, 'article', 'mix-fx-compact-card');
    card.dataset.deck = deck;
    const title = html(card, 'h3');
    const grid = html(card, 'div', 'mix-fx-compact-readouts');
    const cells = EFFECTS.map(effect => {
      const cell = html(grid, 'div', 'mix-fx-compact-cell');
      return {effect, cell, name:html(cell, 'span'), amount:html(cell, 'strong'), state:html(cell, 'small')};
    });
    return [deck, {card, title, cells}];
  }));
  return {heading, buttons, cards};
}

export function mountFxView(host, { onGesture }) {
  const prefix = 'mixfx' + ++instances + '-';
  host.innerHTML = fxArtwork.replace(/\bid="([^"]+)"/g, (_, id) => 'id="' + prefix + id + '"')
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + prefix + id + ')')
    .replace(/\bhref="#([^"]+)"/g, (_, id) => 'href="#' + prefix + id + '"');
  host.setAttribute('data-i18n-skip', '');
  const board = host.firstElementChild;
  const title = board.querySelector('[data-fx-title]');
  const subtitle = board.querySelector('[data-fx-subtitle]');
  const zones = Object.fromEntries([...board.querySelectorAll('[data-mix-nav="inner"]')].map(node => [node.dataset.side, node]));
  const wells = [...board.querySelectorAll('[data-fx-layout]')];
  const find = (layout, block) => board.querySelector('[data-fx-layout="' + layout + '"][data-fx-block="' + block + '"]');
  const makeDeck = (layout, deck) => ({
    track:identity(find(layout, deck.toLowerCase() + '-track'), layout === 'pair', deck),
    cells:drawCells(find(layout, deck.toLowerCase() + '-fx-strip'), layout === 'pair', deck),
  });
  const single = makeDeck('single', 'A');
  const pair = { A:makeDeck('pair', 'A'), B:makeDeck('pair', 'B') };
  const headers = EFFECTS.map(effect => ({
    effect,
    label:board.querySelector('[data-fx-heading="' + effect + '"]'),
    mark:board.querySelector('[data-fx-heading-mark="' + effect + '"]'),
  }));
  const compact = compactView(host);
  let last = '';

  function activate(event) {
    const target = event.target.closest?.('[data-mix-nav="inner"], [data-fx-side]');
    if (!target || !host.contains(target) || target.getAttribute('aria-disabled') !== 'false') return;
    if (event.type === 'keydown') {
      if (target.tagName === 'BUTTON' || !['Enter', ' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    onGesture(gestures[target.dataset.side || target.dataset.fxSide]);
  }
  host.addEventListener('click', activate);
  host.addEventListener('keydown', activate);

  return {
    board,
    update(model) {
      const signature = JSON.stringify(model) + ':' + !!board.getClientRects().length;
      if (signature === last) return;
      last = signature;
      const labels = model.language?.startsWith('en') ? words.en : words.zh;
      const selected = model.selected;
      const paired = model.scope === 'AB';
      const layout = paired ? 'pair' : 'single';
      const visibleDecks = paired ? deckIds : [model.scope];
      board.dataset.scope = model.scope;
      board.dataset.fxSelected = selected;
      title.textContent = labels.title;
      subtitle.textContent = paired ? labels.linked : '';
      board.setAttribute('aria-label', labels.title + ' · Deck ' + model.scope);
      compact.heading.textContent = labels.title + ' · Deck ' + model.scope;
      wells.forEach(well => { well.style.display = well.dataset.fxLayout === layout ? '' : 'none'; });
      if (model.scope === 'B') {
        board.style.setProperty('--fx-glass', '#312d38');
        board.style.setProperty('--fx-cut-slope', 'url(#' + prefix + 'gazemix-cut-slope-b)');
        board.style.setProperty('--fx-glass-edge', 'url(#' + prefix + 'gazemix-glass-edge-b)');
      } else {
        ['--fx-glass','--fx-cut-slope','--fx-glass-edge'].forEach(name => board.style.removeProperty(name));
      }

      for (const {effect, label:caption, mark} of headers) {
        caption.textContent = labels[effect];
        caption.setAttribute('fill', selected === effect ? amber : ink);
        mark.setAttribute('opacity', selected === effect ? '1' : '0');
      }
      for (const deck of deckIds) {
        const card = compact.cards[deck];
        card.card.hidden = !visibleDecks.includes(deck);
        if (card.card.hidden) continue;
        const data = model.decks[deck] || {};
        const item = paired ? pair[deck] : single;
        const color = deck === 'A' ? mint : lilac;
        paintIdentity(item.track, paired, deck, data.name);
        card.title.textContent = 'Deck ' + deck + ' · ' + (data.name || '—');
        for (const cell of item.cells) {
          paintCell(cell, data.fx?.[cell.effect], labels, cell.effect === selected, color, paired);
        }
        for (const cell of card.cells) {
          const { state, amount, value, status } = displayReading(data.fx?.[cell.effect], labels, true);
          cell.cell.dataset.fxStatus = state;
          cell.cell.toggleAttribute('data-selected', cell.effect === selected);
          cell.name.textContent = labels[cell.effect];
          cell.amount.textContent = amount === null ? value : value + '%';
          cell.state.textContent = status;
        }
      }

      const allOn = visibleDecks.every(deck => model.decks[deck]?.fx?.[selected]?.status === 'on');
      const captions = { up:labels.up, right:labels.right, left:labels.adjust(labels[selected]),
        down:labels.toggle(labels[selected], allOn, paired) };
      for (const [side, zone] of Object.entries(zones)) {
        const awaitAdjustment = side === 'left' && model.adjustWhileBusy;
        const disabled = !awaitAdjustment && (model.blocked || (side === 'down' && !model.canToggle) || (side === 'left' && !model.canAdjust));
        const button = compact.buttons[side];
        for (const control of [zone, button]) {
          control.setAttribute('aria-label', captions[side]);
          control.setAttribute('aria-disabled', String(disabled));
        }
        zone.setAttribute('tabindex', disabled ? -1 : 0);
        button.disabled = disabled;
        button.textContent = captions[side];
        const caption = zone.querySelector('[data-fx-nav-label]');
        if (side === 'up' || side === 'down') {
          const width = fitted(caption, captions[side], 178);
          const start = 840 - (width + 30) / 2;
          caption.setAttribute('x', start + 30);
          zone.querySelector('[data-fx-nav-icon]').setAttribute('transform',
            'translate(' + start + ' ' + (side === 'up' ? 234 : 860) + ') scale(0.916667)');
        } else {
          fitted(caption, labels === words.en && side === 'left' ? 'Adjust' : captions[side], 79);
        }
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
