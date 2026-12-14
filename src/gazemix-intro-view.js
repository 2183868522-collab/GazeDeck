import { DECK_GESTURES } from './gazedeck-flow.js';
import { renderStartupSettings } from './gazemix-utility-view.js';

const artwork = './assets/gazemix/intro-artwork.svg';
const position = (x, y, width, height) => `style="--x:${x};--y:${y};--w:${width};--h:${height}"`;

const icons = {
  settings: '<path d="M27 4h10l2 7 6 3 7-3 7 8-4 6 2 7 7 4-3 10-8 1-4 5 1 8-10 3-5-6h-7l-5 6-10-3 1-8-4-5-8-1-3-10 7-4 2-7-4-6 7-8 7 3 6-3z"/><circle cx="32" cy="32" r="10"/>',
  start: '<path d="M17 9v46l38-23z"/>',
  camera: '<path d="M20 17l4-7h16l4 7M25 54v6h14"/><rect x="5" y="17" width="54" height="37" rx="7"/><circle cx="32" cy="35" r="11"/>',
  eye: '<path d="M3 32s13-17 29-17 29 17 29 17-13 17-29 17S3 32 3 32z"/><circle cx="32" cy="32" r="10"/>',
};
const icon = name => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const eyePulse = `<svg viewBox="0 0 370 92" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M2 46h27l8-14 10 30 9-23 8 7h36" stroke="#a8cbe3" stroke-width="2.3"/>
  <path d="M270 46h36l8-14 10 30 9-23 8 7h27" stroke="#e9dafb" stroke-width="2.3"/>
  <path d="M111 46s33-35 74-35 74 35 74 35-33 35-74 35-74-35-74-35z" stroke="#a8cbe3" stroke-width="3.5"/>
  <circle cx="185" cy="46" r="20" stroke="#a8cbe3" stroke-width="3.5"/>
  <path d="M185 11v18m0 34v18m-39-35h18m42 0h18" stroke="#a8cbe3" stroke-opacity=".46" stroke-width="2.8"/>
</svg>`;

function sideKey(side, symbol, label, attributes, description, detail = '') {
  return `<button type="button" class="mix-intro-position mix-intro-side" data-side="${side}"
    ${position(side === 'left' ? 222 : 1366, 448, 92, 222)} ${attributes} aria-label="${description}">
    ${icon(symbol)}<b>${label}</b>${detail}
  </button>`;
}

function welcome() {
  return `<div class="mix-intro-position mix-intro-brand" ${position(454, 331, 772, 242)}>
    ${eyePulse}<h2>GazeDeck</h2><p>眼动驱动的双音轨控制系统</p>
  </div>
  <div class="mix-intro-position mix-intro-status" data-tone="ready" ${position(419, 620, 369, 54)}>
    <span>系统</span><strong>已就绪</strong>
  </div>
  <div class="mix-intro-position mix-intro-status" data-camera-status ${position(908, 620, 369, 54)}>
    <span>摄像头</span><strong id="deckIntroDevice">未连接</strong>
  </div>
  <div class="mix-intro-position mix-intro-actions" ${position(584, 729, 512, 48)}>
    <button type="button" class="mix-intro-key mix-intro-primary" data-deck-command="右看" data-intro-observe>开始连接与校准</button>
    <button type="button" class="mix-intro-key" data-deck-start-demo data-intro-shortcut data-intro-observe>先用鼠标体验</button>
  </div>
  ${sideKey('left', 'settings', '进入设置', 'data-deck-command="左看" data-intro-observe', '左看进入设置')}
  ${sideKey('right', 'start', '设备设置', 'data-deck-command="右看" data-intro-observe', '右看进入连接与校准')}`;
}

const diagnostics = [
  ['baseline', '静息校准', '建立当前环境的静息基线'],
  ['personal', '五方向校准', '采集中央、左、右、上、下视线'],
  ['samples', '动作样本', '录制眼动动作与自然动作'],
  ['slider', '视线滑块', '可选校准，用于连续调节'],
];

