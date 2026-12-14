import { paintPlaybackNumber } from './gazemix-playback-display.js';
import { presetDeckBadges } from './gazemix-preset-popup-display.js';
import { bindSliderReadout } from './slider-readout.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
const deckBadge = deck => ['A','B','AB'].includes(deck) ? presetDeckBadges(deck) : '';
const setMarkup = (node, markup) => {
  if (node.dataset.adjustmentMarkup === markup) return;
  node.innerHTML = markup;
  node.dataset.adjustmentMarkup = markup;
};

export function adjustmentNumber(value, {signed = false, precision = 1} = {}) {
  if (!Number.isFinite(value)) return typeof value === 'string' && value ? value : '—';
  const fixed = (Math.abs(value) < 0.5 * 10 ** -precision ? 0 : value).toFixed(precision);
  return (signed && Number(fixed) > 0 ? '+' : '') + fixed.replace('-', '−');
}

export function paintAdjustmentValue(node, text) {
  if (node.dataset.adjustmentValue === text) return;
  node.dataset.adjustmentValue = text;
  const number = /^([+−-]?\d+(?:\.\d+)?)\s*(dB|BPM|%|×)?$/.exec(text.trim());
  if (!number) { node.textContent = text; return; }
  const digits = node.ownerDocument.createElement('span');
  digits.className = 'adjustment-digits';
  paintPlaybackNumber(digits, number[1]);
  node.replaceChildren(digits);
  if (number[2]) {
    const unit = node.ownerDocument.createElement('small');
    unit.textContent = number[2];
    node.append(unit);
  }
}

export function bindAdjustmentReadout(range, source) {
  return bindSliderReadout(range, source, {hideRow:false, renderValue:paintAdjustmentValue});
}

export const adjustmentTarget = `<div class="playback-target adjustment-target" data-adjustment-target></div>`;
export const adjustmentReadings = `<div class="adjustment-readings" data-adjustment-readings></div>`;
export const adjustmentRailHeading = `<div class="playback-rail-heading" data-adjustment-rail-heading><strong></strong><span></span></div>`;
export const adjustmentScale = `<div class="adjustment-scale" data-adjustment-scale aria-hidden="true"></div>`;

export function updateAdjustmentDisplay(root, {scope = null, trackNames = [], targetLabel = '目标音轨',
  rows, ticks, state, railTitle, railHint}) {
  if (scope) root.dataset.playbackScope = scope;
  else delete root.dataset.playbackScope;
  if (state) root.dataset.adjustmentState = state;
  const target = root.querySelector('[data-adjustment-target]');
  const names = trackNames.filter(Boolean).map(escape).join(' + ');
  setMarkup(target, `${deckBadge(scope)}<div class="adjustment-target-copy"><span>${escape(targetLabel)}</span>
    <strong class="playback-track-name" data-i18n-skip>${names || (scope ? `Deck ${scope}` : '—')}</strong></div>`);

  const readings = root.querySelector('[data-adjustment-readings]');
  setMarkup(readings, rows.map(({deck, name, detail, values, reference}) => `<section class="playback-window adjustment-strip"${deck ? ` data-deck="${escape(deck)}"` : ''}${reference ? ' data-reference' : ''}>
    ${name || detail ? `<div class="adjustment-strip-identity"><div>${name ? deckBadge(deck) : ''}${name ? `<strong data-i18n-skip>${escape(name)}</strong>` : ''}</div>${detail ? `<small>${escape(detail)}</small>` : ''}</div>` : ''}
    <div class="adjustment-meter-bank">${values.map(item => `<div class="adjustment-meter" data-tone="${escape(item.tone)}">
      <span>${escape(item.label)}</span><strong class="adjustment-number" data-number="${escape(adjustmentNumber(item.value,item))} ${escape(item.unit || '')}"></strong>
      ${item.detail ? `<span class="adjustment-meter-detail">${escape(item.detail)}</span>` : ''}</div>`).join('')}</div>
  </section>`).join(''));
  for (const node of readings.querySelectorAll('[data-number]')) paintAdjustmentValue(node,node.dataset.number);

  const scale = root.querySelector('[data-adjustment-scale]');
  setMarkup(scale, ticks.filter(tick => Number.isFinite(tick.position) && tick.position >= 0 && tick.position <= 1)
    .map(({position,label}) => `<span class="adjustment-tick"${label ? ' data-scale-label' : ''} style="--tick:${position*100}%"><span>${escape(label)}</span></span>`).join(''));
  const rail = root.querySelector('[data-adjustment-rail-heading]');
  if (railTitle !== undefined && rail.firstElementChild.dataset.label !== railTitle) {
    rail.firstElementChild.dataset.label = railTitle;
    rail.firstElementChild.textContent = railTitle;
  }
  if (railHint !== undefined && rail.lastElementChild.dataset.label !== railHint) {
    rail.lastElementChild.dataset.label = railHint;
    rail.lastElementChild.textContent = railHint;
  }
}

export function mountAdjustmentPopup(root, {kind, heading, range, source, status, actions, railTitle, railHint}) {
  root.classList.add('playback-popup','adjustment-popup');
  root.dataset.adjustmentKind = kind;
  root.innerHTML = `<div class="playback-modal">
    <div class="sc-volume-card playback-face">
      <div class="playback-window playback-header"><div class="playback-identity">${heading}</div>${adjustmentTarget}</div>
      ${adjustmentReadings}
      <div class="playback-window adjustment-rail">${adjustmentRailHeading}
        ${source}<div class="adjustment-range">${range}</div>${adjustmentScale}
        <div class="adjustment-status">${status}</div>
      </div>
    </div>
    <div class="row sc-live-actions playback-actions">${actions}</div>
  </div>`;
  const title = root.querySelector('h2');
  if (title.id) {
    root.setAttribute('aria-labelledby', title.id);
    root.removeAttribute('aria-label');
  }
  return {update: data => updateAdjustmentDisplay(root, {railTitle,railHint,...data})};
}
