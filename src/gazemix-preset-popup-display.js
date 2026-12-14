import { paintPlaybackNumber } from './gazemix-playback-display.js';

const bands = ['low', 'mid', 'high'];
const effects = [['reverb','混响'], ['delay','延迟'], ['chorus','合唱']];
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
const switchText = value => value === true ? '开启' : value === false ? '关闭' : '—';

export function presetDeckBadges(scope) {
  const decks = scope === 'AB' ? ['A','B'] : [scope === 'B' ? 'B' : 'A'];
  return decks.map(deck => `<span class="playback-deck" data-preset-badge="${deck}">${deck}</span>`)
    .join('<span class="preset-lcd-plus" aria-hidden="true">+</span>');
}

function reading(value, signed) {
  if (!Number.isFinite(value)) return '—';
  const number = Number(value.toFixed(2));
  return (signed && number > 0 ? '+' : '') + String(number).replace('-', '−');
}

function lcd(value) {
  if (typeof document === 'undefined') return escape(value);
  const numeral = document.createElement('span');
  numeral.className = 'preset-lcd-digits';
  paintPlaybackNumber(numeral, value);
  return numeral.outerHTML;
}

function meter({ label, value, next, beforeState, afterState, unit, compare }) {
  const signed = unit === 'dB';
  const from = reading(value, signed), to = reading(compare ? next : value, signed);
  const updated = compare && (from !== to || beforeState !== afterState);
  const changedState = compare && beforeState !== afterState;
  const state = compare ? afterState : beforeState;
  const stateLine = state === undefined ? '' : `<span class="preset-lcd-switch"${changedState ? ' data-switch-change' : ''}>
    ${changedState ? switchText(beforeState) + ' → ' : ''}${switchText(state)}</span>`;
  const valueLine = compare ? escape(to) : lcd(to);
  return `<div class="preset-lcd-meter"${updated ? ' data-change' : ''}${state === false ? ' data-off' : ''}>
    <span class="preset-lcd-meter-label">${label}</span><span class="preset-lcd-reading">
      ${compare && from !== to ? `<span class="preset-lcd-before">${escape(from)} → </span>` : ''}<strong>${valueLine}</strong>
      ${to === '—' ? '' : `<small>${unit}</small>`}</span>${stateLine}</div>`;
}

export function presetToneWindow({ deck, name, before, after = null }) {
  const compare = !!after;
  const previousEq = before?.eq?.enabled, nextEq = compare ? after.eq?.enabled : previousEq;
  const eqChanged = compare && previousEq !== nextEq;
  const eqState = `${eqChanged ? switchText(previousEq) + ' → ' : ''}${switchText(nextEq)}`;
  const eq = bands.map(band => meter({ label:band.toUpperCase(), value:before?.eq?.[band],
    next:after?.eq?.[band], unit:'dB', compare }));
  const fx = effects.map(([key,label]) => {
    const old = before?.effects?.[key], target = after?.effects?.[key];
    return meter({ label, value:old?.amount*100, next:target?.amount*100,
      beforeState:old?.enabled, afterState:target?.enabled, unit:'%', compare });
  });
  return `<section class="playback-window preset-lcd-tone" data-deck="${deck === 'B' ? 'B' : 'A'}"${compare ? ' data-comparison' : ''}>
    <header class="preset-lcd-tone-head">
      <div class="preset-lcd-tone-target">${presetDeckBadges(deck)}<strong title="${escape(name)}" data-i18n-skip>${escape(name || 'Deck ' + deck)}</strong></div>
      ${compare ? `<span class="preset-lcd-comparison-label">当前 → 应用后</span>` : ''}
    </header>
    <div class="preset-lcd-banks">
      <div class="preset-lcd-bank"><div class="preset-lcd-bank-label">EQ <span${eqChanged ? ' data-switch-change' : ''}>${eqState}</span></div>
        <div class="preset-lcd-meters">${eq.join('')}</div></div>
      <div class="preset-lcd-bank"><div class="preset-lcd-bank-label">FX</div><div class="preset-lcd-meters">${fx.join('')}</div></div>
    </div></section>`;
}