function setup() {
  return `<div class="mix-intro-position mix-intro-profile" ${position(510, 315, 659, 50)}>
    <span>当前用户</span><strong id="deckIntroUser" data-i18n-skip>—</strong><b id="deckIntroReady" data-ready="false">尚未完成设置</b>
  </div>
  <div class="mix-intro-position mix-intro-camera" ${position(404, 391, 405, 34)}>
    <span>摄像头输入</span><strong id="deckIntroPreviewBadge" data-ready="false">离线</strong>
  </div>
  <div class="mix-intro-position mix-intro-preview" id="deckIntroPreview" data-preview="false" ${position(389, 434, 430, 242)}>
    <video id="deckIntroVideo" autoplay muted playsinline aria-label="摄像头预览"></video>
    <div class="mix-intro-placeholder">${icon('camera')}<strong id="deckIntroPreviewTitle">等待摄像头预览</strong><small id="deckIntroPreviewHint">点击左侧摄像头键连接</small></div>
  </div>
  <div class="mix-intro-position mix-intro-device" ${position(404, 687, 397, 41)}>
    <span>所选设备</span><strong id="deckIntroCameraName">—</strong>
  </div>
  ${diagnostics.map(([id, label, description], index) => `<div class="mix-intro-position mix-intro-diagnostic" data-intro-step="${id}" data-ready="false" ${position(879, 380 + index * 90, 409, 82)}>
    <i aria-hidden="true"></i><span><strong>${label}</strong><small>${description}</small></span><b>待完成</b>
  </div>`).join('')}
  <p class="mix-intro-position mix-intro-note" id="deckIntroModeHint" ${position(488, 742, 478, 65)}>重新校准保留已有动作样本。</p>
  <button type="button" class="mix-intro-position mix-intro-key" ${position(976, 753, 210, 43)} data-deck-complete="demo" data-intro-shortcut data-intro-observe>先用鼠标体验</button>
  ${sideKey('left', 'camera', '摄像头', 'data-deck-intro-camera', '启动或重新连接摄像头', '<small id="deckIntroCameraSide">连接</small>')}
  ${sideKey('right', 'eye', '眼动识别', 'data-deck-intro-recognition', '打开当前识别模式', '<small id="deckIntroRecognitionLink">打开训练</small>')}
  <div class="mix-intro-position mix-intro-footer" ${position(480, 839, 720, 66)}>
    <button type="button" class="mix-intro-entry" data-deck-complete="live" aria-describedby="deckIntroEntryHint" disabled><span>进入主界面</span><span aria-hidden="true">→</span></button>
    <small id="deckIntroEntryHint">仍需完成：摄像头连接、静息校准、动作样本</small>
  </div>`;
}

function introTitle(label) {
  return `<h2 class="mix-intro-position mix-intro-title" ${position(705, 213, 270, 65)}>${label}</h2>`;
}

const introPages = {
  boot: () => introTitle('欢迎使用') + welcome(),
  setup: () => introTitle('连接与校准') + setup(),
  settings: () => renderStartupSettings(DECK_GESTURES),
};

export function isIntroPage(page) {
  return Object.hasOwn(introPages, page);
}

export function renderIntroView(screen, page, observing, realModeSelected) {
  let orbit = screen.querySelector('.deck-intro-lcd');
  if (orbit?.dataset.advancedPage !== page) {
    screen.innerHTML = `<div class="deck-orbit deck-advanced-page deck-intro-lcd" data-advanced-page="${page}">
      <div class="mix-intro-board">
        <svg class="mix-intro-artwork" viewBox="180 198 1320 725" aria-hidden="true">
          <use href="${artwork}#intro-${page}"></use>
        </svg>
        ${introPages[page]()}
      </div>
    </div>`;
    orbit = screen.querySelector('.deck-intro-lcd');
  }
  if (orbit?.dataset.advancedPage !== page) return;
  for (const button of orbit.querySelectorAll('[data-intro-observe]')) button.disabled = observing;
  const shortcut = orbit.querySelector('[data-intro-shortcut]');
  if (shortcut) paintText(shortcut, realModeSelected ? '进入面板（真实控制）' : '先用鼠标体验');
}

function paintText(node, value) {
  if (node.dataset.introText === value) return;
  node.dataset.introText = value;
  node.textContent = value;
}

function paintPreview(orbit, source) {
  const preview = orbit.querySelector('#deckIntroVideo');
  const stream = source?.srcObject ?? null;
  const live = !!stream?.getVideoTracks?.().some(track => track.readyState === 'live' && !track.muted);
  orbit.querySelector('#deckIntroPreview').dataset.preview = String(live);
  if (preview.srcObject !== stream) {
    preview.srcObject = stream;
    if (stream) void preview.play().catch(() => {});
  }
  return live;
}

