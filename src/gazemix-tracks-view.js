// Read-only presentation of transport snapshots. The host owns commands,
// media state, SoundCraft acknowledgement and waveform acquisition.
import { tracksArtwork } from './gazemix-tracks-artwork.js';

const gestures = { up:'上看', down:'下看', left:'左看', right:'右看' };
const segmentMap = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const playPath = 'M7 4L20 12L7 20Z';
const pausePath = 'M8 4V20M16 4V20';
const strings = {
  zh: {
    title:'曲目与播放管理', return:'返回主界面', choose:'选择曲目', singleOnly:'选曲需单轨',
    singleHint:'返回后选择 A 或 B', transport:'播放／暂停', seek:'快进／快退', project:'工程',
    unavailable:'未提供', mono:'单声道', stereo:'立体声', playing:'播放中', paused:'已暂停',
    unconfirmed:'状态待确认', previous:'上次读数', monitor:'监看', idle:'等待操作', feedback:'最近操作',
    other:'另一轨', time:'TIME', remaining:'REMAINING', format:'FORMAT',
    independentPositions:'独立进度', seeEachDeck:'见各轨',
    observing:'观察模式 · 指令已暂停', pending:'操作处理中…', failed:'操作失败',
  },
  en: {
    title:'Track & Playback Management', return:'Return to Home', choose:'Choose Track', singleOnly:'Single Deck Only',
    singleHint:'Return and select A or B', transport:'Play / Pause', seek:'Seek', project:'PROJECT',
    unavailable:'Not provided', mono:'Mono', stereo:'Stereo', playing:'Playing', paused:'Paused',
    unconfirmed:'Unconfirmed', previous:'Previous read', monitor:'Monitor', idle:'Awaiting input', feedback:'Last action',
    other:'OTHER DECK', time:'TIME', remaining:'REMAINING', format:'FORMAT',
    independentPositions:'POSITIONS', seeEachDeck:'See each deck',
    observing:'Observation mode · commands suspended', pending:'Applying…', failed:'Operation failed',
  },
};
const finite = value => typeof value === 'number' && Number.isFinite(value);

function clock(seconds, tenths = true) {
  if (!finite(seconds) || seconds < 0 || seconds >= 6000) return '—';
  // Floor, rather than round, so 59.99 cannot display an invalid :60 value.
  const ticks = Math.floor(seconds * 10 + 1e-7);
  const whole = Math.floor(ticks / 10);
  const value = String(Math.floor(whole / 60)).padStart(2,'0') + ':' + String(whole % 60).padStart(2,'0');
  return tenths ? value + '.' + ticks % 10 : value;
}
function setText(element, value) {
  if (element && element.textContent !== String(value)) element.textContent = String(value);
}
function attr(element, name, value) {
  if (element && element.getAttribute(name) !== String(value)) element.setAttribute(name, String(value));
}
function boundedText(element, value, width) {
  if (!element) return;
  const full = String(value ?? '—');
  if (element.dataset.fullValue === full) return;
  element.dataset.fullValue = full;
  attr(element, 'aria-label', full);
  setText(element, full);
  const characters = Array.from(full);
  const measured = () => {
    try {
      const actual = element.getComputedTextLength?.();
      if (actual > 0) return actual;
    } catch { /* Hidden/responsive SVG; use a conservative glyph estimate. */ }
    const size = Number(element.getAttribute('font-size')) || 16;
    return Array.from(element.textContent).reduce((sum, ch) => sum + (/[^\u0000-\u00ff]/u.test(ch) ? size : size * .57), 0);
  };
  if (measured() <= width) return;
  let low = 0, high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    setText(element, characters.slice(0, middle).join('') + '…');
    if (measured() <= width) low = middle;
    else high = middle - 1;
  }
  setText(element, characters.slice(0, low).join('') + '…');
}
function setDigits(element, value) {
  if (!element || element.getAttribute('aria-label') === String(value)) return;
  const slots = [...element.querySelectorAll('[data-tracks-digit]')];
  const raw = String(value).replace(/[^\d]/g, '');
  const characters = raw && raw.length <= slots.length ? raw.padStart(slots.length,'0') : '-'.repeat(slots.length);
  slots.forEach((slot, index) => {
    const enabled = characters[index] === '-' ? 'g' : segmentMap[Number(characters[index])];
    for (const segment of slot.querySelectorAll('[data-tracks-segment]')) {
      attr(segment, 'opacity', enabled.includes(segment.dataset.tracksSegment) ? '1' : '.085');
    }
  });
  attr(element, 'aria-label', value);
}
function safeFormat(value) {
  const format = String(value ?? '').trim().replace(/^\./,'').toUpperCase();
  return /^[A-Z0-9]{1,8}$/.test(format) ? format : '—';
}
let instance = 0;