export function updateIntroReadouts(screen, state, readiness, observing, previewSource) {
  const orbit = screen.querySelector('.deck-intro-lcd');
  const page = orbit?.dataset.advancedPage;
  if (page === 'boot') {
    const badge = orbit.querySelector('[data-camera-status]');
    badge.dataset.tone = readiness.camera ? 'ready' : 'pending';
    paintText(badge.querySelector('strong'), state.cameraStream ? '已连接' : readiness.camera ? '视频已就绪' : '未连接');
  }
  if (page !== 'setup') return;

  const find = id => orbit.querySelector('#' + id);
  const live = paintPreview(orbit, previewSource);
  const ready = readiness.camera && readiness.baseline && readiness.samples;
  paintText(find('deckIntroUser'), state.user || '—');
  find('deckIntroReady').dataset.ready = String(ready);
  paintText(find('deckIntroReady'), ready ? '设置已就绪' : '尚未完成设置');
  find('deckIntroPreviewBadge').dataset.ready = String(!!readiness.camera);
  paintText(find('deckIntroPreviewBadge'), live ? '已连接' : readiness.camera ? '视频已就绪' : '离线');
  paintText(find('deckIntroPreviewTitle'), !live && readiness.camera ? '视频输入已就绪' : '等待摄像头预览');
  paintText(find('deckIntroPreviewHint'), !live && readiness.camera ? (state.quick ? '在快捷体验页查看视频' : '在校准与录制页查看视频') : '点击左侧摄像头键连接');
  const device = find('deckIntroCameraName');
  const label = state.cameraLabel;
  device.toggleAttribute('data-i18n-skip', !!label);
  paintText(device, label || '摄像头待选择');
  if (label) device.title = label;
  else device.removeAttribute('title');
  const cameraSide = find('deckIntroCameraSide');
  cameraSide.dataset.ready = String(!!readiness.camera);
  paintText(cameraSide, live ? '已连接' : readiness.camera ? '视频已就绪' : '连接');

  paintText(find('deckIntroRecognitionLink'), state.quick ? '快捷体验' : '打开训练');
  paintText(find('deckIntroModeHint'), state.quick ? '当前使用快捷模型与本次会话基线。' : '重新校准保留已有动作样本。');
  const { horizontal, vertical } = state.eyeCalibration || {};
  const axis = { good:'可用', partial:'一般' };
  const steps = { ...readiness, personal:!!state.eyeCalibration };
  for (const [key, label, description] of diagnostics) {
    const step = orbit.querySelector(`[data-intro-step="${key}"]`);
    const complete = !!steps[key];
    const optional = key === 'personal' || key === 'slider';
    let title = label, detail = description;
    let status = complete ? '已完成' : optional ? '选做' : '待完成';
    if (key === 'baseline' && state.quick) title = '临时会话基线';
    if (key === 'personal' && state.quick) {
      detail = '快捷模型无需五方向校准';
      status = '无需';
    } else if (key === 'personal' && state.eyeCalibration) {
      detail = `横向：${axis[horizontal?.status] || '需加强'} · 纵向：${axis[vertical?.status] || '需加强'}`;
    }
    if (key === 'samples') {
      if (state.quick) {
        title = '快捷模型模板';
        detail = '沿用当前快捷模型';
      }
      if (readiness.missing?.length) detail = readiness.missing.join('、');
    }
    if (key === 'slider' && state.quick) {
      detail = '本模式可用鼠标或面板按钮调节';
      status = '手动';
    }
    step.dataset.ready = String(complete);
    step.dataset.optional = String(optional && !complete);
    paintText(step.querySelector('strong'), title);
    paintText(step.querySelector('small'), detail);
    paintText(step.querySelector('b'), status);
  }

  const missing = [
    !readiness.camera && '摄像头连接',
    !readiness.baseline && (state.quick ? '临时会话基线' : '静息校准'),
    !readiness.samples && (state.quick ? '快捷模型模板' : '动作样本'),
  ].filter(Boolean);
  paintText(find('deckIntroEntryHint'), observing ? '观察模式中，请先长眨恢复' :
    ready ? '已满足眼动控制条件' : '仍需完成：' + missing.join('、'));
}