export function mountTracksView(host, { onGesture, language = globalThis.document?.documentElement.lang } = {}) {
  const prefix = 'mixtracks' + ++instance + '-';
  host.innerHTML = tracksArtwork
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`)
    .replace(/\bhref="#([^"]+)"/g, (_, id) => `href="#${prefix}${id}"`);
  const board = host.firstElementChild;
  board.setAttribute('role', 'group');
  const fields = new Map([...board.querySelectorAll('[data-tracks-value]')].map(node => [node.dataset.tracksValue, node]));
  const readouts = new Map([...board.querySelectorAll('[data-tracks-digits]')].map(node => [node.dataset.tracksDigits, node]));
  const zones = [...board.querySelectorAll('[data-mix-nav="inner"]')];
  const waves = Object.fromEntries([...board.querySelectorAll('[data-mix-wave]')].map(node => [node.dataset.mixWave, node]));
  const waveDescriptions = new WeakMap();
  const decks = { A:{}, B:{} };
  let scope = 'A', locale = 'zh', axisDuration = null, feedback = {};
  let options = { live:false, observing:false, busy:false, popup:false, canReturn:true, canPlay:true, canSeek:true, canChoose:true };
  const words = () => strings[locale];
  const field = (id, name) => fields.get('deck.' + id.toLowerCase() + '.' + name);
  const readout = (id, name) => readouts.get('deck.' + id.toLowerCase() + '.' + name);

  function activate(event) {
    const zone = event.target.closest?.('[data-mix-nav="inner"]');
    if (!zone || !board.contains(zone) || zone.getAttribute('aria-disabled') !== 'false') return;
    if (event.type === 'keydown') {
      if (!['Enter',' '].includes(event.key) || event.repeat) return;
      event.preventDefault();
    }
    event.stopPropagation();
    onGesture?.(gestures[zone.dataset.side]);
  }
  board.addEventListener('click', activate);
  board.addEventListener('keydown', activate);

  function localizeWaveDescription(id) {
    const host = waves[id], data = decks[id];
    if (!host) return;
    for (const svg of host.querySelectorAll('.sc-waveform-svg')) {
      const title = svg.querySelector('title');
      if (!waveDescriptions.has(svg)) {
        waveDescriptions.set(svg, { label:svg.getAttribute('aria-label'), title:title?.textContent || '' });
      }
      const original = waveDescriptions.get(svg);
      if (locale === 'en') {
        const illustrative = !data.live && /演示波形/u.test(original.label + ' ' + original.title);
        const description = illustrative ? 'Illustrative demo waveform'
          : data.live ? 'Source waveform envelope on the project timeline; not output loudness'
          : 'Source waveform envelope; not output loudness';
        const name = typeof data.name === 'string' && data.name.trim() ? data.name : '—';
        attr(svg, 'aria-label', `Deck ${id}: ${name} · ${description}`);
        setText(title, `${name} · ${description}`);
      } else {
        attr(svg, 'aria-label', original.label || `Deck ${id} 素材波形包络`);
        setText(title, original.title);
      }
    }
    for (const paragraph of host.querySelectorAll('.sc-waveform-unavailable')) {
      if (!waveDescriptions.has(paragraph)) waveDescriptions.set(paragraph, { text:paragraph.textContent });
      setText(paragraph, locale === 'en' ? 'Waveform unavailable' : waveDescriptions.get(paragraph).text || '波形暂不可用');
    }
  }

  function setPosition(id, elapsed) {
    const { duration } = decks[id];
    setDigits(readout(id,'elapsed'), clock(elapsed));
    setDigits(readout(id,'remaining'), finite(elapsed) && elapsed >= 0 && finite(duration) && duration > 0
      ? clock(Math.max(0, duration - elapsed)) : '—');
  }

  function renderDeck(id) {
    const data = decks[id], text = words(), monitor = scope !== 'AB' && scope !== id;
    const bpm = finite(data.bpm) && data.bpm > 0 && data.bpm < 1000 ? Math.round(data.bpm) : null;
    const key = typeof data.key === 'string' && data.key.trim() ? data.key.trim() : '—';
    boundedText(field(id,'name'), data.name || '—', 224);
    setText(field(id,'nameTitle'), data.name || '—');
    setPosition(id, data.elapsed);
    setText(field(id,'duration'), '/ ' + clock(data.duration));
    setDigits(readout(id,'bpm'), bpm ?? '—');
    setText(field(id,'bpmNote'), bpm === null ? text.unavailable : '');
    boundedText(field(id,'key'), key, 96);
    setText(field(id,'keyNote'), key === '—' ? text.unavailable : '');
    boundedText(field(id,'format'), safeFormat(data.format), 104);
    const channels = Number.isInteger(data.channels) && data.channels > 0 && data.channels <= 64 ? data.channels : null;
    setText(field(id,'channels'), channels === null ? '—' : channels === 1 ? text.mono + ' · 1 CH' : channels === 2 ? text.stereo + ' · 2 CH' : channels + ' CH');
    const playing = data.stale ? null : typeof data.playing === 'boolean' ? data.playing : null;
    const status = data.stale ? text.previous : playing === null ? text.unconfirmed : playing ? text.playing : text.paused;
    boundedText(field(id,'status'), status + (monitor ? ' · ' + text.monitor : ''), 112);
    const glyph = field(id,'transportIcon');
    attr(glyph, 'd', playing ? pausePath : playPath);
    attr(glyph, 'opacity', playing === null ? '.24' : '1');
    attr(glyph, 'aria-label', status);
    const statusIcon = field(id,'statusIcon');
    const statusPath = statusIcon?.querySelector('path');
    attr(statusPath, 'd', playing ? playPath : pausePath);
    attr(statusIcon, 'opacity', playing === null ? '.24' : '1');
    for (const block of board.querySelectorAll(`[data-deck-lane="${id}"]`)) {
      block.classList.toggle('is-monitor', monitor);
      block.classList.toggle('is-stale', data.stale === true);
    }
    if (data.live) attr(waves[id], 'data-real-waveform', id);
    else waves[id]?.removeAttribute('data-real-waveform');
    localizeWaveDescription(id);
  }
  function setDeck(id, patch = {}) {
    if (!Object.hasOwn(decks, id)) return;
    if (Object.hasOwn(patch,'name') && patch.name !== decks[id].name) {
      decks[id] = { ...decks[id], key:null, format:null, channels:null };
    }
    decks[id] = { ...decks[id], ...patch };
    renderDeck(id);
  }
  function setAxis(duration) {
    axisDuration = finite(duration) && duration > 0 ? duration : null;
    board.classList.toggle('mix-shared-axis', axisDuration !== null);
    for (const tick of board.querySelectorAll('[data-tracks-tick]')) {
      setText(tick, axisDuration === null ? '' : clock(axisDuration * Number(tick.dataset.tracksTick), false));
    }
    const unit = board.querySelector('[data-tracks-axis-unit]');
    if (unit) unit.style.visibility = axisDuration === null ? 'hidden' : 'visible';
  }
  function renderScope() {
    const text = words(), pair = scope === 'AB';
    attr(board, 'data-control-scope', scope);
    attr(board, 'aria-label', text.title + ' · Deck ' + scope);
    board.classList.toggle('is-observing', options.observing === true);
    board.classList.toggle('is-busy', options.busy === true || options.popup === true);
    setText(fields.get('title'), text.title + ' · Deck ' + scope);
    attr(fields.get('title'), 'font-size', locale === 'en' ? '20' : '22');
    const enabledBySide = { up:options.canReturn, left:options.canPlay, right:options.canSeek, down:options.canChoose && !pair };
    for (const zone of zones) {
      const side = zone.dataset.side;
      const acceptsInput = !options.busy || side === 'right' && options.seekWhileBusy;
      const enabled = Boolean(onGesture) && !options.observing && acceptsInput && !options.popup && enabledBySide[side] !== false;
      const label = side === 'up' ? text.return : side === 'down' ? pair ? text.singleOnly : text.choose : side === 'left' ? text.transport : text.seek;
      zone.setAttribute('role','button');
      attr(zone, 'aria-disabled', String(!enabled));
      attr(zone, 'tabindex', enabled ? '0' : '-1');
      attr(zone, 'aria-label', (pair && ['left','right'].includes(side) ? (options.live ? text.project : 'AB') + ' ' : '') + label);
      zone.dataset.deckCommand = gestures[side];
      const labelNode = zone.querySelector('[data-nav-label]');
      setText(labelNode, label);
      attr(labelNode, 'font-size', locale === 'en' ? ['left','right'].includes(side) ? '15' : '16' : ['left','right'].includes(side) ? '16' : '17.5');
      if (['left','right'].includes(side)) {
        attr(labelNode, 'y', pair ? '578' : '568');
        const scopeNode = zone.querySelector('[data-nav-scope]');
        setText(scopeNode, options.live ? text.project : 'AB');
        scopeNode?.setAttribute('visibility', pair ? 'visible' : 'hidden');
      }
      if (side === 'down') {
        attr(labelNode, 'y', pair ? '876' : '880');
        const hint = zone.querySelector('[data-nav-hint]');
        setText(hint, text.singleHint);
        hint?.setAttribute('visibility', pair ? 'visible' : 'hidden');
      }
    }
    for (const [key, value] of [['time',text.time],['format',text.format],['remaining',text.remaining]]) {
      board.querySelectorAll(`[data-track-label="${key}"]`).forEach(node => setText(node, value));
    }
    renderDeck('A');
    renderDeck('B');
    renderFeedback();
  }
  function setScope(value, next = {}) {
    scope = ['A','B','AB'].includes(value) ? value : 'A';
    options = { ...options, ...next };
    if (Object.hasOwn(next, 'live')) {
      for (const deck of Object.values(decks)) {
        deck.live = options.live === true;
        if (!options.live) deck.stale = false;
      }
    }
    renderScope();
  }
  function renderFeedback() {
    const text = words(), pair = scope === 'AB';
    const stale = feedback.stale === true;
    const kind = feedback.status || feedback.kind || 'idle';
    const message = stale ? text.unconfirmed : options.observing ? text.observing : feedback.message || (kind === 'pending' ? text.pending : kind === 'error' ? text.failed : text.idle);
    setText(fields.get('feedbackLabel'), text.feedback);
    boundedText(fields.get('feedback'), message, 217);
    setText(fields.get('feedbackTitle'), message);
    const feedbackInk = stale || kind === 'error' ? '#e9b477' : ['ok','success'].includes(kind)
      ? pair ? '#e5c794' : scope === 'A' ? '#a8cbe3' : '#e9dafb' : '#f2f2ec';
    attr(fields.get('feedback'), 'fill', feedbackInk);
    const icon = fields.get('feedbackIcon');
    attr(icon, 'stroke', stale || kind === 'error' ? '#e9b477' : ['ok','success'].includes(kind) ? '#a8cbe3' : '#c1cdd6');
    const symbol = icon?.querySelector('path');
    attr(symbol, 'd', stale || kind === 'error' ? 'M12 4V14M12 19V20' : kind === 'pending' ? 'M12 3A9 9 0 1 1 3 12A9 9 0 0 1 12 3M12 7V12L16 14' : ['ok','success'].includes(kind) ? 'M5 12L10 17L20 6' : 'M5 12H19');
    const contextLabel = fields.get('feedbackContextLabel');
    const context = fields.get('feedbackContext');
    setText(contextLabel, pair ? text.independentPositions : text.other);
    attr(contextLabel, 'x', pair ? '891' : '913');
    attr(contextLabel, 'font-size', locale === 'en' ? '11' : '12.5');
    const other = scope === 'A' ? 'B' : 'A';
    const otherPlaying = stale ? null : typeof feedback.otherPlaying === 'boolean' ? feedback.otherPlaying : null;
    attr(context, 'x', pair ? '971' : '990');
    attr(context, 'font-size', pair ? '16' : '15');
    attr(context, 'fill', pair ? '#f2f2ec' : scope === 'A' ? '#e9dafb' : '#a8cbe3');
    boundedText(context, pair ? text.seeEachDeck
      : other + ': ' + (otherPlaying === null ? text.unconfirmed : otherPlaying ? text.playing : text.paused), pair ? 208 : 192);
  }
  function setFeedback(next = {}) {
    feedback = { ...next };
    renderFeedback();
  }
  function setLanguage(value) {
    locale = String(value || '').toLowerCase().startsWith('en') ? 'en' : 'zh';
    attr(board, 'lang', locale === 'en' ? 'en' : 'zh-CN');
    renderScope();
    setAxis(axisDuration);
  }
  function destroy() {
    board.removeEventListener('click', activate);
    board.removeEventListener('keydown', activate);
  }
  setLanguage(language);
  setAxis(null);
  return { board, waves, setDeck, setPosition, setAxis, setScope, setFeedback, setLanguage, destroy };
}
