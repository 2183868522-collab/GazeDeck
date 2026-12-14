import { applySVGBlocks, updateMixerDeck } from './gazemix-svg.js';
import { mountInstrument } from './gazemix-instrument.js';
import { isIntroPage, renderIntroView, updateIntroReadouts } from './gazemix-intro-view.js';
import { mountTracksView } from './gazemix-tracks-view.js';
import { demoTracksDeckReadout, realTracksDeckReadout, tracksOperationFeedback } from './gazemix-tracks-state.js';
import { mountPresetsView } from './gazemix-presets-view.js';
import { buildPresetsReadout, presetToneReadout } from './gazemix-presets-state.js';
import { presetDeckBadges, presetToneWindow } from './gazemix-preset-popup-display.js';
import { mountSoundView } from './gazemix-sound-view.js';
import { mountSpeedView } from './gazemix-speed-view.js';
import { mountEqView } from './gazemix-eq-view.js';
import { mountFxView } from './gazemix-fx-view.js';
import { paintDemoInstrument } from './gazemix-demo-view.js';
import { eyeFeedback } from './gazemix-eye-feedback.js';
import { mountDeckSpectrum } from './gazemix-spectrum-input.js';
import { headerText, mountPanelHeader, panelHeader } from './gazemix-panel-header.js';
import { organizeSettingsDrawer, updateStartupSettings } from './gazemix-utility-view.js';
import { FEATURE_NAMES } from './features.js';
import { instrumentDeck } from './gazemix-blocks.js';
import { DECK_GESTURES, DECK_PAGES as BASE_PAGES, DECK_CONTROLS } from './gazedeck-flow.js';
import { GazeDeckAdvancedDemo } from './gazedeck-advanced-demo.js';
import { GazeSliderController } from './gaze-slider.js';
import { GestureEngine } from './engine.js';
import { UNKNOWN_LABEL } from './classifier.js';
import { mountSoundCraftPanel } from './soundcraft-panel.js';
import { EQ_PARAMETERS, eqTarget } from './soundcraft-client.js';
import { appliedTrackRate } from './soundcraft-rate-client.js';
import { effectTarget, EFFECTS } from './soundcraft-effects-client.js';
import { toneDescription } from './soundcraft-presets.js';
import { GazeDeckNavigation, NAV_CATEGORIES, outerLabels, innerLabels } from './gazedeck-navigation.js';
import {waveformMarkup,updateWaveformMarkers} from './soundcraft-waveform-view.js';
import { createSoundCraftPlaybackClock } from './soundcraft-playback-clock.js';
import {mountSoundCraftSongLibrary, SoundCraftSongLibrary, songReference, saveSongReference} from './soundcraft-songs.js';
import {demoWaveformMarkup,readLocalWaveform,updateDemoWaveformMarkers} from './gazedeck-demo-waveforms.js';
import { bindSliderReadout } from './slider-readout.js';
import { formatPlaybackClock, paintPlaybackNumber, paintPlaybackTicks } from './gazemix-playback-display.js';
import { adjustmentNumber, adjustmentRailHeading, adjustmentReadings, adjustmentScale, adjustmentTarget,
  paintAdjustmentValue, updateAdjustmentDisplay } from './gazemix-adjustment-popup.js';

const escape = text => String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const clock = seconds => `${Math.floor((seconds || 0) / 60)}:${String(Math.floor((seconds || 0) % 60)).padStart(2, '0')}`;
const trackDuration = (track, showDemoLabel = true) => {
  if (track?.durationKnown === false) return track.waveformPending === false ? '未知' : '时长待读取';
  return `${clock(track?.duration)}${showDemoLabel && track?.demo ? '（示意）' : ''}`;
};
const DECK_PAGES={...BASE_PAGES,tracks:'4 · 曲目与播放管理',presets:'5 · 音色预设'};
const deckIds=['A','B'];
const primaryPages=['tracks','presets','sound','speed'];
const effectNames={reverb:'混响',delay:'延迟',chorus:'合唱'};
const adjustmentKinds = {volume:'volume',low:'eq',mid:'eq',high:'eq',effect:'fx',
  bpm:'rate',tempoReset:'rate',tempoMatch:'rate'};
const directionSides=['up','down','left','right'];
const REAL_CONNECTION_HOLD_MS = 60_000;
const featureIndex = Object.fromEntries(FEATURE_NAMES.map((name, index) => [name, index]));
const iconPaths={
  tracks:'<path d="M3 13h4m-4 4h7m5-4V4l7-1v9m-7-6 7-1"/><ellipse cx="12.5" cy="14" rx="2.5" ry="1.6"/><ellipse cx="19.5" cy="12" rx="2.5" ry="1.6"/>',
  presets:'<path d="M6 4h12v16l-6-4-6 4zM9 8h6m-6 3h6"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM15 9c2 1.6 2 4.4 0 6m3-9c4 3 4 9 0 12"/>',
  speed:'<path d="m9 4-4 16h14l-4-16zM11 15l7-8"/><circle cx="11" cy="15" r="1"/>',
  eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.7"/>',
};
const icon=name=>iconPaths[name]?`<svg class="deck-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`:'';

export function mountGazeDeck(root, { environment, onLog, onExit, onActive, onIntroCamera, onIntroRecognition, previewSource, soundcraftClient, soundcraftRateClient, soundcraftEffectsClient, soundcraftPresetsClient, soundcraftLevelsClient, soundcraftWaveformsClient, soundcraftDeckPlaybackClient, soundcraftSongLibrary, presetStore }) {
  let flow = new GazeDeckAdvancedDemo(), active = false, controller = null, popupOwner = null;
  let lastFrame = -Infinity, lastRender = -Infinity, popupOpenedAt = 0;
  let lastGlowAt = -Infinity, feedbackZone = 'center';
  // User intent stays real even after a failure; never silently fall back to demo.
  let realModeSelected = false, realControlStarting = false;
  let inputRevision = 0;
  let realSession = { snapshot: null, connected: false, formalEnabled: false, connectionIssue: '', bindings: {} };
  const livePlaybackClock = createSoundCraftPlaybackClock();
  let playbackFrame = null, demoFrameTime = null;
  let connectionHoldTimer = null, connectionHoldDeadline = 0;
  let connectionExpiredWhileAway = false;
  let rateScope = 'A', rateMessage = '进入速度页后刷新实际倍率。';
  let rateReading = false, rateMetadataKey = null;
  const sourceBpm = { A: null, B: null };
  const referenceSources = { A:null, B:null };
  let matchBpm = null;
  let effectScope = 'A', editedEffect = 'reverb', effectsReading = false;
  let effectsMessage = '进入 Effects 页面后读取真实状态。';
  let presetScope='A';
  const navigation=new GazeDeckNavigation();
  const ringEye = eyeFeedback(root);
  const compactHome = globalThis.matchMedia?.('(max-width: 760px)');
  let instrument = null, neutralIrisX = 0, neutralIrisY = 0, neutralPrimed = false;
  let tracksView = null, lastTracksOperation = null;
  let presetsView = null, lastPresetOperation = null;
  let soundView = null, lastSoundEffectsRead = -Infinity;
  let speedView = null;
  let eqView = null;
  let fxView = null;
  let seekOpening = {};
  const presetOperations = new Map();
  let presetsReading = false, presetsReadError = '', lastPresetsRead = -Infinity, presetsReadGeneration = 0;
  let controlScope='A', overviewReading=false, overviewMessage='';
  let waveformReading=false,lastWaveformRead=-Infinity,waveformGeneration=0,waveformBlockedKey=null;
  let waveformMessage='进入真实控制后读取素材波形。';
  const waveformViews=new WeakMap();
  function setControlScope(scope) {
    if(!['A','B','AB'].includes(scope)||!flow.setScope(scope))return;
    if (controlScope !== scope) {
      lastTracksOperation = null;
      lastPresetOperation = presetOperations.get(`${realModeSelected?'real':'demo'}:${realSession.snapshot?.projectKey||''}:${scope}`) || null;
    }
    controlScope=scope;rateScope=scope;effectScope=scope;presetScope=scope;
  }
  function returnHome() {navigation.back();flow.navigate('home');}
  function pulseSuccess(gesture) {
    const now = performance.now();
    if (now - lastGlowAt < 800 || !q('deckBlueFeedback').checked) return;
    lastGlowAt = now;
    const glow = q('deckSuccessGlow');
    glow.dataset.direction = ({ 上看: 'up', 下看: 'down', 左看: 'left', 右看: 'right' })[gesture] || 'all';
    glow.dataset.tone = glow.dataset.direction === 'all' ? 'orange' : 'blue';
    glow.classList.toggle('is-pulsing', false);
    void glow.offsetWidth; // Restart one gentle pulse, never an endless strobe.
    glow.classList.toggle('is-pulsing', true);
  }
  const decision = new GestureEngine();
  let mapping = Object.fromEntries(DECK_GESTURES.map(g => [g, g]));
  let personalMappingBeforeQuick = null;
  const events = [], media = { A: new Audio(), B: new Audio() };
  let mediaGeneration=0,libraryGeneration=0,demoTransportPending=false,libraryAnalysis=null,audioResetPending=false;
  const q = id => root.querySelector(`#${id}`);
  const record = (gesture, result, source, region = result.feedbackRegion, tone = result.executed ? 'success' : 'error') => {
    events.unshift({ time: new Date().toLocaleTimeString(), gesture, ...result, source });
    events.length = Math.min(events.length, 40);
    if (region === 'header') header.showFeedback(result.message, tone);
    else q('deckLastAction').textContent = `${source} · ${gesture} → ${result.message}`;
    q('deckEvents').innerHTML = events.map(e => `<li class="${e.executed ? '' : 'muted'}"><time>${escape(e.time)}</time> ${escape(e.source)} · <b>${escape(e.gesture)}</b> → ${escape(e.message)}<small>${escape(e.from)} → ${escape(e.to)}</small></li>`).join('');
    onLog?.(`GazeDeck · ${source}「${gesture}」→ ${result.message}`, result.executed);
    if (flow.state.page === 'tracks' && result.from === result.to && DECK_GESTURES.includes(gesture)
      && !(source === '眼动识别' && !result.executed && /置信|冷却|拒识|未知|自然/.test(result.message))) {
      lastTracksOperation = { result, scope:controlScope, live:realModeSelected, projectKey:realSession.snapshot?.projectKey };
      if (tracksView) updateTracksReadouts();
    }
    if (active && source === '眼动识别' && result.executed && result.feedback !== false) pulseSuccess(gesture);
    if (result.presetOperation) {
      const scope=['A','B','AB'].includes(result.presetOperation.scope) ? result.presetOperation.scope : controlScope;
      const presetOperation = {result,scope,live:realModeSelected,projectKey:realSession.snapshot?.projectKey};
      presetOperations.set(`${realModeSelected?'real':'demo'}:${realSession.snapshot?.projectKey||''}:${scope}`,presetOperation);
      if (scope === controlScope) lastPresetOperation=presetOperation;
      if (presetsView) updatePresetsReadouts();
    }
  };
  root.classList.toggle('gazedeck-advanced',true);
  root.classList.toggle('gazemix',true);
  root.innerHTML = `
    <div id="deckSuccessGlow" class="deck-success-glow" aria-hidden="true"></div>
    ${panelHeader}
    <div id="deckPageTools" class="deck-page-tools" role="group" aria-label="页面控制">
      <div id="deckNavigationStatus" class="deck-navigation-status hidden" role="status"></div>
    </div>
    <aside id="deckConfigPanel" class="deck-config-panel hidden" aria-label="GazeDeck 曲库与设置">
    <div class="row"><h3>曲库与设置</h3><button data-deck-settings>收起设置</button></div>
    <p class="hint">先在外圈选功能，再在内圈选 A、B 或 AB。长眨观察／恢复，双眨取消弹窗或撤回最近的参数操作。滑块上看恢复原值，下看确认；确认窗上看取消。</p>
    <fieldset id="deckLocalLibrary" style="border:0;padding:0;margin:0;min-width:0"><div class="row"><label class="file-btn">添加 / 替换本机曲目（最多 5 首）<input id="deckFiles" type="file" multiple accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"></label>
      <button data-deck-reset>重置界面流程</button><span class="muted">只重置本模块，不删除眼动档案。</span></div>
    <p class="muted">默认曲目为无声演示。导入后可在浏览器播放和调节音量、位置、速度。演示 EQ、效果器与预设用于练习流程；连接 SoundCraft 后调节真实音色。曲目和演示预设刷新后重置。</p></fieldset>
    <h3>SoundCraft 真实控制</h3><p id="deckRealModeStatus" role="status">当前为网页演示模式。</p>
    <button data-deck-soundcraft>连接 SoundCraft 并绑定 A/B 轨道</button>
    <p class="muted">明确绑定 A/B 后启用真实控制。在曲目与播放管理页，选择 A 或 B 可独立播放／暂停和实时快进／快退；播放中的目标 Deck 可直接换曲并从新曲开头继续播放，另一轨保持原状态。选择 AB 可控制工程播放与定位。音量、EQ 按轨道控制。速度页支持 A、B 或 AB 实际音频变速。Effects 支持 A、B、AB 的混响、延迟、合唱：下看开关、左看强度、右看切换编辑类型。三个效果可同时开启，切换编辑类型不改变其他效果。强度弹窗与 EQ 一致：左右调草稿，上看恢复，下看应用一次。真实控制主界面按外圈功能、内圈 A/B/AB 选择进入页面。AB 的音量与三段 EQ 采用共同 dB 偏移并保留两轨差值；音量实时应用，EQ 下看确认后一次应用。</p>
    <section id="deckSoundCraftLibrary" aria-label="SoundCraft 曲库"></section>
    <div id="deckSpectrumExternal" hidden>
      <label>主界面频谱输入 <select id="deckSpectrumInput"><option value="">默认音频输入</option></select></label>
      <button type="button" id="deckSpectrumListen" aria-pressed="false">监听输入</button><span id="deckSpectrumStatus" role="status"></span>
      <p class="muted">选择 SoundCraft 音乐输出的回送输入，用于主界面频谱显示。</p>
    </div>
    <h3>SoundCraft 工程循环</h3>
    <div class="row" style="justify-content:flex-start;gap:10px"><button id="deckFullLoop" data-deck-full-loop class="primary">选中全部音轨并固定循环</button><button id="deckCancelLoop" data-deck-cancel-loop>取消全音轨循环</button></div>
    <p id="deckLoopStatus" role="status" aria-live="polite">请先暂停 SoundCraft。点击后选中当前工程全部音轨，按完整片段范围开启并保存固定循环；之后通过网页播放时会自动恢复此范围，不受普通鼠标选区变化影响。设置不会自动播放，不修改音频文件。</p>
    <label><input id="deckBlueFeedback" type="checkbox" checked> 成功触发时显示边缘光效反馈</label>
    <p class="muted">上下左右动作仅在对应屏幕边缘闪蓝光；长眨、双眨等非方向动作在四边闪橙光。每次约 0.65 秒淡入淡出，不连续频闪；不适时可关闭。手动模拟与拒识不触发光效。</p>
    <details class="deck-mapping"><summary>识别动作绑定</summary><p class="muted">每个指令绑定一个已训练的动作名称；重命名后可在此重新绑定。</p>
      <div id="deckBindings" class="deck-bindings"></div></details>
    </aside>
    <div id="deckStageBackdrop" aria-hidden="true"></div>
    <div id="deckScreen" class="deck-screen"></div>
    <section id="deckSoundCraft" class="sc-panel hidden" aria-label="SoundCraft 连接诊断"></section>
    <div id="deckSoundCraftVolume" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 连续音量弹窗"></div>
    <div id="deckSoundCraftSeek" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 快进快退弹窗"></div>
    <div id="deckSoundCraftTempo" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 工程 BPM 弹窗"></div>
    <div id="deckSoundCraftEq" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 三段 EQ 弹窗"></div>
    <div id="deckSoundCraftRate" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 音频变速弹窗"></div>
    <div id="deckSoundCraftEffects" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 效果强度弹窗"></div>
    <div id="deckSoundCraftPresets" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 音色预设弹窗"></div>
    <div id="deckSoundCraftLinkedVolume" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft AB 联动音量"></div>
    <div id="deckSoundCraftLinkedEq" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft AB 联动 EQ"></div>
    <div id="deckSoundCraftSong" class="sc-volume-popup hidden" role="dialog" aria-modal="true" aria-label="SoundCraft 选曲"></div>
    <div id="deckPopup" class="deck-popup hidden" role="dialog" aria-modal="false" aria-labelledby="deckPopupTitle">
      <div id="deckPopupLayout" class="deck-popup-layout"><div class="deck-popup-card">
        <div id="deckPopupHeader" class="deck-popup-slot">
          <div class="playback-identity deck-popup-slot"><span id="deckPopupMode" class="eyebrow"></span><h2 id="deckPopupTitle"></h2></div>
          <div id="deckPlaybackTarget" class="playback-target hidden"><span id="deckPlaybackDeck" class="playback-deck"></span>
            <strong id="deckPlaybackTrack" class="playback-track-name" data-i18n-skip></strong></div>
          <div id="deckPresetTarget" class="playback-target hidden">
            <div id="deckPresetBadges" class="preset-lcd-decks" aria-label="预设作用对象"></div>
            <div class="preset-lcd-target-copy"><span id="deckPresetScope"></span><strong id="deckPresetContext" class="playback-track-name"></strong></div>
          </div>
          ${adjustmentTarget}
        </div>
        <p id="deckPopupDecks" class="muted"></p>
        <div id="deckPlaybackTimes" class="playback-window playback-times hidden">
          <div class="playback-time"><span>打开时位置</span><strong id="deckPlaybackOpening"></strong></div>
          <div class="playback-time playback-time-primary"><span id="deckPlaybackPreviewLabel"></span><strong id="deckPlaybackPreview"></strong></div>
          <div class="playback-time"><span>素材总时长</span><strong id="deckPlaybackDuration"></strong></div>
        </div>
        ${adjustmentReadings}
        <strong id="deckPopupValue"></strong><p id="deckPopupState" role="status"></p>
        <div id="deckPlaybackRail" class="deck-popup-slot">
          ${adjustmentRailHeading}
          <div id="deckPlaybackSeekLabel" class="playback-rail-heading hidden"><strong>预览相对偏移</strong><span>视线回到中央即停止</span></div>
          <div class="playback-range-control deck-popup-slot"><input id="deckRange" type="range" aria-label="弹窗调节值" step="0.1">
            <div id="deckPlaybackTicks" class="playback-ticks hidden" aria-hidden="true"></div></div>
          <div id="deckPlaybackScale" class="playback-scale hidden"><span id="deckPlaybackMinimum"></span><span id="deckPlaybackZero" class="playback-zero">0 秒</span><span id="deckPlaybackMaximum"></span></div>
          ${adjustmentScale}
          <div id="deckAdjustmentStatus" class="adjustment-status hidden"></div>
          <div id="deckPlaybackStepControls" class="playback-step-controls hidden"><span>中央停止</span></div>
        </div>
        <div id="deckPopupNameField" class="hidden"><label>预设名称 <input id="deckPopupName" type="text" maxlength="60" autocomplete="off"></label>
          <div class="preset-lcd-count"><span>本次会话已保存</span><strong id="deckPresetSaveCount"></strong></div>
        </div>
        <div id="deckPlaybackList" class="deck-popup-slot">
          <div id="deckPlaybackSongHead" class="playback-song-head hidden" aria-hidden="true"><span class="playback-song-index">序号</span><span class="playback-song-name">曲目</span><span class="playback-song-status">状态</span><span class="playback-song-length">时长</span><span class="playback-song-bpm">BPM</span><span class="playback-song-key">Key</span></div>
          <div id="deckPresetListHead" class="preset-lcd-table-head hidden" aria-hidden="true"><span>序号</span><span>预设名称</span><span>类型</span><span>状态</span></div>
          <ol id="deckPopupTracks" class="deck-track-options"></ol>
        </div>
        <div id="deckPresetToneWindows" class="preset-lcd-preview hidden"></div>
        <p id="deckPopupInstructions"></p>
        <div id="deckPresetStatusWindow" class="playback-window preset-lcd-status hidden">
          <div id="deckPresetStatusCopy"></div>
          <div id="deckPresetCount" class="preset-lcd-count"><span>可选预设</span><strong id="deckPresetAvailableCount"></strong></div>
        </div>
        <div id="deckPopupInlineActions" class="deck-popup-slot"><div id="deckPopupActions" class="row"><button id="deckPopupLess" data-deck-command="左看">左看 · 减少</button><button id="deckPopupMore" data-deck-command="右看">右看 · 增加</button>
          <button id="deckPopupReset" data-deck-command="上看">上看 · 恢复原值</button><button id="deckPopupCommit" data-deck-command="下看" class="primary">下看 · 确认</button><button id="deckPopupCancel" data-deck-command="双眨">双眨 · 取消</button><button data-deck-command="长眨">长眨 · 观察 / 恢复</button></div>
        </div>
      </div></div>
    </div>
    <footer class="deck-console">
      <div class="deck-feedback" aria-live="polite"><b>动作与结果</b><p id="deckLastAction">等待启动。</p><button data-deck-history>操作记录</button></div>
      <div class="row deck-manual"><span id="deckManualLabel" class="muted">手动模拟：</span>${DECK_GESTURES.map(g => `<button type="button" data-deck-command="${g}">${g}</button>`).join('')}<small>长眨：观察 / 恢复 · 双眨：撤回</small></div>
    </footer>
    <aside id="deckHistoryPanel" class="deck-history-panel hidden" aria-label="本模块操作记录"><div class="row"><h3>本模块操作记录</h3><button data-deck-history>收起记录</button></div><ol id="deckEvents" class="deck-events"></ol></aside>`;

  const header = mountPanelHeader(root);
  organizeSettingsDrawer(q('deckConfigPanel'));
  const songLibrary = soundcraftSongLibrary || new SoundCraftSongLibrary(soundcraftClient?.fetchImpl);
  const songCatalog = mountSoundCraftSongLibrary(q('deckSoundCraftLibrary'), { library:songLibrary,
    snapshot:()=>realSession.snapshot, onReferenceChange: (project,song) => {
      if (project !== realSession.snapshot?.projectPath || !song.sourceId) return;
      for (const id of ['A','B']) if (realTrack(id)?.activeSourceId===song.sourceId)
        sourceBpm[id] = songReference(project,song).bpm || null;
      renderRealReadouts();
    } });
  const syncSpectrum = mountDeckSpectrum(root, media);
  const soundcraft = mountSoundCraftPanel(q('deckSoundCraft'), {
    environment, client: soundcraftClient, rateClient: soundcraftRateClient, effectsClient:soundcraftEffectsClient, presetsClient:soundcraftPresetsClient, levelsClient:soundcraftLevelsClient, waveformsClient:soundcraftWaveformsClient, deckPlaybackClient:soundcraftDeckPlaybackClient, presetStore, linkedVolumePopupRoot:q('deckSoundCraftLinkedVolume'),linkedEqPopupRoot:q('deckSoundCraftLinkedEq'),presetsPopupRoot:q('deckSoundCraftPresets'), popupRoot: q('deckSoundCraftVolume'), seekPopupRoot: q('deckSoundCraftSeek'), tempoPopupRoot: q('deckSoundCraftTempo'), eqPopupRoot: q('deckSoundCraftEq'), ratePopupRoot: q('deckSoundCraftRate'), effectsPopupRoot:q('deckSoundCraftEffects'),
    songLibrary, songPopupRoot:q('deckSoundCraftSong'),
    onSongLoaded: deck => {
      referenceSources[deck] = null;
      waveformGeneration++;
      waveformReading = false;
      waveformBlockedKey = null;
      lastWaveformRead = performance.now();
      waveformMessage = '已切换曲目，正在读取新素材波形。';
    },
    onResult: (gesture, result, source) => record(gesture, realModeSelected && !soundcraft.isOpen()
      ? { ...result, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] } : result, source),
    onSessionChange: session => {
      const previousTone=realSession.toneSnapshot;
      realSession = session;
      for (const deck of ['A','B']) {
        const song = currentSong(deck);
        const identity = song && JSON.stringify([session.snapshot.projectPath,song.sourceId,song.path,song.frames]);
        if (referenceSources[deck] !== identity) {
          referenceSources[deck] = identity;
          sourceBpm[deck] = songReference(session.snapshot?.projectPath,song).bpm || null;
        }
      }
      livePlaybackClock.update(session, performance.now());
      if (session.formalEnabled && session.connected && session.toneSnapshot && session.toneSnapshot !== previousTone
        && session.toneSnapshot.projectKey === session.snapshot?.projectKey
        && session.toneSnapshot.epoch === session.snapshot?.playbackRateEpoch) {
        presetsReadError='';lastPresetsRead=performance.now();
      }
      const key = session.snapshot?.projectKey + ':' + session.snapshot?.playbackRateEpoch + ':' + JSON.stringify(session.bindings);
      if (rateMetadataKey !== key) { rateMetadataKey = key; lastTracksOperation = null; lastPresetOperation = null;presetOperations.clear();
        presetsReadGeneration++;presetsReading=false;presetsReadError='';lastPresetsRead=-Infinity;
        lastSoundEffectsRead=-Infinity; matchBpm = null; effectsMessage='工程或绑定已变化，请刷新效果器状态。'; waveformGeneration++;waveformReading=false;lastWaveformRead=performance.now();waveformBlockedKey=null;waveformMessage='工程或绑定已变化，正在等待读取素材波形。'; if(realModeSelected&&navigation.state.stage==='inner'){navigation.back();if(flow.state.page==='home')render();} }
      renderRealReadouts();
      schedulePlaybackFrame();
    },
    onFormalMode: enabled => {
      header.dismiss();
      if (!realControlStarting) header.showFeedback('');
      lastPresetOperation=null;presetOperations.clear();presetsReadGeneration++;presetsReading=false;presetsReadError='';lastPresetsRead=-Infinity;
      realModeSelected = enabled;
      flow.cancelPopup();flow.state.observing=false;
      navigation.reset();setControlScope('A');
      flow.state.popup = null; controller = null; popupOwner = null; flow.history = [];
      if (enabled) {
        lastWaveformRead = performance.now();
        mediaGeneration++;demoTransportPending=false;
        for (const d of Object.values(flow.state.decks)) d.playing = false;
        for (const a of Object.values(media)) a.pause();
      }
      flow.navigate('home');
      render();
      record('真实控制模式', { executed: true, message: enabled
        ? '已启用真实控制：先在外圈选择功能，再在内圈选择 A、B 或 AB；选择与返回不会改变声音。'
        : '已返回演示模式；未暂停 SoundCraft 工程。', from: 'SoundCraft 连接诊断', to: DECK_PAGES[flow.state.page] }, '助手操作', realControlStarting ? 'header' : 'footer');
    },
    onVolumeClose: kind => {
      if (kind === 'effects' && fxView && !soundcraft.isOpen()) {
        fxView.focusDirection('left');
        return;
      }
      if (eqView && !soundcraft.isOpen() && kind?.startsWith('eq-')) {
        eqView.focusDirection({low:'down', mid:'left', high:'right'}[kind.slice(3)]);
        return;
      }
      if (speedView && !soundcraft.isOpen()) {
        const side = {rate:'right', 'rate-reset':'left', 'rate-match':'down'}[kind];
        if (side) speedView.focusSide?.(side);
        else if (kind === 'tempo' || kind === 'tempo-reset') root.querySelector('.deck-speed-tempo > summary')?.focus?.();
        return;
      }
      if (kind === 'presets' && presetsView && !soundcraft.isOpen()) {
        const side={select:'down',save:'left',apply:'right'}[lastPresetOperation?.result.presetOperation?.action] || 'right';
        presetsView.board.querySelector(`[data-side="${side}"]`)?.focus?.();return;
      }
      if (soundView && !soundcraft.isOpen() && !compactHome?.matches) {
        soundView.board.querySelector('[data-side="right"]')?.focus?.();return;
      }
      if (!soundcraft.isOpen()) root.querySelector(kind === 'tempo-reset' || kind === 'eq-mid' || kind === 'effects' ? '.deck-direction-left' : kind === 'eq-low' || kind === 'song' ? '.deck-direction-down' : '.deck-direction-right')?.focus?.();
    },
    onVisibility: visible => {
      if (!visible && root.classList.contains('soundcraft-mode')) header.showFeedback('');
      root.classList.toggle('soundcraft-mode', visible);
      updateStageBackdrop();
      q('deckLocalLibrary').disabled = visible || realModeSelected;
      q('deckScreen').classList.toggle('hidden', visible);
      if (visible) {
        stopPlaybackFrames();
        flow.cancelPopup(); controller = null; popupOwner = null;
        q('deckPopup').classList.toggle('hidden', true);
        q('deckConfigPanel').classList.toggle('hidden', true);
        q('deckHistoryPanel').classList.toggle('hidden', true);
      }
      renderRealReadouts();
      updatePageTools();
      if (!visible) schedulePlaybackFrame();
    },
  });
  function clearConnectionHold() {
    if (connectionHoldTimer !== null) clearTimeout(connectionHoldTimer);
    connectionHoldTimer = null;
    connectionHoldDeadline = 0;
  }
  function expireConnectionHold() {
    if (!connectionHoldDeadline || active) return;
    const remaining = connectionHoldDeadline - performance.now();
    if (remaining > 0) { connectionHoldTimer = setTimeout(expireConnectionHold, remaining); return; }
    clearConnectionHold();
    connectionExpiredWhileAway = true;
    soundcraft.close(true);
  }
  function holdConnection() {
    clearConnectionHold();
    connectionHoldDeadline = performance.now() + REAL_CONNECTION_HOLD_MS;
    connectionHoldTimer = setTimeout(expireConnectionHold, REAL_CONNECTION_HOLD_MS);
  }
  for (const [rangeId, valueId] of [
    ['scSeekRange', 'scSeekOffset'],
  ]) bindSliderReadout(q(rangeId), q(valueId));
  const deckRangeReadout = bindSliderReadout(q('deckRange'), q('deckPopupValue'),
    { hideRow: false, enabled: false, renderValue(output, plainText) {
      const popup = flow.state.popup;
      if (popup && adjustmentKinds[popup.kind]) paintAdjustmentValue(output, plainText);
      else { delete output.dataset.adjustmentValue; output.textContent = plainText; }
    } });
  function realReady() { return realSession.connected && realSession.formalEnabled; }
  function acceptsRealDialog() {
    return realModeSelected && !flow.state.observing && !flow.state.popup && !audioResetPending
      && !realControlStarting && !demoTransportPending && soundcraft.acceptsDialog();
  }
  function realTrack(id = flow.state.deck) {
    return realSession.snapshot?.tracks.find(track => track.id === realSession.bindings?.[id]);
  }
  function currentSong(id) {
    return realSession.snapshot?.sources?.find(song=>song.sourceId===realTrack(id)?.activeSourceId);
  }
  function realDeckPlayback() {
    const playback = realSession.deckPlaybackSnapshot;
    return realReady() && playback?.projectKey === realSession.snapshot?.projectKey ? playback : null;
  }
  function displayedDeckSeconds(id, timing) {
    const position = timing.deckPositions.get(realSession.bindings?.[id]);
    const sampleRate = realSession.snapshot?.sampleRate;
    return Number.isFinite(position) && sampleRate > 0 ? position / sampleRate : null;
  }
  function soloPlaybackIssue() {
    if (!realReady()) return '请重新连接并启用真实控制。';
    if (realSession.deckPlaybackUnsupported) return realSession.deckPlaybackMessage;
    if (deckIds.some(id => realTrack(id)?.kind !== 'audio')) return '请为 A、B 绑定两条不同的音频轨道。';
    return '';
  }
  function actualRate(deck) {
    const snapshot = realSession.rateSnapshot;
    if (!realReady() || !snapshot?.engineAudioReady || snapshot?.projectKey !== realSession.snapshot?.projectKey
      || snapshot.epoch !== realSession.snapshot?.playbackRateEpoch) return null;
    return appliedTrackRate(snapshot, realSession.bindings?.[deck]);
  }
  function realEffect(deck, effect = editedEffect) {
    const snapshot=realSession.effectsSnapshot;
    if (!realReady() || !snapshot?.engineAudioReady || snapshot.projectKey!==realSession.snapshot?.projectKey
      || snapshot.epoch!==realSession.snapshot?.playbackRateEpoch) return null;
    return effectTarget(snapshot,realSession.bindings?.[deck],effect);
  }
  async function refreshEffects() {
    if (effectsReading || soundcraft.isAdjusting()) return;
    effectsReading=true;effectsMessage='正在读取真实效果器状态…';renderRealReadouts();
    try {effectsMessage=await soundcraft.readEffects() ? '已读取真实状态' : '效果器状态需刷新';}
    catch(error){effectsMessage=error.message;}
    finally{effectsReading=false;renderRealReadouts();}
  }
  function refreshSoundEffects() {
    if (!active || !soundView || !realModeSelected || !realReady() || effectsReading
      || flow.state.observing || flow.state.popup || audioResetPending || realControlStarting
      || soundcraft.isOpen() || soundcraft.isBusy() || soundcraft.isAdjusting()
      || performance.now() - lastSoundEffectsRead < 5000) return;
    lastSoundEffectsRead = performance.now();
    void refreshEffects();
  }
  async function refreshRates() {
    if (rateReading || soundcraft.isAdjusting()) return;
    rateReading = true; rateMessage = '正在读取音频引擎实际倍率…'; renderRealReadouts();
    try {
      const result = await soundcraft.readRates();
      rateMessage = result ? '已读取实际倍率；循环范围固定，以各轨道倍率独立循环。' : '未取得实际倍率，请重新读取。';
    }
    catch (error) { rateMessage = error.message; }
    finally { rateReading = false; renderRealReadouts(); }
  }
  async function refreshOverview() {
    if(overviewReading||flow.state.observing||!realReady()||soundcraft.isBusy()||soundcraft.isAdjusting())return;
    overviewReading=true;overviewMessage='正在只读刷新双轨效果与实际倍率…';renderRealReadouts();
    try {await refreshWaveforms(true);await soundcraft.readEffects();await soundcraft.readRates();overviewMessage='';}
    catch(error){overviewMessage=error.message;}
    finally{overviewReading=false;renderRealReadouts();}
  }
  async function refreshWaveforms(manual=false){
    if(waveformReading||!active||!realReady()||soundcraft.isAdjusting()||soundcraft.isBusy())return;
    if(!manual&&waveformBlockedKey===rateMetadataKey)return;
    const ticket=waveformGeneration,key=rateMetadataKey;
    waveformReading=true;lastWaveformRead=performance.now();waveformMessage='正在读取真实素材包络…';renderRealReadouts();
    try{
      await soundcraft.readWaveforms();
      if(ticket!==waveformGeneration||!realReady()||key!==rateMetadataKey)return;
      waveformBlockedKey=null;waveformMessage='独立播放进度 · A 轨浅蓝 · B 轨浅紫';
    }catch(error){
      if(ticket!==waveformGeneration)return;
      waveformMessage=error.message;
      if(error.code==='waveforms_unsupported')waveformBlockedKey=key;
    }finally{if(ticket===waveformGeneration){waveformReading=false;lastWaveformRead=performance.now();renderRealReadouts();}}
  }
  function renderWaveforms(){
    const snapshot=realSession.snapshot,model=realSession.waveformsSnapshot;
    const current=realReady()&&model?.projectKey===snapshot?.projectKey&&model?.epoch===snapshot?.playbackRateEpoch
      &&model?.lengthSamples===snapshot?.lengthSamples&&model?.sampleRate===snapshot?.sampleRate;
    if (realModeSelected) instrument?.setAxis(current ? model.lengthSamples / model.sampleRate : null);
    root.querySelectorAll('[data-real-waveform]').forEach(host=>{
      const deck=host.dataset.realWaveform,trackId=realSession.bindings?.[deck];
      const track=current?model.tracks.find(row=>row.track===trackId):null;
      const signature=JSON.stringify([current,deck,track,model?.sampleRate,model?.lengthSamples,track?null:waveformMessage]);
      if(waveformViews.get(host)!==signature){
        host.innerHTML=waveformMarkup(track||{track:trackId,available:false,reason:realReady()?waveformMessage:'连接失效；波形已隐藏'},
          {deck,sampleRate:current?model.sampleRate:snapshot?.sampleRate,lengthSamples:current?model.lengthSamples:snapshot?.lengthSamples,instrument:!!(instrument || tracksView) && !!host.dataset.mixWave});
        waveformViews.set(host,signature);
      }
    });
    updateWaveformMarkers(root, livePlaybackClock.read(performance.now()));
    root.querySelectorAll('[data-waveforms-status]').forEach(el=>{el.textContent=waveformMessage;});
    root.querySelectorAll('[data-deck-refresh-waveforms]').forEach(el=>{el.disabled=waveformReading||!realReady()||soundcraft.isAdjusting()||soundcraft.isBusy();});
  }
  async function openRealRate(kind, source = '手动控制', gesture = '实际变速', note = '') {
    const display = targetBpm => ({scope:rateScope,
      decks:deckIds.map(deck => ({deck,track:Number(realSession.bindings?.[deck]),
        name:realTrack(deck)?.name || '',sourceBpm:sourceBpm[deck],rate:actualRate(deck)?.rate ?? null})),
      targetBpm});
    if (kind !== 'match') {
      await soundcraft.openFormalRate(rateScope, source, gesture, note,
        { ...(kind === 'reset' ? {reset:true} : {}), display:display(null) }); return;
    }
    try {
      await soundcraft.readRates();
      if (!realReady() || !active || flow.state.observing) throw new Error('连接或控制状态已变化，请重新选择');
      const selected = rateScope === 'AB' ? ['A', 'B'] : [rateScope];
      const other = rateScope === 'A' ? 'B' : 'A';
      const target = rateScope === 'AB' ? matchBpm : sourceBpm[other] * actualRate(other)?.rate;
      if (!(target > 0) || !Number.isFinite(target)) throw new Error('请先填写两轨的原始 BPM；AB 匹配还需要填写共同目标 BPM');
      const targets = selected.map(deck => {
        const rate = target / sourceBpm[deck];
        if (!(sourceBpm[deck] > 0) || !Number.isFinite(rate) || rate < .5 || rate > 2) throw new Error(`Deck ${deck} 匹配结果超出 0.5–2 倍或缺少原始 BPM，未发送修改`);
        return { track: realSession.bindings[deck], rate };
      });
      await soundcraft.openFormalRate(rateScope, source, gesture, note, { confirmTargets: targets,
        title: `匹配至 ${target.toFixed(1)} BPM · 确认`, display:display(target) });
    } catch (error) { record(gesture, { executed: false, message: note + error.message, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, source); }
  }
  function realModeText() {
    if (!realModeSelected) return '网页演示模式';
    if (realSession.checkingConnection) return '正在核对原 SoundCraft 工程，确认后可继续控制';
    if (!realReady()) return `真实控制已停止：${realSession.connectionIssue || '连接或绑定未就绪'}；请重新连接并确认 A/B 绑定`;
    return `SoundCraft 真实控制 · ${realSession.snapshot.projectName} · A → ${realTrack('A')?.name}（ID ${realTrack('A')?.id}） · B → ${realTrack('B')?.name}（ID ${realTrack('B')?.id}）`;
  }
  function updateTracksReadouts() {
    if (!tracksView) return;
    const language = globalThis.document?.documentElement.lang || 'zh-CN';
    const english = language === 'en';
    const ready = realReady(), playback = realDeckPlayback(), snapshot = realSession.snapshot;
    const timing = realModeSelected ? livePlaybackClock.read(performance.now()) : null;
    tracksView.setLanguage(language);
    const librarySummary = q('deckScreen').querySelector('.deck-tracks-details > summary');
    if (librarySummary) {
      const label = english ? `Track library & BPM · ${flow.tracks.length} tracks` : `曲库与 BPM · ${flow.tracks.length} 首`;
      librarySummary.setAttribute('data-i18n-skip', '');
      if (librarySummary.textContent !== label) librarySummary.textContent = label;
    }
    if (!realModeSelected) paintDemoInstrument(tracksView, flow.tracks, flow.state.decks, language);
    else {
      const waves = realSession.waveformsSnapshot;
      const current = ready && waves?.projectKey === snapshot?.projectKey && waves?.epoch === snapshot?.playbackRateEpoch;
      tracksView.setAxis(current && waves.sampleRate > 0 ? waves.lengthSamples / waves.sampleRate : null);
    }
    const readouts = {};
    for (const id of deckIds) {
      readouts[id] = realModeSelected
        ? realTracksDeckReadout(id, {ready,snapshot,playback,waveforms:realSession.waveformsSnapshot,
          bindings:realSession.bindings,sourceBpm:sourceBpm[id],rate:actualRate(id)})
        : demoTracksDeckReadout(id, {tracks:flow.tracks,decks:flow.state.decks,language});
      if (timing) readouts[id].elapsed = displayedDeckSeconds(id, timing) ?? readouts[id].elapsed;
      tracksView.setDeck(id, readouts[id]);
    }
    const busy = demoTransportPending || audioResetPending || realControlStarting || soundcraft.isBusy();
    const soloIssue = realModeSelected && controlScope !== 'AB' ? soloPlaybackIssue() : '';
    const seekIssue = realModeSelected && controlScope !== 'AB' && (realTrack(controlScope)?.kind !== 'audio'
      || realSession.deckPlaybackUnsupported || playback && playback.seekSupported !== true);
    tracksView.setScope(controlScope, {live:realModeSelected,observing:flow.state.observing,busy,
      seekWhileBusy:acceptsRealDialog(),
      popup:!!flow.state.popup || soundcraft.isAdjusting(),
      canPlay:!realModeSelected || ready && !soloIssue,
      canSeek:!realModeSelected || ready && !seekIssue,
      canChoose:controlScope !== 'AB' && (realModeSelected
        ? ready && !soloIssue && playback?.loadSupported !== false : !flow.deck.playing)});
    const last = lastTracksOperation;
    const currentResult = last && last.scope === controlScope && last.live === realModeSelected
      && (!realModeSelected || last.projectKey === snapshot?.projectKey);
    let feedback = currentResult ? tracksOperationFeedback(last.result, {scope:controlScope,live:realModeSelected,language})
      : {message:'',kind:'idle'};
    if (busy) feedback = {message:english ? 'Working…' : '正在处理，请稍候…',kind:'pending'};
    else if (flow.state.popup || soundcraft.isAdjusting()) feedback = {
      message:english ? 'Review or cancel in the popup' : '请在弹窗中确认或取消',kind:'idle'};
    if (flow.state.observing) feedback = {message:english ? 'Observation mode · controls suspended' : '观察模式 · 控制已冻结',kind:'idle'};
    tracksView.setFeedback({...feedback,stale:realModeSelected && !ready,
      otherPlaying:controlScope === 'AB' ? null : readouts[controlScope === 'A' ? 'B' : 'A'].playing});
  }
  function updatePresetsReadouts() {
    if (!presetsView) return;
    const language = globalThis.document?.documentElement.lang || 'zh-CN';
    const ready = realReady(), snapshot = realSession.snapshot, tones = realSession.toneSnapshot;
    const toneCurrent = ready && !presetsReadError && tones?.projectKey === snapshot?.projectKey
      && tones?.epoch === snapshot?.playbackRateEpoch;
    const currentTones = {}, currentInserts = {}, names = {};
    for (const id of deckIds) {
      if (realModeSelected) {
        const row = toneCurrent && tones.tracks?.find(track=>track.track === realSession.bindings?.[id]);
        currentTones[id] = row?.available ? row.tone : null;
        currentInserts[id] = row?.available ? row.inserts : null;
        names[id] = ready ? realTrack(id)?.name || '—' : '—';
      } else {
        currentTones[id] = flow.state.decks[id];
        const track = flow.tracks[flow.state.decks[id].track];
        names[id] = track?.demo && language.startsWith('en') ? `Demo track ${flow.state.decks[id].track+1}` : track?.name || '—';
      }
    }
    const last = lastPresetOperation;
    const operation = last && last.scope === controlScope && last.live === realModeSelected
      && (!realModeSelected || last.projectKey === snapshot?.projectKey) ? last.result : null;
    const popup = realModeSelected ? realSession.presetPhase : flow.state.popup;
    const model = buildPresetsReadout({scope:controlScope,language,live:realModeSelected,
      ready:!realModeSelected || ready,busy:audioResetPending || demoTransportPending || realControlStarting || soundcraft.isBusy() || soundcraft.isAdjusting() || !!flow.state.popup,
      observing:flow.state.observing || !!realSession.presetPhase?.observing,reading:realModeSelected && presetsReading,readError:realModeSelected ? presetsReadError : '',
      count:realModeSelected ? realSession.presetSummary?.count || 0 : flow.presets.length,
      storageError:realModeSelected ? realSession.presetSummary?.storageError : '',
      selected:realModeSelected ? realSession.presetSummary?.selected : flow.selectedPreset,
      presets:realModeSelected ? undefined : flow.presets,currentTones,currentInserts,names,operation,popup});
    presetsView.setModel({...model, dialogsWhileBusy:acceptsRealDialog()});
  }
  async function refreshPresetTones() {
    if (!active || !realModeSelected || flow.state.page !== 'presets' || !realReady()
      || presetsReading || soundcraft.isBusy() || soundcraft.isAdjusting() || audioResetPending || realControlStarting) return;
    const ticket = ++presetsReadGeneration;
    presetsReading=true;presetsReadError='';lastPresetsRead=performance.now();updatePresetsReadouts();
    try {
      const read = await soundcraft.readTones();
      if (ticket !== presetsReadGeneration) return;
      if (!read) throw new Error('音色状态尚未读取，请等待连接核对完成');
    } catch (error) {
      if (ticket === presetsReadGeneration) presetsReadError=error.message;
    } finally {
      if (ticket === presetsReadGeneration) {
        presetsReading=false;lastPresetsRead=performance.now();updatePresetsReadouts();
      }
    }
  }
  function updateSoundReadouts() {
    if (!soundView) return;
    const language = root.ownerDocument?.documentElement?.lang || 'zh-CN';
    const decks = {};
    for (const id of scopeDecks()) {
      if (!realModeSelected) {
        const lane = flow.state.decks[id], track = flow.tracks[lane.track];
        decks[id] = {
          name:track?.demo && language.startsWith('en') ? 'Demo track ' + (lane.track+1) : track?.name,
          volume:lane.volume, eq:{enabled:true, low:lane.low, mid:lane.mid, high:lane.high}, fx:lane.effects,
        };
        continue;
      }
      const track = realReady() ? realTrack(id) : null;
      const inserts = track?.inserts?.filter(insert => insert.plugin === 'eq_7band');
      let eq = null;
      if (inserts && inserts.length <= 1) {
        const [insert] = inserts;
        eq = {
          enabled:insert ? !insert.bypass : false,
          ...Object.fromEntries(Object.entries(EQ_PARAMETERS).map(([band, parameter]) =>
            [band, insert ? insert.params?.[parameter] : 0])),
        };
      }
      const fx = Object.fromEntries(EFFECTS.map(effect => {
        const state = realEffect(id, effect);
        return [effect, state?.available ? { enabled:state.enabled, amount:state.insert ? state.amount*100 : null } : null];
      }));
      decks[id] = { name:track?.name, volume:track?.volumeDb, eq, fx };
    }
    const blocked = flow.state.observing || !!flow.state.popup || audioResetPending || demoTransportPending
      || realControlStarting || soundcraft.isOpen() || soundcraft.isAdjusting() || soundcraft.isBusy();
    const shortcut = q('deckScreen').querySelector('[data-deck-open-presets]');
    if (shortcut) shortcut.disabled = blocked;
    soundView.setModel({ scope:controlScope, language, live:realModeSelected, blocked, decks });
  }
  function speedDeckReadouts(language) {
    return Object.fromEntries(deckIds.map(id => {
      if (realModeSelected) {
        const rate = actualRate(id)?.rate ?? null;
        const source = sourceBpm[id];
        return [id, { name:realReady() ? realTrack(id)?.name : '', sourceBpm:source, rate,
          bpm:source !== null && rate !== null ? source * rate : null }];
      }
      const lane = flow.state.decks[id], track = flow.tracks[lane.track];
      const source = flow.originalBpm(id);
      const bpm = source !== null ? lane.bpm : null;
      const name = track?.demo && language.startsWith('en') ? 'Demo track ' + (lane.track+1) : track?.name;
      return [id, { name, sourceBpm:source, rate:bpm === null ? null : bpm / source, bpm }];
    }));
  }
  function speedMatchPreview(scope, decks) {
    const pair = scope === 'AB', reference = scope === 'A' ? 'B' : 'A';
    const target = pair ? (realModeSelected ? matchBpm : null) : decks[reference].bpm;
    const preview = { target, candidates:{A:null, B:null}, available:false };
    if (!realModeSelected && pair) return {...preview, reason:'demo-pair'};
    if (decks.A.sourceBpm === null || decks.B.sourceBpm === null) return {...preview, reason:'needs-bpm'};
    if (target === null) return {...preview, reason:pair ? 'needs-target' : 'unread'};
    const selected = pair ? deckIds : [scope];
    for (const id of selected) {
      const ratio = target / decks[id].sourceBpm;
      if (ratio < .5 || ratio > 2 || !realModeSelected && flow.matchTarget(id, reference) === null) {
        return {...preview, candidates:{A:null, B:null}, reason:'range'};
      }
      preview.candidates[id] = ratio;
    }
    return {...preview, available:true, reason:''};
  }
  function updateSpeedReadouts() {
    if (!speedView) return;
    const language = root.ownerDocument?.documentElement?.lang || 'zh-CN';
    const scope = realModeSelected ? rateScope : controlScope;
    const blocked = flow.state.observing || !!flow.state.popup || audioResetPending || demoTransportPending
      || realControlStarting || soundcraft.isOpen() || soundcraft.isAdjusting() || soundcraft.isBusy();
    const decks = speedDeckReadouts(language);
    const tools = q('deckScreen').querySelector('.deck-speed-tools');
    const scopeSelect = tools?.querySelector('[data-deck-rate-scope]');
    if (scopeSelect) {
      if (scopeSelect.value !== scope) scopeSelect.value = scope;
      scopeSelect.disabled = blocked || rateReading;
    }
    tools?.querySelectorAll('[data-deck-read-rates], [data-deck-real-tempo], [data-deck-reset-tempo]')
      .forEach(button => { button.disabled = blocked || !realReady() || rateReading; });
    tools?.querySelectorAll('[data-deck-bpm]').forEach(input => { input.disabled = blocked; });
    speedView.setModel({ scope, language, live:realModeSelected, blocked, inputBlocked:blocked || rateReading,
      decks, match:speedMatchPreview(scope, decks) });
  }
  function updateEqReadouts() {
    if (!eqView) return;
    const state = flow.state;
    const popup = state.popup;
    const language = root.ownerDocument?.documentElement?.lang?.startsWith('en') ? 'en' : 'zh';
    const ids = scopeDecks();
    // Both modes show committed values on the board and keep the candidate separate.
    let draft = null;
    if (realModeSelected && realSession.eqDraft?.rows.length === ids.length) {
      draft = { ...realSession.eqDraft, rows:realSession.eqDraft.rows.map((row, i) => ({...row, deck:ids[i]})) };
    } else if (!realModeSelected && popup && Object.hasOwn(EQ_PARAMETERS, popup.kind) && flow.popupStillOwned(popup)) {
      draft = { band:popup.kind, value:popup.value, min:popup.min, max:popup.max, rows:popup.params || [] };
    }
    const cards = Object.fromEntries(ids.map(id => {
      if (realModeSelected) {
        const track = realTrack(id);
        const target = eqTarget(realSession.snapshot, track?.id);
        const available = realReady() && target.supported;
        return [id, {name:track?.name, values:available ? target.values : {},
          status:!available ? 'unavailable' : target.insert ? 'enabled' : 'missing',
          detail:language === 'zh' ? (!realReady() ? realModeText() : target.reason) : ''}];
      }
      const lane = state.decks[id];
      const track = flow.tracks[lane.track];
      const values = {low:lane.low, mid:lane.mid, high:lane.high};
      const row = draft?.rows.find(row => row.deck === id);
      if (row) values[draft.band] = row.before;
      return [id, {
        name:track?.demo && language === 'en' ? 'Demo track ' + (lane.track+1) : track?.name,
        values, status:'demo',
      }];
    }));
    const blocked = state.observing || !!popup || audioResetPending || demoTransportPending
      || realControlStarting || soundcraft.isOpen() || soundcraft.isAdjusting() || soundcraft.isBusy();
    eqView.update({scope:controlScope, language, mode:realModeSelected ? 'live' : 'demo',
      observing:state.observing, blocked, cards, draft});
  }
  function updateFxReadouts() {
    if (!fxView) return;
    const state = flow.state, popup = state.popup, live = realModeSelected, scope = effectScope;
    const language = root.ownerDocument?.documentElement?.lang?.startsWith('en') ? 'en' : 'zh';
    const selected = live ? editedEffect : flow.currentEffect;
    const ids = scope === 'AB' ? deckIds : [scope];
    const snapshot = realSession.effectsSnapshot;
    const engineUnavailable = snapshot?.engineAudioReady === false
      && snapshot.projectKey === realSession.snapshot?.projectKey
      && snapshot.epoch === realSession.snapshot?.playbackRateEpoch;
    const ready = !live || realReady() && !engineUnavailable;
    const originalRows = !live && popup?.kind === 'effect' && flow.popupStillOwned(popup) ? popup.params : [];
    const decks = Object.fromEntries(ids.map(id => {
      if (!live) {
        const lane = state.decks[id], track = flow.tracks[lane.track];
        const original = originalRows.find(row => row.deck === id);
        const fx = Object.fromEntries(EFFECTS.map(effect => {
          const item = lane.effects[effect];
          return [effect, {status:item.enabled ? 'on' : 'off', amount:original && effect === selected ? original.before : item.amount}];
        }));
        const name = track?.demo && language === 'en' ? 'Demo track ' + (lane.track + 1) : track?.name;
        return [id, {name, fx}];
      }
      const track = realReady() ? realTrack(id) : null;
      const fx = Object.fromEntries(EFFECTS.map(effect => {
        const item = realEffect(id, effect);
        if (!item) return [effect, {status:ready ? 'unread' : 'unavailable', amount:null}];
        if (!item.available) return [effect, {status:'unavailable', amount:null, reason:language === 'zh' ? item.reason : ''}];
        if (!item.insert) return [effect, {status:'missing', amount:null}];
        return [effect, {status:item.enabled ? 'on' : 'bypass', amount:item.amount * 100}];
      }));
      return [id, {name:track?.name, fx}];
    }));
    const selectedStates = ids.map(id => decks[id].fx[selected].status);
    const canToggle = ready && selectedStates.every(status => status !== 'unavailable');
    const canAdjust = canToggle && selectedStates.every(status => status !== 'missing');
    const blocked = state.observing || !!popup || audioResetPending || demoTransportPending || realControlStarting
      || soundcraft.isOpen() || soundcraft.isAdjusting() || soundcraft.isBusy() || live && effectsReading;
    const tools = q('deckScreen').querySelector('.deck-fx-tools');
    const scopeSelect = tools?.querySelector('[data-deck-effects-scope]');
    if (scopeSelect) {
      if (scopeSelect.value !== scope) scopeSelect.value = scope;
      scopeSelect.disabled = blocked;
    }
    const refresh = tools?.querySelector('[data-deck-read-effects]');
    if (refresh) {
      refresh.hidden = !live;
      refresh.disabled = blocked || !realReady();
    }
    const status = tools?.querySelector('[data-real-effects-status]');
    if (status) status.hidden = !live;
    fxView.update({scope, language, live, blocked, selected, decks, canToggle, canAdjust,
      adjustWhileBusy: acceptsRealDialog() && soundcraft.isBusy()});
  }
  function updateSvgReadouts() {
    if (fxView) { updateFxReadouts(); return; }
    if (eqView) { updateEqReadouts(); return; }
    if (speedView) { updateSpeedReadouts(); return; }
    if (soundView) { updateSoundReadouts(); return; }
    if (presetsView) { updatePresetsReadouts(); return; }
    if (tracksView) { updateTracksReadouts(); return; }
    if (instrument && !realModeSelected) {
      paintDemoInstrument(instrument, flow.tracks, flow.state.decks, globalThis.document?.documentElement.lang);
      return;
    }
    const board=root.querySelector('.mix-inline-board');
    if(!board?.querySelectorAll)return;
    const timing = realModeSelected ? livePlaybackClock.read(performance.now()) : null;
    for(const id of deckIds){
      if(!realModeSelected){
        const lane=flow.state.decks[id],track=flow.tracks[lane.track];
        const host=board.querySelector(`[data-mix-wave="${id}"]`);
        const title=track?.demo&&globalThis.document?.documentElement.lang==='en'?`Demo track ${lane.track+1}`:track?.name;
        updateMixerDeck(root,id,{name:title,elapsed:lane.position,duration:track?.durationKnown===false?null:track?.duration,
          bpm:track?.bpmKnown===false?null:lane.bpm,volume:lane.volume,meterLevel:lane.volume/100,
          eq:Object.fromEntries(['low','mid','high'].map(band=>[band,lane[band]])),
          effects:Object.fromEntries(EFFECTS.map(effect=>[effect,lane.effects[effect].enabled?lane.effects[effect].amount:0])),
          playing:lane.playing,waveform:host&&!host.firstElementChild?demoWaveformMarkup(track,id,lane):null});
      }else{
        const ready=realReady(),track=realTrack(id),snapshot=realSession.snapshot;
        const deck=realDeckPlayback()?.tracks.find(row=>row.track===track?.id),rate=actualRate(id),eq=eqTarget(snapshot,track?.id);
        const readout = {live:true,name:ready?track?.name:'—',
           elapsed:displayedDeckSeconds(id, timing) ?? (ready&&Number.isFinite(deck?.position)&&snapshot?.sampleRate>0?deck.position/snapshot.sampleRate:null),
          duration:null,bpm:ready&&sourceBpm[id]>0&&rate?sourceBpm[id]*rate.rate:null,
          volume:ready?track?.volumeDb:null,volumeUnit:'dB',
          meterLevel:ready&&Number.isFinite(track?.volumeDb)?(track.volumeDb+60)/66:null,
          eq:ready&&eq.supported?eq.values:{},effects:Object.fromEntries(EFFECTS.map(effect=>{const fx=realEffect(id,effect);return[effect,fx?.available?(fx.enabled?fx.amount*100:0):null];})),
          playing:ready&&deck?(!deck.paused&&snapshot.playing):null};
        if (instrument) instrument.setDeck(id, readout);
        else updateMixerDeck(root,id,readout);
      }
    }
  }
  function renderRealReadouts() {
    if (instrument) instrument.setNavigation(navigation.state,flow.state.observing);
    else if (!tracksView && !presetsView && !soundView && !speedView && !eqView && !fxView) applySVGBlocks(root,navigation.state,flow.state.observing);
    updateSvgReadouts();
    q('deckRealModeStatus').textContent = realModeText();
    const checking = realControlStarting || realSession.checkingConnection;
    const live = realModeSelected && realReady();
    const needsConnection = !live && (realModeSelected || !!realSession.connectionIssue);
    headerText(q('deckModeBadge'), realModeSelected ? (checking ? '正在核对连接' : live ? '真实控制' : '真实控制已中断') : soundcraft.isOpen() ? '连接诊断' : '演示模式');
    q('deckModeBadge').dataset.mode = checking ? 'checking' : live ? 'real' : realModeSelected ? 'interrupted' : 'demo';
    const connect = q('deckStartRealControl');
    headerText(connect, checking ? '正在连接…' : live ? (soundcraft.isOpen() ? '关闭诊断' : 'SoundCraft 已连接') : needsConnection ? '重试连接' : '连接 SoundCraft');
    connect.disabled = checking || audioResetPending || demoTransportPending || !!flow.state.popup
      || soundcraft.isBusy() || soundcraft.isAdjusting();
    connect.setAttribute('aria-busy', String(checking));
    q('deckConnectionHelp').hidden = !needsConnection || checking || soundcraft.isOpen();
    q('deckManualLabel').textContent = realModeSelected ? '手动控制（真实）：' : '手动模拟：';
    q('deckLocalLibrary').disabled = realModeSelected || root.classList.contains('soundcraft-mode');
    root.classList.toggle('soundcraft-formal-mode', realModeSelected);
    root.querySelectorAll('[data-real-mode-status]').forEach(el => { el.textContent = realModeText(); });
    root.querySelectorAll('[data-overview-status]').forEach(el=>{el.textContent=overviewMessage;});
    root.querySelectorAll('[data-deck-refresh-overview]').forEach(el=>{el.disabled=overviewReading||soundcraft.isBusy()||soundcraft.isAdjusting()||flow.state.observing;});
    const snapshot = realSession.snapshot, ready = realReady();
    const bpm = snapshot?.tempoSupported && Number.isFinite(snapshot.tempoBpm) ? snapshot.tempoBpm : null;
    const reference = realSession.tempoReferenceBpm;
    const tempoValues = {
      'data-real-tempo': bpm === null ? '—' : `${bpm.toFixed(1)} BPM${ready ? '' : '（上次读数）'}`,
      'data-real-tempo-ref': Number.isFinite(reference) ? `${reference.toFixed(1)} BPM` : '未记录',
      'data-real-tempo-diff': bpm !== null && reference > 0 ? `${((bpm / reference - 1) * 100).toFixed(1)}%` : '—',
      'data-real-tempo-status': snapshot?.tempoSupported ? '工程节拍由 A/B 共用；实际音频变速使用独立倍率控制'
        : snapshot?.tempoReason || '请重新连接读取工程 BPM',
    };
    for (const [attribute, value] of Object.entries(tempoValues)) root.querySelectorAll(`[${attribute}]`).forEach(el => { el.textContent = value; });
    root.querySelectorAll('[data-real-rate-status]').forEach(el => { el.textContent = rateMessage; });
    root.querySelectorAll('[data-real-effects-status]').forEach(el=>{el.textContent=effectsMessage;});
    root.querySelectorAll('[data-deck-preset-scope]').forEach(el=>{el.disabled=flow.state.observing || soundcraft.isBusy() || soundcraft.isAdjusting();});
    const preset=realSession.presetSummary;
    root.querySelectorAll('[data-preset-summary]').forEach(el=>{el.textContent=preset?.storageError?`预设存储不可用：${preset.storageError}`:preset?.selected?`已选：${preset.selected.name} · ${preset.selected.mode==='pair'?'AB 双轨预设':'单轨通用预设'} · 共 ${preset.count} 个`:`尚未选择预设 · 已保存 ${preset?.count||0} 个`;});
    root.querySelectorAll('[data-preset-details]').forEach(el=>{el.innerHTML=preset?.selected?Object.entries(preset.selected.tones).map(([id,tone])=>`<p style="font-size:13px">${preset.selected.mode==='pair'?`Deck ${id}`:'通用音色'}：${escape(toneDescription(tone))}</p>`).join(''):'';});
    const playback = realDeckPlayback();
    const timing = livePlaybackClock.read(performance.now());
    const soloIssue = controlScope === 'AB' ? '' : soloPlaybackIssue();
    let seekIssue = '';
    if (controlScope !== 'AB') {
      if (ready && realTrack(controlScope)?.kind !== 'audio') seekIssue = '请选择已绑定的音频轨道。';
      else if (realSession.deckPlaybackUnsupported || (playback && playback.seekSupported !== true)) {
        seekIssue = '单轨实时快进／快退需要新版 SoundCraft 控制模式与桌面网页服务。';
      }
    }
    root.querySelectorAll('[data-real-deck-playback-status]').forEach(el => {
      el.textContent = soloIssue || (controlScope === 'AB' ? '' : realSession.deckPlaybackMessage || '');
    });
    root.querySelectorAll('[data-deck-real-playback], [data-deck-real-playback-direction]').forEach(el => {
      el.disabled = !ready || !!soloIssue || flow.state.observing || soundcraft.isBusy() || soundcraft.isAdjusting();
    });
    root.querySelectorAll('[data-deck-real-seek], [data-deck-real-seek-direction]').forEach(el => {
      el.disabled = !ready || !!seekIssue || flow.state.observing || soundcraft.isBusy() && !acceptsRealDialog() || soundcraft.isAdjusting();
    });
    root.querySelectorAll('[data-real-deck-seek-status]').forEach(el => { el.textContent = seekIssue; });
    let songIssue = '';
    if (controlScope === 'AB') songIssue = '换曲请选定 A 或 B。';
    else if (playback?.loadSupported === false) songIssue = '请通过桌面快捷方式重开支持换曲的 SoundCraft 控制模式。';
    root.querySelectorAll('[data-real-deck-song-status]').forEach(el => { el.textContent = songIssue; });
    root.querySelectorAll('[data-deck-real-song], [data-deck-real-song-direction]').forEach(el => {
      el.disabled = !ready || !!songIssue || flow.state.observing || soundcraft.isBusy() || soundcraft.isAdjusting();
    });
    for (const id of ['A', 'B']) {
      const track = realTrack(id);
      const deck = playback?.tracks.find(row => row.track === track?.id);
      const deckPlaying = !ready ? '连接失效 · 状态待确认' : deck?.paused ? 'Ⅱ Deck 已暂停'
        : deck ? snapshot.playing ? '▶ Deck 播放中' : 'Ⅱ 随工程暂停'
          : realSession.deckPlaybackUnsupported ? '单轨状态不可用' : '单轨状态待确认';
      const deckPosition = displayedDeckSeconds(id, timing);
      const deckTime = deckPosition !== null ? `素材 ${clock(deckPosition)}` : '—';
      const rate = actualRate(id);
      const values = {
        rate: rate ? `${rate.rate.toFixed(3)}× · ${((rate.rate - 1) * 100).toFixed(1)}%` : '待实际回读',
        'source-bpm': sourceBpm[id] > 0 ? `${sourceBpm[id].toFixed(1)} BPM（手动参考）` : '原始 BPM 未填写',
        'calculated-bpm': sourceBpm[id] > 0 && rate ? `${(sourceBpm[id] * rate.rate).toFixed(1)} BPM（按倍率计算）` : '—',
        'mix-bpm': sourceBpm[id] > 0 && rate ? (sourceBpm[id] * rate.rate).toFixed(1) : '—',
        ...Object.fromEntries(EFFECTS.map(effect=>{const value=realEffect(id,effect);return [`mix-${effect}`,value?.available?(value.enabled?`${(value.amount*100).toFixed(0)}%`:'关闭'):'—'];})),
        track: track ? `${track.name} · ID ${track.id}` : '未绑定轨道',
        volume: track && Number.isFinite(track.volumeDb) ? `${track.volumeDb.toFixed(1)} dB${ready ? '' : '（上次读数）'}` : '—',
        playing: deckPlaying,
      };
      for (const [key, value] of Object.entries(values)) root.querySelectorAll(`[data-real-${key}="${id}"]`).forEach(el => { el.textContent = value; });
      for (const label of root.querySelectorAll(`[data-real-time="${id}"], [data-real-time-total="${id}"]`)) setPlaybackTimeLabel(label, deckTime);
    }
    renderWaveforms();
  }
  function renderBindings() {
    const labels = environment().gestures;
    q('deckBindings').innerHTML = DECK_GESTURES.map(g => `<label>${g}<select data-deck-binding="${g}"><option value="">未绑定</option>${labels.map(l => `<option ${mapping[g] === l ? 'selected' : ''} value="${escape(l)}">${escape(l)}</option>`).join('')}</select></label>`).join('');
    for (const g of DECK_GESTURES) if (!labels.includes(mapping[g])) mapping[g] = '';
  }
  function renderEnvironment() {
    const e = environment();
    const missing = DECK_GESTURES.filter(g => !mapping[g] || !e.labels.includes(mapping[g]));
    const eye = q('deckEnvironment');
    const diagnostics = soundcraft.isOpen();
    const observing = diagnostics ? soundcraft.isObserving() : flow.state.observing;
    const ready = e.camera && e.baseline && !missing.length;
    const eyeLabel = observing ? '观察中 · 眼动指令已暂停'
      : diagnostics && !soundcraft.eyesEnabled() ? '诊断页眼控已关闭'
      : !e.camera ? '摄像头未开启' : !e.baseline ? '待采集静息基线'
      : missing.length ? (e.quick ? '快捷模型待就绪' : '动作样本待就绪') : '眼动已就绪';
    headerText(eye, eyeLabel);
    eye.dataset.state = observing ? 'observing' : ready && !diagnostics ? 'ready' : 'pending';
    eye.disabled = observing || audioResetPending || realControlStarting || demoTransportPending || !!flow.state.popup || soundcraft.isAdjusting();
    const complete = root.querySelector('[data-deck-complete="live"]');
    if (complete) complete.disabled = !e.camera || !e.baseline || missing.length > 0 || flow.state.observing;
    const readiness={camera:e.camera,baseline:e.baseline,slider:!!e.calibration,samples:missing.length===0};
    for(const [key,ready] of Object.entries(readiness))root.querySelectorAll(`[data-deck-readiness="${key}"]`).forEach(el=>{el.textContent=ready?'已就绪':'待完成';el.dataset.ready=String(ready);});
    updateIntroReadouts(q('deckScreen'), e, { ...readiness, missing }, flow.state.observing, previewSource);
    updateStartupSettings(q('deckScreen'), e, mapping);
    const popup = flow.state.popup;
    const calibration=popup&&popup.mode!=='confirm'&&popup.max>popup.min&&e.sliderSettings?.enabled&&active?e.calibration:null;
    if (popup && (popupOwner !== popup || (controller?.calibration||null) !== calibration)) startController();
  }
  const scopeDecks=()=>controlScope==='AB'?deckIds:[controlScope];
  function updatePageTools() {
    const back = q('deckBackBoot'), reset = q('deckResetAudio');
    const status = q('deckNavigationStatus');
    const { page, observing } = flow.state;
    const { stage, category } = navigation.state;
    const showSteps = page === 'home' && !observing && !soundcraft.isOpen();
    status.classList.toggle('hidden', !showSteps);
    if (showSteps) {
      const step = (id, label) => `<span class="deck-step" ${stage === id ? 'aria-current="step"' : ''}>${label}</span>`;
      status.innerHTML = step('outer', '① 选择功能') + '<span aria-hidden="true">→</span>'
        + step('inner', '② 选择音轨')
        + (category ? `<span class="deck-selected-category">${escape(NAV_CATEGORIES[category])}</span>` : '');
    } else {
      status.replaceChildren();
    }
    back.disabled = audioResetPending || (flow.state.page === 'boot' && !soundcraft.isOpen());
    reset.disabled = audioResetPending;
    reset.setAttribute('aria-busy', String(audioResetPending));
    headerText(reset, audioResetPending ? '正在恢复音频…' : '重置 A/B 音频…');
  }
  function currentAudioTarget() {
    return realModeSelected
      ? JSON.stringify(['live', realSession.snapshot?.projectKey, realSession.snapshot?.playbackRateEpoch, realSession.bindings.A, realSession.bindings.B])
      : 'demo:' + libraryGeneration;
  }
  async function resetAudioFromToolbar(confirmedTarget = null) {
    const page = DECK_PAGES[flow.state.page];
    const report = (executed, message) => record('恢复音频初始状态', { executed, message, from: page, to: DECK_PAGES[flow.state.page] }, realModeSelected ? '手动控制' : '手动模拟', 'header');
    if (audioResetPending) return;
    if (demoTransportPending || flow.state.popup || soundcraft.isBusy() || soundcraft.isAdjusting()) {
      report(false, '请先完成当前播放指令或关闭参数弹窗，再恢复音频');
      return;
    }
    if (realModeSelected && !realReady()) {
      report(false, '真实连接或 A/B 绑定未就绪，请重新连接后再恢复音频');
      return;
    }
    const target = currentAudioTarget();
    if (confirmedTarget === null) {
      header.requestReset(target, realModeSelected);
      return;
    }
    if (confirmedTarget !== target) {
      report(false, '音频目标已变化，请重新确认重置。');
      return;
    }
    audioResetPending = true;
    updatePageTools();
    try {
      const result = realModeSelected ? await soundcraft.resetAudio() : flow.resetAudio();
      if (result?.executed !== true) throw new Error(result?.message || '音频未能恢复');
      if (!realModeSelected) {
        mediaGeneration++;
        for (const audio of Object.values(media)) {
          audio.pause();
          if (audio.readyState > 0) audio.currentTime = 0;
        }
        syncMedia({ seekDecks: ['A', 'B'] });
      }
      render();
      report(true, result?.message || '音频已恢复初始状态');
    } catch (error) {
      report(false, `${error.message || '音频恢复失败'}${error.mayHaveExecuted ? '；部分操作可能已生效，请核对实际状态后再重试' : ''}`);
    } finally {
      audioResetPending = false;
      updatePageTools();
      renderEnvironment();
      renderRealReadouts();
    }
  }
  function demoFxText(lane){
    return EFFECTS.filter(effect=>lane.effects?.[effect]?.enabled).map(effect=>`${effectNames[effect]} ${lane.effects[effect].amount.toFixed(0)}%`).join(' · ')||'效果器未开启';
  }
  function demoBpm(track,lane){return track?.bpmKnown===false?'BPM 待填写':`${lane.bpm.toFixed(1)} BPM`;}
  function demoLibraryList(s) {
    return flow.tracks.map((track,i)=>`<li class="${scopeDecks().some(id=>s.decks[id].track===i)?'selected':''}"><span>${i+1}. ${escape(track.name)} · ${trackDuration(track)}</span><label>原始 BPM <input aria-label="第 ${i+1} 首原始 BPM" data-deck-bpm="${i}" type="number" min="60" max="200" step="0.1" value="${track.bpmKnown===false?'':track.bpm}" ${s.observing||s.popup?'disabled':''}></label></li>`).join('');
  }
  function demoDeckCard(id,showWave=true){
    const lane=flow.state.decks[id],track=flow.tracks[lane.track];
    if (showWave && flow.state.page === 'home') return instrumentDeck({
      id, track:track?.name||'未装载曲目', time:`${clock(lane.position)} / ${trackDuration(track)}`,
      bpm:track?.bpmKnown===false?'—':lane.bpm.toFixed(1), volume:`${lane.volume.toFixed(0)}%`, playing:lane.playing?'▶':'Ⅱ',
      eq:Object.fromEntries(['low','mid','high'].map(band=>[band,`${lane[band].toFixed(1)} dB`])),
      effects:Object.fromEntries(EFFECTS.map(effect=>[effect,lane.effects[effect].enabled?`${lane.effects[effect].amount.toFixed(0)}%`:'关闭'])),
      waveform:demoWaveformMarkup(track,id,lane),
    });
    return `<article class="deck-card ${scopeDecks().includes(id)?'active':''}" data-deck-lane="${id}"><div class="deck-home-track-title"><b>Deck ${id}</b> <strong>${escape(track?.name||'未装载曲目')}</strong></div>
      <p><span data-deck-playing="${id}">${lane.playing?'▶':'Ⅱ'}</span> · <span data-deck-time="${id}">${clock(lane.position)} / ${trackDuration(track)}</span> · ${demoBpm(track,lane)} · 音量 <b>${lane.volume.toFixed(0)}%</b></p>
      ${showWave?demoWaveformMarkup(track,id,lane):''}<p>LOW ${lane.low.toFixed(1)} · MID ${lane.mid.toFixed(1)} · HIGH ${lane.high.toFixed(1)} dB · ${demoFxText(lane)}</p></article>`;
  }
  let lastRenderedPage = null;
  function renderSpeedTools() {
    const tools = q('deckScreen').querySelector('.deck-speed-tools');
    const key = realModeSelected ? 'live' : JSON.stringify(flow.tracks.map(track =>
      [track.name, track.bpm, track.bpmKnown, track.duration, track.durationKnown, track.waveformPending]));
    if (tools.dataset.contentKey === key) return;
    const optionsOpen = tools.querySelector('.deck-speed-options')?.open;
    tools.dataset.contentKey = key;
    const options = deckIds.concat('AB').map(id => '<option value="' + id + '">Deck ' + id + '</option>').join('');
    tools.innerHTML = realModeSelected
      ? '<div class="deck-speed-tool-row"><button type="button" data-deck-read-rates>刷新实际倍率</button>'
        + '<details class="deck-speed-tempo"><summary>工程节拍 <b data-real-tempo></b></summary>'
        + '<div class="deck-speed-disclosure"><p class="muted" data-real-tempo-status></p>'
        + '<div class="row"><button type="button" data-deck-real-tempo>调整工程 BPM</button>'
        + '<button type="button" data-deck-reset-tempo>恢复参考工程 BPM</button></div></div></details>'
        + '<details class="deck-speed-options"><summary>速度设置</summary><div class="deck-speed-disclosure">'
        + '<label>操作目标 <select data-deck-rate-scope aria-label="实际变速目标">' + options + '</select></label>'
        + '<p class="muted">每轨 0.5–2×，音高随速度变化。固定循环范围，暂停／继续保留素材位置。</p>'
        + '</div></details></div><p class="muted" data-real-rate-status role="status"></p>'
      : '<div class="deck-speed-tool-row"><details class="deck-speed-options"><summary>填写曲目参考 BPM</summary>'
        + '<div class="deck-speed-disclosure"><ol class="deck-library">' + demoLibraryList(flow.state)
        + '</ol></div></details></div>';
    if (optionsOpen) tools.querySelector('.deck-speed-options').open = true;
  }
  function updateStageBackdrop() {
    const visible = active && !root.classList.contains('soundcraft-mode');
    syncSpectrum(visible ? q('deckStageBackdrop') : null, active && realModeSelected);
  }
  function finishScreenRender() {
    const page=flow.state.page;
    const homeVisible = active && page === 'home' && !!instrument;
    const tracksVisible = active && page === 'tracks' && !!tracksView;
    const presetsVisible = active && page === 'presets' && !!presetsView;
    const soundVisible = active && page === 'sound' && !!soundView;
    const speedVisible = active && page === 'speed' && !!speedView;
    const eqVisible = active && page === 'eq' && !!eqView;
    const fxVisible = active && page === 'effects' && !!fxView;
    q('deckScreen').dataset.homeLcd = String(homeVisible);
    q('deckScreen').dataset.tracksLcd = String(tracksVisible);
    q('deckScreen').dataset.presetsLcd = String(presetsVisible);
    q('deckScreen').dataset.soundLcd = String(soundVisible);
    q('deckScreen').dataset.speedLcd = String(speedVisible);
    q('deckScreen').dataset.eqLcd = String(eqVisible);
    q('deckScreen').dataset.fxLcd = String(fxVisible);
    const introVisible = active && isIntroPage(page);
    q('deckScreen').dataset.introLcd = String(introVisible);
    updateStageBackdrop();
    if (page === 'presets' && lastRenderedPage !== page) lastPresetsRead=-Infinity;
    if (page === 'sound' && lastRenderedPage !== page) lastSoundEffectsRead=-Infinity;
    if(lastRenderedPage!==null&&lastRenderedPage!==page)q('deckScreen').querySelector?.('.deck-orbit')?.classList.add('mix-page-enter');
    lastRenderedPage=page;
    renderPopup();renderEnvironment();renderRealReadouts();
    if (active && page === 'presets' && realModeSelected && performance.now()-lastPresetsRead>=5000) void refreshPresetTones();
    refreshSoundEffects();
    schedulePlaybackFrame();
  }
  function render({navigationOnly=false}={}) {
    const s = flow.state;
    ringEye.preview(null, null);
    if (s.observing) ringEye.clear();
    if (s.page !== 'home' || !compactHome || compactHome.matches) {
      instrument = null;
      ringEye.clear();
    }
    if (s.page !== 'tracks' || !compactHome || compactHome.matches) {
      tracksView?.destroy(); tracksView = null;
    }
    if (s.page !== 'presets') {
      presetsView?.destroy(); presetsView = null;
    }
    if (s.page !== 'sound') {
      soundView?.destroy(); soundView = null;
    }
    if (s.page !== 'speed') {
      speedView?.destroy(); speedView = null;
    }
    if (s.page !== 'eq') {
      eqView?.destroy(); eqView = null;
    }
    if (s.page !== 'effects') {
      fxView?.destroy(); fxView = null;
    }
    updatePageTools();
    if (isIntroPage(s.page)) {
      renderIntroView(q('deckScreen'), s.page, s.observing, realModeSelected);
      finishScreenRender();
      return;
    }
    if(s.page==='home') {
      const nav=navigation.state,outer=nav.stage==='outer';
      if (compactHome && !compactHome.matches) {
        const currentOrbit = navigationOnly ? q('deckScreen').querySelector('.deck-home-lcd') : null;
        if (instrument && currentOrbit?.contains(instrument.board)) {
          currentOrbit.dataset.navStage = nav.stage;
        } else {
          q('deckScreen').innerHTML = `<div class="deck-orbit deck-home-orbit deck-home-lcd" data-advanced-page="home" data-nav-stage="${nav.stage}"></div>`;
          instrument = mountInstrument(q('deckScreen').firstElementChild, { onGesture: gesture => command(gesture) });
        }
        finishScreenRender();
        return;
      }
      const ringLabels=(stage,labels)=>labels.map((label,i)=>{
        const letter=stage==='inner'&&i>=2?`<b class="deck-target-letter" aria-hidden="true">${i===2?'A':'B'}</b>`:'';
        const content=`${stage==='outer'?icon(primaryPages[i]):letter}<span>${escape(label)}</span>`;
        const selected=stage==='outer'&&nav.category===primaryPages[i]?' is-selected':'';
        return outer===(stage==='outer')
          ?`<button type="button" class="deck-home-label deck-home-label--${stage} is-active" data-side="${directionSides[i]}" data-deck-command="${DECK_GESTURES[i]}" title="${DECK_GESTURES[i]}" ${s.observing?'disabled':''}>${content}</button>`
          :`<span class="deck-home-label deck-home-label--${stage}${selected}" data-side="${directionSides[i]}" aria-hidden="true">${content}</span>`;
      }).join('');
      const currentOrbit=navigationOnly?q('deckScreen').querySelector?.('.deck-home-orbit'):null;
      if(currentOrbit?.querySelector('.mix-inline-board')) {
        // Stage selection changes only navigation, not the instrument DOM.
        // Keeping the SVG mounted preserves waveform paint and CSS transitions.
        currentOrbit.dataset.navStage=nav.stage;
        currentOrbit.querySelectorAll('.deck-home-label').forEach(node=>node.remove());
        currentOrbit.insertAdjacentHTML('beforeend',ringLabels('outer',outerLabels)+ringLabels('inner',innerLabels));
        const status=currentOrbit.querySelector('.deck-status-line');
        if(status)status.innerHTML=`<span class="pill">${outer?'① 选择功能':'② 选择音轨'}</span><span class="muted">${outer?'先选功能，再选音轨':`已选：${NAV_CATEGORIES[nav.category]}`}</span>`;
        finishScreenRender();return;
      }
      const liveCards=()=>deckIds.map(id=>instrumentDeck({id,live:true})).join('');
      q('deckScreen').innerHTML=`<div class="deck-orbit deck-home-orbit deck-home-compact" data-advanced-page="home" data-nav-stage="${nav.stage}">
        <div class="deck-home-rings" aria-hidden="true"><div class="deck-home-ring deck-home-ring--outer"></div><div class="deck-home-ring deck-home-ring--inner"></div><div class="deck-home-ring deck-home-ring--center"></div></div>
        <div class="deck-center deck-home-center"><div class="deck-status-line"><span class="pill ${s.observing?'warn':''}">${s.observing?'观察模式 · 控制已冻结':outer?'① 选择功能':'② 选择音轨'}</span><span class="muted">${outer?'先选功能，再选音轨':`已选：${NAV_CATEGORIES[nav.category]}`}</span></div>
        <div class="deck-page-content"><div class="deck-home-title"><h2>3 · 主界面</h2>${realModeSelected?'<button data-deck-refresh-overview>刷新双轨概览</button>':''}</div><div class="deck-home-overview">${realModeSelected?liveCards():deckIds.map(id=>demoDeckCard(id)).join('')}</div>
          ${realModeSelected?'<p class="muted" data-waveforms-status></p><p class="muted" data-overview-status></p><p class="muted">工程节拍 <b data-real-tempo></b></p>':'<p class="muted">网页演示 · <button class="deck-inline-action" data-deck-soundcraft>连接 SoundCraft 启用真实控制</button></p>'}
        </div></div>${ringLabels('outer',outerLabels)}${ringLabels('inner',innerLabels)}</div>`;
      finishScreenRender();return;
    }
    if (s.page === 'effects') {
      const screen = q('deckScreen');
      if (!fxView || !screen.contains(fxView.board)) {
        fxView?.destroy();
        screen.innerHTML = `<div class="deck-orbit deck-fx-lcd" data-advanced-page="effects">
          <div class="deck-fx-instrument-host"></div><div class="deck-fx-tools">
            <label>作用目标 <select data-deck-effects-scope><option value="A">Deck A</option><option value="B">Deck B</option><option value="AB">Deck AB</option></select></label>
            <button type="button" data-deck-read-effects hidden>刷新效果器状态</button>
            <p class="muted" data-real-effects-status role="status" hidden></p>
          </div></div>`;
        fxView = mountFxView(screen.querySelector('.deck-fx-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      finishScreenRender();return;
    }
    if (s.page === 'eq') {
      const screen = q('deckScreen');
      if (!eqView || !screen.contains(eqView.board)) {
        eqView?.destroy();
        screen.innerHTML = '<div class="deck-orbit deck-eq-lcd" data-advanced-page="eq"><div class="deck-eq-instrument-host"></div></div>';
        eqView = mountEqView(screen.querySelector('.deck-eq-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      finishScreenRender();return;
    }
    if (s.page === 'speed') {
      const screen = q('deckScreen');
      if (!speedView || !screen.contains(speedView.board)) {
        speedView?.destroy();
        screen.innerHTML = '<div class="deck-orbit deck-speed-lcd" data-advanced-page="speed"><div class="deck-speed-instrument-host"></div><div class="deck-speed-tools"></div></div>';
        speedView = mountSpeedView(screen.querySelector('.deck-speed-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      renderSpeedTools();
      finishScreenRender();return;
    }
    if (s.page === 'sound') {
      const screen = q('deckScreen');
      if (!soundView || !screen.contains(soundView.board)) {
        soundView?.destroy();
        screen.innerHTML = '<div class="deck-orbit deck-sound-lcd" data-advanced-page="sound"><div class="deck-sound-instrument-host"></div><div class="deck-sound-tools"><button type="button" data-deck-open-presets>打开音色预设</button></div></div>';
        soundView = mountSoundView(screen.querySelector('.deck-sound-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      finishScreenRender();return;
    }
    if (s.page === 'presets') {
      let orbit = q('deckScreen').querySelector('.deck-presets-lcd');
      if (!presetsView || !orbit?.contains(presetsView.board)) {
        presetsView?.destroy();
        q('deckScreen').innerHTML = '<div class="deck-orbit deck-presets-lcd" data-advanced-page="presets"><div class="deck-presets-instrument-host"></div></div>';
        orbit = q('deckScreen').firstElementChild;
        presetsView = mountPresetsView(orbit.querySelector('.deck-presets-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      finishScreenRender();return;
    }
    if (s.page === 'tracks' && compactHome && !compactHome.matches) {
      let orbit = q('deckScreen').querySelector('.deck-tracks-lcd');
      if (!tracksView || !orbit?.contains(tracksView.board)) {
        tracksView?.destroy();
        q('deckScreen').innerHTML = '<div class="deck-orbit deck-tracks-lcd" data-advanced-page="tracks"><div class="deck-tracks-instrument-host"></div><div class="deck-tracks-tools"></div></div>';
        orbit = q('deckScreen').firstElementChild;
        tracksView = mountTracksView(orbit.querySelector('.deck-tracks-instrument-host'), {onGesture:gesture=>command(gesture)});
      }
      const tools = orbit.querySelector('.deck-tracks-tools');
      const toolsKey = JSON.stringify([realModeSelected,flow.tracks.map(track=>[track.name,track.bpm,track.bpmKnown,track.duration,track.durationKnown,track.waveformPending])]);
      if (tools.dataset.contentKey !== toolsKey) {
        tools.innerHTML = realModeSelected
          ? '<div class="row"><span class="muted" data-real-mode-status></span><button data-deck-refresh-waveforms>刷新素材波形</button></div><p class="muted" data-waveforms-status></p>'
          : `<details class="deck-tracks-details"><summary>曲库与 BPM · ${flow.tracks.length} 首</summary><ol class="deck-library">${demoLibraryList(s)}</ol></details>`;
        tools.dataset.contentKey = toolsKey;
      }
      finishScreenRender();return;
    }
    let controlLabels = s.page === 'tracks' ? ['返回主界面','选择曲目','播放／暂停','快进／快退'] : DECK_CONTROLS[s.page];
    const mediaList=demoLibraryList(s);
    const scopeSummary=renderRow=>`<div class="deck-parameters">${scopeDecks().map(id=>`<div data-deck-lane="${id}"><b>Deck ${id}</b>${renderRow(s.decks[id],id)}</div>`).join('')}</div>`;
    const content = {
      boot: `<div class="deck-launch-mark">${icon('eye')}</div><h3 class="deck-brand-title">GazeDeck</h3><p>眼动驱动的双音轨控制</p><p class="muted">先完成校准，或直接练习新版操作。</p><div class="row"><button class="primary" data-deck-command="右看">启动系统</button><button data-deck-start-demo>进入主界面（手动演示）</button></div>`,
      setup: `<div class="deck-readiness">${[['camera','摄像头'],['baseline','静息校准'],['slider','左右标尺'],['samples','动作样本']].map(([key,label])=>`<div><b>${label}</b><span data-deck-readiness="${key}"></span></div>`).join('')}</div><p class="muted">需要补录或校准时，返回「① 校准与录制」完成后再进入。</p><div class="row"><button class="primary" data-deck-complete="live">校准完成，进入主界面</button><button data-deck-complete="demo" ${s.observing ? 'disabled' : ''}>进入主界面（手动演示）</button></div>`,
      tracks: `<div class="deck-real-waveform-pair">${scopeDecks().map(id=>demoDeckCard(id)).join('')}</div><p class="muted">${controlScope==='AB'?'AB 可同时播放、暂停与相对定位；装载曲目时请选择单轨。':'暂停当前音轨后，下看选择并确认曲目。'}</p><details><summary>曲库 · ${flow.tracks.length} 首</summary><ol class="deck-library">${mediaList}</ol></details>`,
      playback: '<p>播放控制已并入「曲目与播放管理」。上看返回主界面。</p>',
      presets: `<p>${flow.selectedPreset?`已选：<b>${escape(flow.selectedPreset.name)}</b>`:'尚未选择预设'} · 共 ${flow.presets.length} 个演示预设</p>${scopeSummary(lane=>`<small>LOW ${lane.low.toFixed(1)} · MID ${lane.mid.toFixed(1)} · HIGH ${lane.high.toFixed(1)} dB</small><small>${demoFxText(lane)}</small>`)}<div class="row"><button data-deck-preset="select">选择预设</button><button data-deck-preset="save">保存当前音色</button><button data-deck-preset="apply" class="primary">预览并应用</button></div><p class="muted">预设只包含 EQ 与效果器；这里的演示预设不写入 SoundCraft。</p>`,
    };
    if (realModeSelected) {
      const playbackLabel = controlScope === 'AB' ? '播放／暂停整个工程' : `播放／暂停 Deck ${controlScope}`;
      const seekLabel = controlScope === 'AB' ? '工程快进／快退' : `Deck ${controlScope} 实时快进／快退`;
      content.presets=`<label>作用对象 <select data-deck-preset-scope aria-label="音色预设作用对象">${['A','B','AB'].map(id=>`<option value="${id}" ${presetScope===id?'selected':''}>Deck ${id}</option>`).join('')}</select></label>
        <p data-preset-summary></p><div data-preset-details></div>
        <div class="row"><button data-deck-preset="select">选择预设</button><button data-deck-preset="save">保存当前音色</button><button data-deck-preset="apply" class="primary">预览并应用</button></div>
        <p class="muted">单轨预设可用于 A／B／AB；双轨预设分别保留两轨参数，只能应用到 AB。选择与预览不改变声音，下看确认后才应用；双眨撤回最近一次真实参数修改。预设保存在当前浏览器中，与眼动档案分开。</p>`;
      content.tracks = `
        <div class="deck-real-waveform-pair">${scopeDecks().map(id=>`<article data-deck-lane="${id}"><b>Deck ${id}</b> · <span data-real-track="${id}"></span><p><span data-real-playing="${id}"></span> · <span data-real-time="${id}"></span></p><div data-real-waveform="${id}"></div></article>`).join('')}</div>
        <p class="muted" data-waveforms-status></p><div class="row"><button data-deck-real-playback class="primary">${playbackLabel}</button><button data-deck-real-seek>打开${seekLabel}</button><button data-deck-refresh-waveforms>刷新素材波形</button><button data-deck-real-song>选择曲目</button></div>
        <p data-real-deck-playback-status role="status"></p><p data-real-deck-seek-status role="status"></p><p data-real-deck-song-status role="status"></p><p class="muted">左看${playbackLabel}，右看打开${seekLabel}。${controlScope === 'AB' ? '下看确认后定位整个工程。' : '下看选择当前工程素材或网页曲库曲目；目标 Deck 保持原播放状态，另一轨继续播放。'}</p>`;
      const labels = {
        tracks: ['返回主界面', controlScope === 'AB' ? '请选择单轨换曲' : '选择曲目', playbackLabel, seekLabel],
        playback: ['返回主界面', '暂不分配', playbackLabel, seekLabel],
      };
      controlLabels = labels[s.page] || controlLabels;
    }
    const showScope=primaryPages.includes(s.page)||s.page==='playback';
    const showMiniPair=showScope&&s.page!=='tracks';
    q('deckScreen').innerHTML = `<div class="deck-orbit deck-advanced-page" data-advanced-page="${s.page}"><div class="deck-center"><div class="deck-status-line"><span class="pill ${s.observing ? 'warn' : ''}">${s.observing ? '观察模式 · 控制已冻结' : realModeSelected?'真实控制':'网页演示'}</span>${showScope?`<span class="muted">当前控制：Deck ${controlScope}</span>`:''}</div>
      <div class="deck-page-content"><h2>${escape(DECK_PAGES[s.page])}</h2>${realModeSelected ? '<p class="deck-real-status" data-real-mode-status></p>' : ''}${content[s.page]||''}</div>
      ${showMiniPair?`<div class="deck-pair">${deckIds.map(id=>realModeSelected?`<article class="deck-card ${scopeDecks().includes(id)?'active':''}" data-deck-lane="${id}"><b>Deck ${id}</b><strong data-real-track="${id}"></strong><p>音量 <b data-real-volume="${id}"></b></p><p><span data-real-playing="${id}"></span> · <span data-real-time="${id}"></span></p></article>`:demoDeckCard(id,false)).join('')}</div>`:''}</div>
      <div class="deck-controls">${DECK_GESTURES.slice(0, 4).map((g,i)=>{
        const label=controlLabels[i];
        if(label==='暂不分配'||s.page==='setup')return '';
        const unavailable=s.page==='tracks'&&i===1&&(controlScope==='AB'||!realModeSelected&&flow.deck.playing);
        const livePlayback = realModeSelected && ['tracks', 'playback'].includes(s.page) && i === 2;
        const realSeek = realModeSelected && ['tracks', 'playback'].includes(s.page) && i === 3;
        const realSong = realModeSelected && s.page === 'tracks' && i === 1;
        return `<button type="button" class="deck-direction deck-direction-${directionSides[i]}" data-deck-command="${g}" aria-label="${g} ${escape(label)}" title="${g}" ${livePlayback ? 'data-deck-real-playback-direction' : ''} ${realSeek ? 'data-deck-real-seek-direction' : ''} ${realSong ? 'data-deck-real-song-direction' : ''} ${s.observing||s.popup||unavailable?'disabled':''}><span>${escape(label)}</span></button>`;
      }).join('')}</div></div>`;
    finishScreenRender();
  }
  function startController() {
    const p = flow.state.popup, e = environment();
    const scale = p ? (p.max - p.min) / 100 : 1;
    const settings = { ...e.sliderSettings, minRatePerSec: (e.sliderSettings.minRatePerSec ?? 5) * scale, maxRatePerSec: (e.sliderSettings.maxRatePerSec ?? 35) * scale };
    popupOwner = p; controller = p && p.mode!=='confirm' && p.max>p.min && e.calibration && e.sliderSettings.enabled && active
      ? new GazeSliderController(e.calibration, settings, { min: p.min, max: p.max, initialValue: p.value }) : null;
    lastFrame = -Infinity;
  }
  function configurePlaybackPopup(p) {
    const box = q('deckPopup'), kind = ['track', 'seek'].includes(p.kind) ? p.kind : '';
    const presetKind = {presetSelect:'select',presetSave:'save',presetApply:'apply'}[p.kind] || '';
    const adjustment = adjustmentKinds[p.kind];
    const rateMode = p.kind === 'bpm' ? 'adjust' : p.kind === 'tempoReset' ? 'restore'
      : p.kind === 'tempoMatch' ? 'match' : '';
    const styled = !!(kind || presetKind || adjustment);
    if (kind) {
      box.dataset.playbackKind = kind;
    } else delete box.dataset.playbackKind;
    if (styled) box.dataset.playbackScope = p.scope;
    else delete box.dataset.playbackScope;
    if (presetKind) box.dataset.presetKind = presetKind;
    else delete box.dataset.presetKind;
    if (adjustment) box.dataset.adjustmentKind = adjustment;
    else { delete box.dataset.adjustmentKind; delete box.dataset.adjustmentState; }
    if (rateMode) box.dataset.rateMode = rateMode;
    else delete box.dataset.rateMode;
    box.classList.toggle('playback-popup', styled);
    box.classList.toggle('tone-preset-popup', !!presetKind);
    box.classList.toggle('adjustment-popup', !!adjustment);
    for (const slot of ['target','readings','rail-heading','scale'])
      box.querySelector(`[data-adjustment-${slot}]`).classList.toggle('hidden', !adjustment ||
        !!rateMode && rateMode !== 'adjust' && ['rail-heading','scale'].includes(slot));
    q('deckAdjustmentStatus').classList.toggle('hidden', !adjustment);
    q('deckPopupLayout').classList.toggle('playback-modal', styled);
    box.querySelector('.deck-popup-card').classList.toggle('playback-face', styled);
    q('deckPopupHeader').classList.toggle('playback-window', styled);
    q('deckPopupHeader').classList.toggle('playback-header', styled);
    q('deckPlaybackRail').classList.toggle('playback-window', !!(kind || adjustment));
    q('deckPlaybackRail').classList.toggle('playback-rail', !!kind);
    q('deckPlaybackRail').classList.toggle('adjustment-rail', !!adjustment);
    q('deckPlaybackRail').classList.toggle('preset-visually-hidden', presetKind === 'select');
    q('deckPlaybackRail').classList.toggle('hidden', !!presetKind && presetKind !== 'select');
    q('deckPopupValue').classList.toggle('hidden', !!presetKind || !!rateMode && rateMode !== 'adjust');
    q('deckRange').closest('.playback-range-control').classList.toggle('hidden',
      !!rateMode && rateMode !== 'adjust');
    const list = q('deckPlaybackList');
    list.classList.toggle('playback-song-list', kind === 'track');
    list.classList.toggle('preset-lcd-list', presetKind === 'select');
    list.classList.toggle('playback-window', kind === 'track' || presetKind === 'select');
    list.classList.toggle('hidden', !!adjustment || !!presetKind && presetKind !== 'select');
    q('deckPopupTracks').classList.toggle('playback-song-options', kind === 'track');
    q('deckPopupTracks').classList.toggle('preset-lcd-rows', presetKind === 'select');
    q('deckPlaybackTarget').classList.toggle('hidden', !kind);
    q('deckPresetTarget').classList.toggle('hidden', !presetKind);
    if (presetKind) q('deckPresetBadges').innerHTML = presetDeckBadges(p.scope);
    q('deckPopupDecks').classList.toggle('hidden', styled);
    q('deckPlaybackTimes').classList.toggle('hidden', kind !== 'seek');
    q('deckPlaybackSeekLabel').classList.toggle('hidden', kind !== 'seek');
    q('deckPlaybackScale').classList.toggle('hidden', kind !== 'seek');
    q('deckPlaybackTicks').classList.toggle('hidden', kind !== 'seek');
    if (kind === 'seek') paintPlaybackTicks(q('deckPlaybackTicks'), p.min, p.max);
    q('deckPlaybackSongHead').classList.toggle('hidden', kind !== 'track');
    q('deckPresetListHead').classList.toggle('hidden', presetKind !== 'select');
    q('deckPresetCount').classList.toggle('hidden', presetKind !== 'select');
    q('deckPresetToneWindows').classList.toggle('hidden', !presetKind || presetKind === 'select');
    q('deckPresetStatusWindow').classList.toggle('hidden', !presetKind);
    q('deckPopupNameField').classList.toggle('playback-window', presetKind === 'save');
    q('deckPopupNameField').classList.toggle('preset-lcd-name', presetKind === 'save');
    if (presetKind) {
      q('deckPresetStatusCopy').append(q('deckPopupState'), q('deckPopupInstructions'));
    } else if (adjustment) {
      q('deckAdjustmentStatus').append(q('deckPopupState'), q('deckPopupInstructions'));
    } else {
      q('deckPresetStatusWindow').before(q('deckPopupInstructions'));
      if (kind) q('deckPlaybackRail').append(q('deckPopupState'));
      else q('deckPopupValue').after(q('deckPopupState'));
    }
    const step = q('deckPlaybackStepControls'), actions = q('deckPopupActions');
    step.classList.toggle('hidden', kind !== 'track');
    if (kind === 'track') {
      step.prepend(q('deckPopupLess'));
      step.append(q('deckPopupMore'));
    } else actions.prepend(q('deckPopupLess'), q('deckPopupMore'));
    actions.classList.toggle('playback-actions', styled);
    q(styled ? 'deckPopupLayout' : 'deckPopupInlineActions').append(actions);
    seekOpening = kind === 'seek'
      ? Object.fromEntries(p.targets.map(id => [id, flow.state.decks[id].position])) : {};
  }

  function popupTrackName(track, index) {
    const english = root.ownerDocument?.documentElement?.lang?.startsWith('en');
    return track?.demo && english ? 'Demo track ' + (index+1) : track?.name || '—';
  }

  function updatePlaybackReadouts(p, index, changed, readout) {
    const target = q('deckPlaybackTrack');
    q('deckPlaybackDeck').textContent = p.scope === 'AB' ? 'A+B' : p.scope;
    target.textContent = p.targets.map(id => {
      const lane = flow.state.decks[id];
      return popupTrackName(flow.tracks[lane.track], lane.track);
    }).join(' · ');
    if (p.kind === 'track') {
      const list = q('deckPopupTracks');
      const loaded = flow.state.decks[p.deck].track;
      if (changed) {
        list.innerHTML = flow.tracks.map((track, i) => {
          const bpm = track.bpmKnown !== false && Number.isFinite(track.bpm) ? track.bpm.toFixed(0) : '未知';
          const key = track.key && track.key !== '—' ? track.key : '未知';
          return `<li class="playback-song-row"><button type="button" data-playback-track-index="${i}">
            <span class="playback-song-index">${String(i+1).padStart(2,'0')}</span><span class="playback-song-name">${escape(popupTrackName(track,i))}</span>
            <span class="playback-song-status"></span><span class="playback-song-length"></span><span class="playback-song-bpm">${bpm}</span><span class="playback-song-key">${escape(key)}</span></button></li>`;
        }).join('');
      }
      const previous = list.querySelector('li.active');
      for (const [i, row] of [...list.children].entries()) {
        const selected = i === index, button = row.firstElementChild;
        const track = flow.tracks[i], length = row.querySelector('.playback-song-length');
        const duration = trackDuration(track, false);
        if (length.dataset.duration !== duration) {
          length.dataset.duration = duration;
          length.textContent = duration;
        }
        row.classList.toggle('active', selected);
        button.disabled = flow.state.observing;
        button.setAttribute('aria-pressed', String(selected));
        const status = row.querySelector('.playback-song-status');
        const next = selected && i !== loaded ? '待载入' : i === loaded ? '已载入' : '';
        if (status.dataset.status !== next) { status.dataset.status = next; status.textContent = next; }
        if (selected && row !== previous) {
          const selectedBounds = row.getBoundingClientRect(), listBounds = list.getBoundingClientRect();
          if (selectedBounds.top < listBounds.top) list.scrollTop += selectedBounds.top-listBounds.top;
          else if (selectedBounds.bottom > listBounds.bottom) list.scrollTop += selectedBounds.bottom-listBounds.bottom;
        }
      }
      const progress = [index+1, flow.tracks.length].map(n => String(n).padStart(2,'0')).join(' / ');
      q('deckPopupValue').textContent = progress;
      q('deckRange').setAttribute('aria-valuetext', progress + ' · ' + (readout.candidate?.name || flow.tracks[index]?.name || ''));
      return;
    }
    const identities = p.targets;
    const length = id => flow.tracks[flow.state.decks[id].track]?.duration;
    const timeLabel = read => identities.map(id => formatPlaybackClock(read(id))).join(' · ');
    const pair = p.scope === 'AB';
    const preview = Math.max(0, flow.state.decks[p.deck].position + p.value);
    paintPlaybackNumber(q('deckPlaybackOpening'), timeLabel(id => seekOpening[id]));
    paintPlaybackNumber(q('deckPlaybackDuration'), timeLabel(length));
    q('deckPlaybackPreviewLabel').textContent = pair ? '预览相对偏移' : '预览位置';
    paintPlaybackNumber(q('deckPlaybackPreview'), pair ? `${p.value > 0 ? '+' : ''}${p.value.toFixed(1)}` : formatPlaybackClock(preview));
    const rail = q('deckPlaybackRail'), width = p.max-p.min, zero = q('deckPlaybackZero');
    rail.style.setProperty('--playback-zero', `${width > 0 ? -p.min/width*100 : 0}%`);
    zero.classList.toggle('hidden', !(p.min < 0 && p.max > 0));
    q('deckPlaybackMinimum').textContent = p.min.toFixed(1) + ' 秒';
    q('deckPlaybackMaximum').textContent = (p.max > 0 ? '+' : '') + p.max.toFixed(1) + ' 秒';
  }
  function updatePresetPopup(p, index, readout) {
    const list = q('deckPopupTracks'), tones = q('deckPresetToneWindows');
    const applying = p.kind === 'presetApply' && !!readout.candidate;
    const context = q('deckPresetContext');
    q('deckPresetScope').textContent = applying ? '待应用预设' : '作用对象';
    context.toggleAttribute('data-i18n-skip', applying);
    context.textContent = applying ? readout.candidate.name
      : p.kind === 'presetSave' && p.scope === 'AB' ? '双轨分别保存' : `Deck ${p.scope}`;
    q('deckPresetSaveCount').textContent = flow.presets.length;
    if (p.kind === 'presetSelect') {
      q('deckPresetAvailableCount').textContent = p.options.length;
      const selectedId = flow.selectedPreset?.id;
      const scrollTop = list.scrollTop;
      list.innerHTML = p.options.length ? p.options.map((option, i) => {
        const preset = flow.presets.find(item => item.id === option.id);
        const candidate = i === index, selected = option.id === selectedId;
        const type = preset?.mode === 'pair' ? 'AB 双轨' : preset?.mode === 'single' ? '单轨通用' : '未知';
        const state = candidate && selected ? '已选 · 当前候选' : candidate ? '当前候选' : selected ? '已选' : '可选';
        return `<li class="preset-lcd-row"${candidate ? ' data-candidate aria-current="true"' : ''}${selected ? ' data-selected' : ''}>
          <span class="preset-lcd-ordinal">${String(i + 1).padStart(2, '0')}</span>
          <span class="preset-lcd-row-name" data-i18n-skip>${escape(option.name)}</span>
          <span class="preset-lcd-row-type">${type}</span><span class="preset-lcd-row-state">${state}</span></li>`;
      }).join('') : '<li class="preset-lcd-row"><span class="preset-lcd-ordinal">—</span><span class="preset-lcd-row-name">暂无兼容预设</span><span class="preset-lcd-row-type">—</span><span class="preset-lcd-row-state">待保存</span></li>';
      list.scrollTop = scrollTop;
      const activeRow = p.options.length ? list.children[index] : null;
      if (activeRow) {
        const outer = list.getBoundingClientRect(), inner = activeRow.getBoundingClientRect();
        if (inner.top < outer.top) list.scrollTop += inner.top - outer.top;
        else if (inner.bottom > outer.bottom) list.scrollTop += inner.bottom - outer.bottom;
      }
      tones.replaceChildren();
      return;
    }
    list.replaceChildren();
    tones.innerHTML = p.targets.map(deck => {
      const lane = flow.state.decks[deck];
      const name = popupTrackName(flow.tracks[lane.track], lane.track);
      if (p.kind === 'presetSave') {
        const captured = p.tones?.[p.targets.length === 1 ? 'A' : deck];
        return presetToneWindow({deck,name,before:presetToneReadout(captured,{live:false})});
      }
      const preset = readout.candidate;
      const target = preset?.tones?.[preset.mode === 'pair' ? deck : 'A'];
      return presetToneWindow({deck,name,before:presetToneReadout(lane,{live:false}),
        after:presetToneReadout(target,{live:false})});
    }).join('');
  }

  function updateDemoRate(box, p, readout, observing) {
    const confirmation = p.mode === 'confirm', linked = p.scope === 'AB';
    const names = p.targets.map(deck => {
      const index = flow.state.decks[deck].track;
      return popupTrackName(flow.tracks[index], index);
    });
    const readings = readout.values.map(({deck,before,after},index) => {
      const source = flow.originalBpm(deck);
      const value = bpm => source ? bpm / source : NaN;
      const status = p.kind === 'tempoReset' ? '恢复原始速度的候选'
        : p.kind === 'tempoMatch' ? '匹配参考速度的候选' : '即时演示播放速度';
      return {deck,name:names[index],detail:`原始 BPM ${source?.toFixed(1) || '—'} · ${status}`,
        values:[{label:confirmation?'当前倍率':'打开时倍率',value:value(before),unit:'×',precision:3,
          detail:`计算 ${before.toFixed(1)} BPM`,tone:'initial'},
        {label:confirmation?'待确认倍率':'当前倍率',value:value(after),unit:'×',precision:p.kind==='tempoMatch'?4:3,
          detail:`${confirmation?'预计':'计算'} ${after.toFixed(1)} BPM`,tone:confirmation?'draft':'actual'}]};
    });
    if (p.kind === 'tempoMatch' && p.reference) {
      const deck = p.reference, lane = flow.state.decks[deck], source = flow.originalBpm(deck);
      const name = popupTrackName(flow.tracks[lane.track], lane.track);
      readings.push({deck,name,reference:true,detail:`匹配参考 · 原始 BPM ${source?.toFixed(1) || '—'}`,
        values:[{label:'参考轨当前倍率',value:source ? lane.bpm/source : NaN,unit:'×',precision:3,
          detail:`计算 ${lane.bpm.toFixed(1)} BPM`,tone:'actual'}]});
    }
    const width = p.max-p.min;
    const marks = confirmation ? [] : linked ? [p.min,1,p.max]
      : [p.min,flow.originalBpm(p.deck),p.max];
    const ticks = [...new Set(marks.filter(Number.isFinite))].map(value => ({
      position:width>0?(value-p.min)/width:.5,
      label:p.relative==='ratio' ? `${adjustmentNumber(value,{precision:3})}×`
        : `${adjustmentNumber(value,{precision:1})} BPM`,
    }));
    const target = p.kind === 'tempoMatch' ? p.targetBpms?.[p.deck] : null;
    updateAdjustmentDisplay(box,{scope:p.scope,trackNames:names,rows:readings,ticks,
      targetLabel:confirmation?'待确认目标':'调节目标',
      state:!readout.canConfirm?'error':observing?'observing':confirmation?'draft':'live',
      railTitle:linked?'共同变速比例 · 保持原速度比':'演示播放速度',
      railHint:'左看减速 · 右看加速 · 回中央停止',
    });
    if (!confirmation) q('deckPopupValue').textContent = p.relative==='ratio'
      ? `${adjustmentNumber(p.value,{precision:3})}×` : `${adjustmentNumber(p.value,{precision:1})} BPM`;
    else if (!readout.reason && !observing) q('deckPopupState').textContent = p.kind === 'tempoReset'
      ? '候选恢复至各轨原始 BPM；下看确认后生效'
      : `参考 Deck ${p.reference} 当前 ${target?.toFixed(1) || '—'} BPM；下看确认后匹配`;
  }

  function updateDemoAdjustment(box, p, readout, observing) {
    const kind = adjustmentKinds[p.kind], pair = p.scope === 'AB';
    if (kind === 'rate') { updateDemoRate(box, p, readout, observing); return; }
    const unit = p.unit.trim(), signed = pair || kind === 'eq';
    const display = value => adjustmentNumber(value, {signed,precision:Number.isInteger(value)?0:1});
    const names = p.targets.map(id => {
      const track = flow.state.decks[id].track;
      return popupTrackName(flow.tracks[track], track);
    });
    const rows = readout.values.map(({deck, before, after},i) => ({
      deck,name:names[i],
      detail:kind === 'fx' ? (flow.state.decks[deck].effects[p.effect]?.enabled ? '效果已开启' : '效果已关闭') : '',
      values:[{label:'打开时',value:before,unit,signed:kind==='eq',tone:'initial'},
        {label:kind==='volume'?'当前音量':'当前草稿',value:after,unit,signed:kind==='eq',tone:kind==='volume'?'actual':'draft'}],
    }));
    const bounds = p.max - p.min;
    const marks = pair || kind === 'eq' ? [p.min,0,p.max] : [p.min,p.min+bounds/4,p.min+bounds/2,p.max-bounds/4,p.max];
    const ticks = [...new Set(marks)].map(value => ({position:bounds>0?(value-p.min)/bounds:.5,label:`${display(value)} ${unit}`}));
    updateAdjustmentDisplay(box,{scope:p.scope,trackNames:names,rows,ticks,
      state:!readout.canConfirm?'error':observing?'observing':kind==='volume'?'live':'draft',
      railTitle:pair&&unit==='%'?'共同偏移（百分点）':pair?'共同增益偏移':kind==='eq'?'增益草稿':kind==='fx'?'效果强度草稿':'音量',
      railHint:'左看降低 · 右看提高 · 回中央停止',
    });
    q('deckPopupValue').textContent = `${adjustmentNumber(p.value,{signed})} ${unit}`;
  }

  function renderPopup(zone = '') {
    const p = flow.state.popup, box = q('deckPopup'), observing = flow.state.observing;
    const changed = popupOwner !== p;
    box.classList.toggle('hidden', !p); if (!p) { controller = null; popupOwner = null; return; }
    const playback = ['track', 'seek'].includes(p.kind);
    const preset = ['presetSelect', 'presetSave', 'presetApply'].includes(p.kind);
    if (changed) configurePlaybackPopup(p);
    const adjustment = adjustmentKinds[p.kind];
    if (changed) { popupOpenedAt = performance.now(); startController(); }
    const confirmation=p.mode==='confirm',readout=flow.popupReadout();
    q('deckPopupMode').textContent = playback || preset || adjustment ? (observing ? '观察模式（已冻结）' : '网页演示')
      : `Deck ${p.scope} · ${observing ? '观察模式（已冻结）' : '网页演示'}`;
    q('deckPopupTitle').textContent = p.title;
    q('deckPopupDecks').textContent = p.targets.map(id => {
      const d = flow.state.decks[id], track = flow.tracks[d.track];
      return `Deck ${id}：${track?.name || '无'} · ${d.playing ? '播放' : '暂停'} · ${d.bpm.toFixed(0)} BPM · ${d.volume.toFixed(0)}%`;
    }).join(' ｜ ');
    const index = p.kind === 'track' ? flow.trackIndex(p.value) : p.kind==='presetSelect'?p.value-1:-1;
    const format=(value,unit)=>typeof value==='boolean'?(value?'开启':'关闭'):`${Number(value.toFixed(3))}${unit||''}`;
    q('deckPopupValue').textContent = readout.candidate&&['track','presetSelect'].includes(p.kind)
      ?`${index+1}. ${readout.candidate.name}${p.kind==='presetSelect'?` · ${index+1}/${p.options.length}`:''}`
      :confirmation?readout.summary||'请核对后确认':p.mode==='list'?'暂无兼容预设':`${p.value.toFixed(p.relative==='ratio'?3:1)}${p.unit}`;
    q('deckPopupState').textContent = readout.reason|| (observing?'长眨恢复后继续操作，或手动取消':confirmation?'等待确认':!controller?'可用鼠标或下方手动按键操作；眼动滑块需要左右标尺校准。':zone==='lost'?'画面中断，已停止移动':zone==='left'?'向左调节中':zone==='right'?'向右调节中':'回中央停止');
    const range=q('deckRange');range.classList.toggle('hidden',confirmation);range.min=p.min;range.max=p.max;
    range.step=p.relative==='ratio'?'.001':p.mode==='list'||p.kind==='track'?'1':'.1';range.value=p.value;range.disabled=observing||confirmation||p.max<=p.min;
    if (adjustment) {
      const candidates = p.scope === 'AB' ? readout.values.map(row => 'Deck ' + row.deck + ' ' + row.after.toFixed(1) + row.unit) : [];
      const value = adjustment === 'rate' ? p.relative === 'ratio'
        ? `${p.value.toFixed(3)}×` : confirmation ? '候选待确认' : `${p.value.toFixed(1)} BPM`
        : p.value.toFixed(1) + p.unit;
      range.setAttribute('aria-valuetext', [value, ...candidates].join(' · '));
    } else if (p.kind === 'presetSelect') {
      range.setAttribute('aria-valuetext', readout.candidate
        ? `候选 ${index + 1}/${p.options.length} · ${readout.candidate.name}` : '暂无兼容预设');
    } else range.removeAttribute('aria-valuetext');
    deckRangeReadout.setEnabled(!confirmation && p.mode==='range');
    const naming=p.kind==='presetSave';q('deckPopupNameField').classList.toggle('hidden',!naming);
    const name=q('deckPopupName');if(naming&&name.value!==p.name)name.value=p.name??'';name.disabled=observing;
    const rows=p.kind==='presetSelect'?p.options.map((t,i)=>`<li class="${i===index?'selected':''}">${i+1}. ${escape(t.name)}</li>`)
      :readout.values.map(row=>`<li>Deck ${row.deck}${row.label?` · ${escape(row.label)}`:''}：${escape(format(row.before,row.unit))} → ${escape(format(row.after,row.unit))}</li>`);
    if (!playback && !preset && !adjustment) q('deckPopupTracks').innerHTML=rows.join('');
    if (playback) updatePlaybackReadouts(p, index, changed, readout);
    if (preset) updatePresetPopup(p, index, readout);
    if (adjustment) updateDemoAdjustment(box, p, readout, observing);
    q('deckPopupLess').textContent = p.kind === 'track' ? '◀ 前一首'
      : p.kind === 'presetSelect' ? '◀ 前一项' : adjustment === 'rate' ? '左看 · 减速' : '左看 · 减少';
    q('deckPopupMore').textContent = p.kind === 'track' ? '后一首 ▶'
      : p.kind === 'presetSelect' ? '后一项 ▶' : adjustment === 'rate' ? '右看 · 加速' : '右看 · 增加';
    q('deckPopupInstructions').textContent = p.kind === 'presetSelect'
      ? '选定后可预览并应用。'
      : p.kind === 'presetSave' ? '预设保存在本次演示会话中。'
      : p.kind === 'presetApply' ? '仅预览参数；确认后应用 EQ 与效果器。'
      : confirmation ? '上看或双眨取消，下看确认。长眨观察／恢复。'
      : adjustment === 'rate' ? '左右即时调速，回中央停止；上看恢复打开时速度并停留，下看保留并关闭。双眨撤销，长眨观察／恢复。'
      : '左右调节，上看恢复打开时的值并停留，下看确认并关闭。双眨取消，长眨观察／恢复。';
    for(const id of ['deckPopupLess','deckPopupMore']){q(id).classList.toggle('hidden',confirmation);q(id).disabled=observing||confirmation||p.max<=p.min;}
    q('deckPopupReset').textContent=confirmation?'上看 · 取消':p.kind==='track'||p.kind==='presetSelect'?'上看 · 恢复选择'
      :adjustment==='rate'?'上看 · 恢复打开时速度':'上看 · 恢复原值';q('deckPopupReset').disabled=observing;
    q('deckPopupCommit').textContent = p.kind === 'track' ? '下看 · 载入曲目'
      : p.kind === 'presetSelect' ? '下看 · 选择预设'
      : p.kind === 'presetSave' ? '下看 · 保存预设'
      : p.kind === 'presetApply' ? '下看 · 应用音色'
      : p.kind === 'tempoReset' ? '下看 · 恢复原速'
      : p.kind === 'tempoMatch' ? '下看 · 匹配 BPM'
      : p.kind === 'bpm' ? '下看 · 保留并关闭' : '下看 · 确认';
    q('deckPopupCancel').textContent=p.kind==='bpm'?'双眨 · 撤销调节':'双眨 · 取消';
    q('deckPopupCommit').disabled=observing||!readout.canConfirm;
    if(changed){if(naming)name.focus();else if(confirmation||preset) (q('deckPopupCommit').disabled?q('deckPopupCancel'):q('deckPopupCommit')).focus();else range.focus();}
    if (eqView) updateEqReadouts();
  }
  function capturePlaybackPositions(now = performance.now()) {
    const elapsed = demoFrameTime === null ? 0 : Math.max(0, now - demoFrameTime) / 1000;
    demoFrameTime = now;
    let ended = false;
    for (const id of deckIds) {
      const d = flow.state.decks[id], track = flow.tracks[d.track], a = media[id];
      if (track?.url && a.dataset.trackUrl === track.url && a.readyState > 0 && Number.isFinite(a.currentTime)) d.position = a.currentTime;
      if (!d.playing) continue;
      if (track?.demo && track.bpm > 0) d.position = Math.min(track.duration, d.position + elapsed * d.bpm / track.bpm);
      if ((track?.url && a.dataset.trackUrl === track.url && a.ended)
          || (track?.durationKnown !== false && track?.duration > 0 && d.position >= track.duration)) {
        d.playing = false;
        ended = true;
      }
    }
    return ended;
  }

  function setPlaybackTimeLabel(label, value) {
    if (label.dataset.playbackTime === value) return;
    label.dataset.playbackTime = value;
    label.textContent = value;
  }

  function paintDemoPlaybackPositions() {
    const screen = q('deckScreen');
    updateDemoWaveformMarkers(screen, flow.state.decks);
    const view = tracksView || instrument;
    for (const id of deckIds) {
      const deck = flow.state.decks[id], track = flow.tracks[deck.track];
      view?.setPosition(id, deck.position);
      for (const label of screen.querySelectorAll(`[data-deck-time="${id}"]`)) {
        setPlaybackTimeLabel(label, `${clock(deck.position)} / ${trackDuration(track)}`);
      }
    }
  }

  function paintLivePlaybackPositions(timing) {
    const screen = q('deckScreen');
    updateWaveformMarkers(screen, timing);
    const view = tracksView || instrument;
    for (const id of deckIds) {
      const seconds = displayedDeckSeconds(id, timing);
      if (seconds === null) continue;
      view?.setPosition(id, seconds);
      for (const label of screen.querySelectorAll(`[data-real-time="${id}"], [data-real-time-total="${id}"]`)) {
        setPlaybackTimeLabel(label, `素材 ${clock(seconds)}`);
      }
    }
  }

  function stopPlaybackFrames() {
    if (playbackFrame !== null) globalThis.cancelAnimationFrame?.(playbackFrame);
    playbackFrame = null;
    demoFrameTime = null;
  }

  function playbackCanPaint() {
    return active && !root.ownerDocument?.hidden && !root.classList.contains('soundcraft-mode')
      && (!realModeSelected || ['home', 'tracks', 'playback'].includes(flow.state.page));
  }

  function schedulePlaybackFrame() {
    if (playbackFrame !== null || !playbackCanPaint() || !globalThis.requestAnimationFrame) return;
    const now = performance.now();
    if (realModeSelected ? !livePlaybackClock.read(now).moving : !deckIds.some(id => flow.state.decks[id].playing)) {
      demoFrameTime = null;
      return;
    }
    if (!realModeSelected && demoFrameTime === null) demoFrameTime = now;
    playbackFrame = requestAnimationFrame(() => {
      playbackFrame = null;
      if (!playbackCanPaint()) return;
      const time = performance.now();
      if (realModeSelected) paintLivePlaybackPositions(livePlaybackClock.read(time));
      else {
        if (capturePlaybackPositions(time)) render();
        paintDemoPlaybackPositions();
      }
      schedulePlaybackFrame();
    });
  }
  function syncMedia({ seekDecks = [], deferPause = false } = {}) {
    if (realModeSelected) return;
    for (const id of ['A', 'B']) {
      const d = flow.state.decks[id], a = media[id], track = flow.tracks[d.track];
      if (a.dataset.trackUrl !== (track?.url || '')) {
        a.pause(); a.dataset.trackUrl = track?.url || '';
        if (track?.url) a.src = track.url; else { a.removeAttribute('src'); a.load(); }
      }
      a.volume = d.volume / 100; a.playbackRate = Math.max(.25, Math.min(4, d.bpm / (track?.bpm || 120))); a.preservesPitch = false;
      if (seekDecks.includes(id) && track?.url && a.readyState > 0) a.currentTime = Math.min(d.position, a.duration || d.position);
      if (!d.playing&&!deferPause) a.pause();
    }
  }
  function demoTransport(gesture,result,source,note){
    const starts=(result.playDecks||[]).filter(id=>flow.state.decks[id].playing&&flow.tracks[flow.state.decks[id].track]?.url&&media[id].paused);
    const seekDecks=result.seekDecks||(result.seekDeck?[result.seekDeck]:[]);
    syncMedia({seekDecks,deferPause:starts.length>0});
    if(!starts.length){record(gesture,note?{...result,message:note+result.message}:result,source);render();return;}
    demoTransportPending=true;
    const owner=flow,ticket=mediaGeneration;
    let timer;
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('本地音频未及时开始播放')),6000);});
    const playing=starts.map(id=>{try{return Promise.resolve(media[id].play());}catch(error){return Promise.reject(error);}});
    void Promise.race([Promise.all(playing),timeout]).then(()=>{
      if(owner!==flow||ticket!==mediaGeneration)return;
      syncMedia();record(gesture,note?{...result,message:note+result.message}:result,source);
    },()=>{
      if(owner!==flow||ticket!==mediaGeneration)return;
      const restored=owner.rollbackPlayback(result);
      syncMedia({seekDecks:restored?(result.playbackTransaction?.replay||[]).map(row=>row.deck):[]});
      record(gesture,{...result,executed:false,message:'浏览器未能开始所选音轨，已恢复本次播放状态；可检查音频后用鼠标重试'},source);
    }).finally(()=>{clearTimeout(timer);if(owner===flow&&ticket===mediaGeneration){demoTransportPending=false;if(active)render();}});
  }
  function command(gesture, source = '手动模拟', recognitionNote = '') {
    if (!active) return;
    inputRevision++;
    if (realControlStarting) {
      record(gesture, { executed:false, message:'正在开启真实控制，请稍候', from:DECK_PAGES[flow.state.page], to:DECK_PAGES[flow.state.page] }, source);
      return;
    }
    if (realModeSelected && source === '手动模拟') source = '手动控制';
    if (soundcraft.isAdjusting() || soundcraft.isOpen()) { void soundcraft.gesture(gesture, source, recognitionNote); return; }
    if(demoTransportPending){record(gesture,{executed:false,message:'正在确认本次播放操作，请稍候',from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]},source);return;}
    if(commandNavigation(gesture,source,recognitionNote))return;
    const page = flow.state.page;
    const startupMove = (page === 'boot' && ['左看', '右看'].includes(gesture)) || (page === 'settings' && gesture === '上看');
    if (realModeSelected && startupMove && !flow.state.popup && !soundcraft.isBusy()) {
      const result = flow.dispatch(gesture);
      record(gesture, { ...result, message: recognitionNote + result.message }, source);
      render();
      return;
    }
    if (realModeSelected && commandReal(gesture, source, recognitionNote)) return;
    capturePlaybackPositions();
    if (gesture === '长眨') popupOpenedAt = performance.now();
    const p = flow.state.popup;
    if(!realModeSelected&&p&&flow.state.observing&&gesture==='双眨'&&source!=='眼动识别'){
      flow.cancelPopup();syncMedia();record(gesture,{executed:true,message:'已手动取消弹窗，观察模式保持',from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]},source);render();return;
    }
    // Classified left/right already drive the continuous controller each frame.
    if (source === '眼动识别' && p && controller && !flow.state.observing && ['左看', '右看'].includes(gesture)) {
      record(gesture, { executed: true, feedback: false, message: `${recognitionNote}弹窗内由连续视线控制滑块，不重复步进`, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, source); return;
    }
    const undo=flow.history.at(-1);
    const seeking=gesture==='下看'&&p?.kind==='seek'?p.targets:gesture==='双眨'&&!p&&undo?.type==='seek'?undo.targets:[];
    if(seeking.some(id=>flow.tracks[flow.state.decks[id].track]?.url&&media[id].readyState<1)){
      record(gesture,{executed:false,message:'所选本地音频尚未就绪，未移动任何播放头',from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]},source);return;
    }
    const result = flow.dispatch(gesture);
    if (flow.state.page === 'presets' && p && ['presetSelect','presetSave','presetApply'].includes(p.kind)
      && gesture === '下看' && result.executed && !flow.state.popup) {
      result.presetOperation = {action:{presetSelect:'select',presetSave:'save',presetApply:'apply'}[p.kind],
        phase:{presetSelect:'selected',presetSave:'saved',presetApply:'applied'}[p.kind],scope:controlScope,presetId:flow.selectedPreset?.id};
    }
    if (flow.state.page === 'presets' && !p && gesture === '双眨' && result.executed
      && undo?.type === 'parameters' && undo.title === '应用音色预设') {
      result.presetOperation = {action:'undo',phase:'restored',scope:controlScope,presetId:flow.selectedPreset?.id};
    }
    if (flow.state.popup === p && p && controller) {
      controller.value = flow.state.popup.value;
      controller.pause(performance.now());
    }
    if(result.executed&&result.playbackTransaction){demoTransport(gesture,result,source,recognitionNote);return;}
    record(gesture, recognitionNote ? { ...result, message: recognitionNote + result.message } : result, source);
    syncMedia({ seekDecks: result.seekDecks || (result.seekDeck ? [result.seekDeck] : []) }); render();
    if (eqView && p && !flow.state.popup) eqView.focusDirection({low:'down', mid:'left', high:'right'}[p.kind]);
    if (fxView && p?.kind === 'effect' && !flow.state.popup) fxView.focusDirection('left');
  }
  function commandNavigation(gesture,source,note){
    const {page,popup,observing}=flow.state;
    if(popup||observing)return false;
    const inHome=page==='home',inner=navigation.state.stage==='inner';
    const choose=inHome&&(DECK_GESTURES.slice(0,4).includes(gesture)||gesture==='双眨'&&inner);
    const up=gesture==='上看';
    const nextPage=up&&[...primaryPages,'playback'].includes(page)?'home'
      :up&&['eq','effects'].includes(page)?'sound':page==='sound'&&gesture==='左看'?'eq':page==='sound'&&gesture==='下看'?'effects':null;
    if(!choose&&!nextPage)return false;
    const from=inHome?(inner?'主界面 · 内圈':'主界面 · 外圈'):DECK_PAGES[page];
    const show=(executed,message,to=from)=>{record(gesture,{executed,message:note+message,from,to},source);};
    if(realModeSelected&&soundcraft.isBusy()){show(false,'正在等待 SoundCraft 回执，请稍候');return true;}
    if(choose){
      const cancel=inner&&['上看','双眨'].includes(gesture);
      if(realModeSelected&&!realReady()&&!cancel){show(false,'真实连接或绑定已失效，请先重新连接');return true;}
      const next=cancel?navigation.back():navigation.dispatch(gesture);
      if (instrument && next.executed && source === '眼动识别' && q('deckBlueFeedback').checked) {
        ringEye.confirm(inner ? 'inner' : 'outer', gesture);
      }
      if(next.route){setControlScope(next.route.scope);flow.navigate(next.route.page);}
      render({navigationOnly:!next.route});show(next.executed,next.message,next.route?DECK_PAGES[next.route.page]:navigation.state.stage==='inner'?'主界面 · 内圈':'主界面 · 外圈');
      if(realModeSelected&&next.route?.page==='speed')void refreshRates();
      return true;
    }
    if(nextPage==='home')returnHome();else flow.navigate(nextPage);
    render();show(true,nextPage==='home'?'返回主界面外圈；播放与参数保持':`进入${DECK_PAGES[nextPage]}`,DECK_PAGES[nextPage]);
    if(realModeSelected&&nextPage==='effects'&&realReady())void refreshEffects();
    return true;
  }
  // The real path never falls through to a demonstration parameter operation.
  function commandReal(gesture, source, note) {
    const result = message => record(gesture, { executed: false, message: note + message, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, source);
    const page = flow.state.page, scope = controlScope, effect = editedEffect;
    let openDialog;
    if (page === 'presets' && ['下看','左看','右看'].includes(gesture)) {
      const kind = {下看:'select',左看:'save',右看:'apply'}[gesture];
      openDialog = () => soundcraft.openFormalPreset(kind, scope, source, gesture, note);
    } else if (['tracks','playback'].includes(page) && gesture === '右看') {
      openDialog = () => soundcraft.openFormalSeek(source, gesture, note, scope);
    } else if (page === 'effects' && gesture === '左看') {
      openDialog = () => soundcraft.openFormalEffect(scope, effect, source, gesture, note);
    }
    if (openDialog && acceptsRealDialog()) {
      const revision = inputRevision, identity = rateMetadataKey;
      const stillCurrent = () => revision === inputRevision && active && acceptsRealDialog()
        && identity === rateMetadataKey && page === flow.state.page && scope === controlScope && effect === editedEffect
        && !root.ownerDocument?.hidden && !q('deckResetDialog').open && q('deckMoreMenu').hidden
        && q('deckHistoryPanel').classList.contains('hidden') && q('deckConfigPanel').classList.contains('hidden');
      void soundcraft.openDialogAfterReceipt(openDialog, stillCurrent,
        () => result('正在等待 SoundCraft 回执，请稍候再切换界面或控制状态'));
      return true;
    }
    if (soundcraft.isBusy()) { result('正在等待 SoundCraft 回执，请稍候再切换界面或控制状态'); return true; }
    if (gesture === '长眨') return false;
    if (flow.state.observing) { result('观察模式中，仅长眨可恢复控制'); return true; }
    if (openDialog) { result('真实连接或 A/B 绑定已失效，请在顶栏重新连接。'); return true; }
    if (page==='effects' && gesture==='右看') {
      editedEffect=EFFECTS[(EFFECTS.indexOf(editedEffect)+1)%EFFECTS.length];render();void refreshEffects();
      record(gesture,{executed:true,message:note+`当前编辑 ${effectNames[editedEffect]}；其他效果器保持原状态`,from:DECK_PAGES.effects,to:DECK_PAGES.effects},source);return true;
    }
    if (page === 'tracks' && gesture === '下看') {
      if (!realReady()) result('真实连接或绑定已失效，请重新连接。');
      else void soundcraft.openFormalSong(controlScope, source, gesture, note);
      return true;
    }
    const action = gesture === '双眨' ? 'undo' : page === 'sound' && gesture === '右看' ? 'volume'
      : page === 'eq' && ['下看','左看','右看'].includes(gesture) ? 'eq'
      : page === 'speed' && gesture === '右看' ? 'rate' : page === 'speed' && gesture === '左看' ? 'rateReset'
      : page === 'speed' && gesture === '下看' ? 'rateMatch'
      : page === 'effects' && gesture === '下看' ? 'effectToggle'
      : ['tracks','playback'].includes(page) && gesture === '左看' ? 'togglePlayback' : null;
    if (action) {
      if (!realReady()) { result('真实连接或 A/B 绑定已失效，请在顶栏重新连接。'); return true; }
      if (action === 'volume') void soundcraft.openFormalVolume(controlScope, source, gesture, note);
      else if (action === 'eq') void soundcraft.openFormalEq(controlScope, {下看:'low',左看:'mid',右看:'high'}[gesture], source, gesture, note);
      else if (['rate','rateReset','rateMatch'].includes(action)) void openRealRate(action === 'rateReset' ? 'reset' : action === 'rateMatch' ? 'match' : 'rate', source, gesture, note);
      else if (action==='effectToggle') void soundcraft.toggleFormalEffect(effectScope,editedEffect,source,gesture,note);
      else void soundcraft.runFormal(action, source, gesture, note, controlScope);
      return true;
    }
    result('此页面当前方向未分配真实控制');return true;
  }
  for (const id of ['A', 'B']) {
    const a = media[id];
    const currentTrack=()=>{
      const track=flow.tracks[flow.state.decks[id].track];
      return track?.url&&track.url===a.dataset.trackUrl&&(!a.currentSrc||a.currentSrc===track.url)?track:null;
    };
    a.onloadedmetadata = () => {
      const d = flow.state.decks[id];
      const track=currentTrack();if(!track)return;
      if (Number.isFinite(a.duration) && a.duration > 0) {
        Object.assign(track, { duration: a.duration, durationKnown: true });
        d.position = Math.min(d.position, a.duration);
      }
      if(d.position>0)a.currentTime=Math.min(d.position,a.duration||0);
      if(active&&!realModeSelected)render();
    };
    a.onended = () => { if(!currentTrack()||a.ended===false)return;flow.state.decks[id].playing=false;if(active&&!realModeSelected)render(); };
    a.onerror = () => { if(!currentTrack()||a.error===null||demoTransportPending)return;flow.state.decks[id].playing=false;record('音频',{executed:false,message:`Deck ${id} 音频无法读取，请换用有效文件`,from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]},'音频状态');if(active&&!realModeSelected)render(); };
  }
  async function startRealControlFromToolbar() {
    if (!active || realControlStarting) return;
    const from = DECK_PAGES[flow.state.page];
    const report = (executed, message, tone) => record('一键开启真实控制',
      { executed, message, from, to: DECK_PAGES[flow.state.page] }, '助手操作', 'header', tone);
    if (demoTransportPending || audioResetPending || flow.state.popup || soundcraft.isBusy() || soundcraft.isAdjusting()) {
      report(false, '请先完成当前操作或关闭参数弹窗，再开启真实控制');
      return;
    }
    realControlStarting = true;
    report(false, '正在连接并自动配对 A/B 音轨…', 'info');
    renderRealReadouts();
    try {
      const enabled = await soundcraft.startRealControl();
      if (enabled && active) {
        const trackName = deck => {
          const track = realTrack(deck);
          return `${track.name} · ID ${track.id}`;
        };
        report(true, `真实控制已开启：Deck A → ${trackName('A')}；Deck B → ${trackName('B')}`);
      } else if (active) {
        const message = realSession.connectionIssue || '本次连接已取消或状态已变化，请重新开启真实控制';
        if (events[0]?.message !== message) report(false, message);
      }
    } catch (error) {
      if (active) report(false, error.message);
    } finally {
      realControlStarting = false;
      renderRealReadouts();
    }
  }
  function completeSetup(demo,fromBoot=false){
    const from=DECK_PAGES[flow.state.page];
    if(fromBoot&&flow.state.page==='boot'&&!flow.navigate('setup'))return;
    const enteringDemo = demo && !realModeSelected;
    if(!flow.completeSetup(enteringDemo))return;
    navigation.reset();setControlScope('A');
    record('进入眼动控制面板',{executed:true,message:realModeSelected?'已返回真实控制主界面，SoundCraft 连接和播放保持不变':enteringDemo?'已进入新版主界面，可先练习外圈功能与内圈音轨选择':'校准就绪，已进入新版主界面',from,to:DECK_PAGES.home},'助手操作');render();
  }
  root.onclick = e => {
    const button = e.target.closest('button, [data-mix-command]'); if (!button || button.disabled || button.getAttribute?.('aria-disabled')==='true') return;
    if (button.closest('#deckMoreMenu')) header.closeMenu(true);
    if (button.hasAttribute('data-reset-cancel')) { header.finishReset(); return; }
    if (button.hasAttribute('data-reset-confirm')) {
      const target = header.finishReset();
      if (target !== null) void resetAudioFromToolbar(target);
      return;
    }
    if (button.hasAttribute('data-deck-setup')) {
      if (flow.state.popup || audioResetPending || realControlStarting || soundcraft.isBusy() || soundcraft.isAdjusting()) return;
      if (soundcraft.isOpen()) soundcraft.close();
      if (soundcraft.isOpen() || !flow.navigate('setup')) return;
      q('deckConfigPanel').classList.add('hidden');
      q('deckHistoryPanel').classList.add('hidden');
      render();
      return;
    }
    if (button.hasAttribute('data-playback-track-index')) {
      const popup = flow.state.popup;
      if (popup?.kind !== 'track' || flow.state.observing) return;
      const index = Number(button.dataset.playbackTrackIndex);
      if (!Number.isInteger(index) || !flow.tracks[index] || !flow.setPopupValue(index*20+10)) return;
      if (controller) { controller.value = popup.value; controller.pause(performance.now()); }
      renderPopup();
      return;
    }
    if (button.hasAttribute('data-deck-intro-camera')) { onIntroCamera?.(); return; }
    if (button.hasAttribute('data-deck-intro-recognition')) { onIntroRecognition?.(); return; }
    if (button.hasAttribute('data-deck-exit')) {
      if (audioResetPending) {
        record('返回训练', { executed: false, message: '请等待音频恢复完成后再返回训练', from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, realModeSelected ? '手动控制' : '手动模拟', 'header');
        return;
      }
      onExit?.(); return;
    }
    if (button.hasAttribute('data-deck-back-boot')) {
      const from = DECK_PAGES[flow.state.page];
      if (demoTransportPending || flow.state.popup || soundcraft.isBusy() || soundcraft.isAdjusting()) {
        record('返回启动界面', { executed: false, message: '请先完成当前播放指令或关闭参数弹窗，再返回启动界面', from, to: from }, realModeSelected ? '手动控制' : '手动模拟', 'header');
        return;
      }
      if (soundcraft.isOpen()) soundcraft.close();
      if (soundcraft.isOpen()) return;
      flow.state.observing = false;
      navigation.reset();
      flow.navigate('boot');
      q('deckConfigPanel').classList.add('hidden');
      q('deckHistoryPanel').classList.add('hidden');
      render();
      record('返回启动界面', { executed: true, message: realModeSelected ? '已返回启动界面，SoundCraft 连接与播放保持不变' : '已返回启动界面，网页音频播放保持不变', from, to: DECK_PAGES.boot }, realModeSelected ? '手动控制' : '手动模拟', 'header');
      return;
    }
    if (button.hasAttribute('data-deck-audio-reset')) { void resetAudioFromToolbar(); return; }
    if (button.hasAttribute('data-deck-start-real') && !(realModeSelected && realReady())) { void startRealControlFromToolbar(); return; }
    if(button.hasAttribute('data-deck-start-demo')){completeSetup(true,true);return;}
    if(button.hasAttribute('data-deck-open-presets')) {
      if(flow.state.observing||flow.state.popup||demoTransportPending||soundcraft.isBusy()||soundcraft.isAdjusting()){record('音色预设',{executed:false,message:'请先完成当前操作或退出观察模式',from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]},'手动控制');return;}
      returnHome();command('下看');return;
    }
    if(button.hasAttribute('data-deck-refresh-overview')) {void refreshOverview();return;}
    if(button.hasAttribute('data-deck-refresh-waveforms')) {void refreshWaveforms(true);return;}
    if(button.hasAttribute('data-deck-real-playback')) {command('左看','手动控制');return;}
    if(button.hasAttribute('data-deck-real-song')) {command('下看','手动控制');return;}
    if(button.hasAttribute('data-deck-preset')) {command({select:'下看',save:'左看',apply:'右看'}[button.dataset.deckPreset],'手动控制');return;}
    if (button.hasAttribute('data-deck-soundcraft') || button.hasAttribute('data-deck-start-real')) {
      const region = button.closest('.mix-panel-header') ? 'header' : 'footer';
      if (button.hasAttribute('data-deck-start-real') && soundcraft.isOpen()) { soundcraft.close(); return; }
      if (demoTransportPending||flow.state.popup||Object.values(media).some(audio => audio.dataset.trackUrl && !audio.paused)) {
        record('连接诊断', { executed: false, message: '请先关闭调节弹窗并暂停本地音频，再打开连接诊断。', from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, '助手操作', region); return;
      }
      if (!soundcraft.isOpen()) {
        if (soundcraft.open() === false) {
          record('连接诊断', { executed: false, message: '请等待当前操作完成，再打开连接诊断。', from: '曲库与设置', to: '曲库与设置' }, '助手操作', region);
        } else {
          const hint = '连接诊断：在这里查看实际工程及 A/B 音轨绑定。';
          if (region === 'header') header.showFeedback(hint);
          else q('deckLastAction').textContent = hint;
        }
      }
      return;
    }
    if (button.hasAttribute('data-deck-real-volume')) { command('右看', '手动控制'); return; }
    if (button.hasAttribute('data-deck-real-seek')) { command('右看', '手动控制'); return; }
    if (button.hasAttribute('data-deck-real-tempo') || button.hasAttribute('data-deck-reset-tempo')) {
      if (flow.state.observing) { record('工程节拍', {executed:false,message:'观察模式中，请先恢复控制',from:DECK_PAGES[flow.state.page],to:DECK_PAGES[flow.state.page]}, '手动控制'); return; }
      void soundcraft.openFormalTempo('手动控制', '工程节拍', '', button.hasAttribute('data-deck-reset-tempo')); return;
    }
    if (button.hasAttribute('data-deck-read-rates')) { void refreshRates(); return; }
    if (button.hasAttribute('data-deck-read-effects')) {void refreshEffects();return;}
    if (button.hasAttribute('data-deck-full-loop') || button.hasAttribute('data-deck-cancel-loop')) {
      const enabled = button.hasAttribute('data-deck-full-loop');
      const action = enabled ? '设置全部音轨循环' : '取消全音轨循环';
      button.disabled = true; q('deckFullLoop').disabled = true; q('deckCancelLoop').disabled = true;
      q('deckLoopStatus').textContent = enabled ? '正在读取 SoundCraft 工程并设置固定循环…' : '正在关闭 SoundCraft 循环并解除固定范围…';
      void soundcraft[enabled ? 'enableFullLoop' : 'disableFullLoop']().then(loop => {
        const message = enabled ? `已选中全部 ${loop.trackIds.length} 条音轨；固定循环 0:00–${(loop.end / loop.sampleRate).toFixed(2)} 秒。真实控制播放路径：曲目与播放管理 → A+B → 播放／暂停。`
          : '已取消全音轨循环，并解除网页保存的固定范围；之后网页播放不会再自动恢复循环。独立变速循环同时解除并恢复 1×。未自动播放。';
        q('deckLoopStatus').textContent = message;
        record(action, { executed: true, message, from: '曲库与设置', to: '曲库与设置' }, '助手操作');
      }).catch(error => {
        const message = `${error.message}${error.mayHaveExecuted ? '；部分设置可能已生效，请核对后重新连接，未自动重发' : ''}`;
        q('deckLoopStatus').textContent = message;
        record(action, { executed: false, message, from: '曲库与设置', to: '曲库与设置' }, '助手操作');
      }).finally(() => { button.disabled = false; q('deckFullLoop').disabled = false; q('deckCancelLoop').disabled = false; });
      return;
    }
    for (const [attribute, id] of [['data-deck-settings', 'deckConfigPanel'], ['data-deck-history', 'deckHistoryPanel']]) {
      if (button.hasAttribute(attribute)) {
        const panel = q(id);
        const opening = panel.classList.contains('hidden');
        panel.classList.toggle('hidden', !opening);
        if (opening && id === 'deckConfigPanel') {
          panel.querySelector('[data-deck-settings]')?.focus();
          void songCatalog.read();
        }
        return;
      }
    }
    if (button.dataset.deckCommand) command(button.dataset.deckCommand);
    if (button.hasAttribute('data-deck-complete')) {
      const demo = button.dataset.deckComplete === 'demo';
      if (!demo) { renderEnvironment(); if (button.disabled) return; }
      completeSetup(demo);return;
    }
    if (button.hasAttribute('data-deck-reset')) {
      if(realModeSelected)return;
      mediaGeneration++;demoTransportPending=false;flow.cancelPopup();
      for (const a of Object.values(media)) a.pause();
      const library=flow.tracks;flow=new GazeDeckAdvancedDemo();flow.setTracks(library);navigation.reset();setControlScope('A');decision.lastFireT=-Infinity;
      record('重置流程', { executed: true, message: '已回到启动界面，眼动档案未改变', from: '原界面', to: DECK_PAGES.boot }, '助手操作'); render(); syncMedia({ seekDecks: ['A', 'B'] });
    }
  };
  root.oninput = e => {
    const p=flow.state.popup;if(!p)return;
    if(e.target.id==='deckPopupName'){flow.setPopupName(e.target.value);renderPopup();return;}
    if(e.target.id!=='deckRange'||p.mode==='confirm')return;
    flow.setPopupValue(Number(e.target.value));if(controller){controller.value=p.value;controller.pause(performance.now());}
    if(['volume','bpm'].includes(p.kind))syncMedia();
    renderPopup();
  };
  root.onchange = async e => {
    if(e.target.hasAttribute?.('data-deck-preset-scope')) {
      if(!soundcraft.isAdjusting()&&!soundcraft.isBusy()&&!flow.state.observing&&['A','B','AB'].includes(e.target.value)){setControlScope(e.target.value);render();}
      else e.target.value=presetScope;
      return;
    }
    if (e.target.hasAttribute?.('data-deck-effects-scope')) {
      if (!e.target.disabled && !soundcraft.isAdjusting() && !soundcraft.isBusy() && !flow.state.observing
        && !flow.state.popup && ['A','B','AB'].includes(e.target.value)) {
        setControlScope(e.target.value);render();
        if (realModeSelected) void refreshEffects();
      } else e.target.value=effectScope;
      return;
    }
    if (e.target.hasAttribute?.('data-deck-rate-scope')) {
      if (!soundcraft.isAdjusting() && !soundcraft.isBusy() && !flow.state.observing && ['A','B','AB'].includes(e.target.value)) { setControlScope(e.target.value); render(); }
      else e.target.value=rateScope;
      return;
    }
    if (e.target.hasAttribute?.('data-deck-source-bpm') || e.target.hasAttribute?.('data-deck-match-bpm')) {
      if (soundcraft.isAdjusting() || soundcraft.isBusy() || flow.state.observing) return;
      const value = Number(e.target.value), valid = Number.isFinite(value) && value > 0 && value <= 999;
      if (e.target.dataset.deckSourceBpm === 'A' || e.target.dataset.deckSourceBpm === 'B') {
        const deck = e.target.dataset.deckSourceBpm;
        sourceBpm[deck] = valid ? value : null;
        try {saveSongReference(realSession.snapshot?.projectPath,currentSong(deck),{bpm:sourceBpm[deck]});}
        catch { /* Keep this session's reference when storage is unavailable. */ }
      }
      else matchBpm = valid ? value : null;
      renderRealReadouts(); return;
    }
    const binding = e.target.dataset.deckBinding;
    if (binding) {
      const value = e.target.value;
      for (const key of DECK_GESTURES) if (key !== binding && value && mapping[key] === value) mapping[key] = '';
      mapping[binding] = value; renderBindings(); renderEnvironment(); return;
    }
    if (e.target.hasAttribute('data-deck-bpm') && !flow.state.observing) {
      if (realModeSelected||demoTransportPending) return;
      const index = Number(e.target.dataset.deckBpm), value = Number(e.target.value);
      if(flow.setTrackBpm(index,value))syncMedia();
      render(); return;
    }
    if (e.target.id !== 'deckFiles') return;
    if (realModeSelected) return;
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    if (flow.state.popup||flow.state.observing||demoTransportPending) { record('导入音频', { executed: false, message: '请先完成当前操作或退出观察模式，再替换曲目', from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, '助手操作'); return; }
    mediaGeneration++;const ticket=++libraryGeneration;
    libraryAnalysis?.abort();libraryAnalysis=new AbortController();
    const signal=libraryAnalysis.signal;
    const old = flow.tracks;
    for (const a of Object.values(media)) { a.pause(); a.removeAttribute('src'); a.dataset.trackUrl = ''; a.load(); }
    const imported=files.slice(0,5);
    flow.setTracks(imported.map(file=>({name:file.name,url:URL.createObjectURL(file),duration:240,durationKnown:false,bpm:120,bpmKnown:false,key:'—',demo:false,waveformPending:true})));
    for (const t of old) if (t.url) URL.revokeObjectURL(t.url);
    record('导入音频', { executed: true, message: `已载入 ${flow.tracks.length} 首${files.length > 5 ? '（超出 5 首的未添加）' : ''}，请填写原始 BPM；未分析调性`, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, '助手操作'); syncMedia(); render();
    const refreshLibrary = () => {
      if(active && !realModeSelected && ['home','tracks'].includes(flow.state.page)){
        if(flow.state.popup?.kind === 'track') renderPopup();
        else if(!flow.state.popup) render();
      }
    };
    imported.forEach((file,index)=>{
      const track=flow.tracks[index];
      const onDuration = duration => {
        if(ticket!==libraryGeneration || signal.aborted || track.durationKnown) return;
        track.duration=duration;track.durationKnown=true;
        refreshLibrary();
      };
      void readLocalWaveform(file,{signal,onDuration}).then(waveform=>{
        if(ticket!==libraryGeneration||signal.aborted)return;
        track.waveform=waveform;
      }).catch(()=>{}).finally(()=>{
        if(ticket!==libraryGeneration||signal.aborted)return;
        track.waveformPending=false;
        refreshLibrary();
      });
    });
  };
  root.addEventListener('keydown', e => {
    const zone=e.target.closest?.('[data-mix-command]');
    if(zone&&['Enter',' '].includes(e.key)&&zone.getAttribute('aria-disabled')!=='true'){
      e.preventDefault();command(zone.dataset.deckCommand);return;
    }
    // The console remains usable while the non-modal slider is open.
    if(!flow.state.popup)return;
    if (e.key === 'Escape') { e.preventDefault(); command('双眨'); }
    if (e.key === 'Enter' && ['deckRange','deckPopupName'].includes(e.target.id)) { e.preventDefault(); command('下看'); }
  });
  // Network polling and slower status updates are separate from playback painting.
  setInterval(() => {
    if (!active) return;
    if (soundcraft.hasSession()) soundcraft.tick();
    if (soundcraft.isOpen()) { renderEnvironment(); return; }
    if (realModeSelected) {
      if(['home','tracks'].includes(flow.state.page)&&performance.now()-lastWaveformRead>=10000)void refreshWaveforms();
      if (tracksView) updateTracksReadouts();
      if (presetsView) updatePresetsReadouts();
      if (soundView) updateSoundReadouts();
      if (speedView) updateSpeedReadouts();
      if (eqView) updateEqReadouts();
      if (fxView) updateFxReadouts();
      if (flow.state.page === 'presets' && performance.now()-lastPresetsRead>=5000) void refreshPresetTones();
      refreshSoundEffects();
      renderEnvironment();return;
    }
    updateSvgReadouts();
    renderEnvironment();
    if (flow.state.popup && !flow.state.observing && performance.now() - popupOpenedAt > 60000) {
      // Never silently commit an abandoned popup.
      flow.cancelPopup();syncMedia();record('弹窗超时', { executed: false, message: '已放弃未保存的调节', from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, '系统'); render();
    }
    if (controller && performance.now() - lastFrame > 700) { controller.pause(performance.now()); renderPopup('lost'); }
  }, 250);
  root.ownerDocument?.addEventListener('visibilitychange', schedulePlaybackFrame);
  compactHome?.addEventListener?.('change', () => { if (['home','tracks','presets'].includes(flow.state.page)) render(); });
  renderBindings(); render();
  return {
    isAdjusting: () => !!flow.state.popup || soundcraft.isAdjusting(),
    canPredictEarly: t => active && !header.isReading()
      && t - decision.lastFireT >= environment().engineSettings.refractoryMs,
    setQuickBindings(enabled) {
      if (enabled && !personalMappingBeforeQuick) {
        personalMappingBeforeQuick = { ...mapping };
        mapping = Object.fromEntries(DECK_GESTURES.map(g => [g, g]));
      } else if (!enabled && personalMappingBeforeQuick) {
        mapping = personalMappingBeforeQuick;
        personalMappingBeforeQuick = null;
      }
    },
    setActive(value) {
      if (active === value) return;
      inputRevision++;
      header.dismiss();
      header.showFeedback('');
      presetsReadGeneration++;presetsReading=false;
      ringEye.clear(); neutralPrimed = false;
      const wasReal=realModeSelected;
      let resumed = false;
      if (value) {
        // The tab can wake before a throttled expiry timer runs.
        if (connectionHoldDeadline && performance.now() >= connectionHoldDeadline) expireConnectionHold();
        resumed = connectionHoldDeadline > performance.now()
          && soundcraft.getSession().formalEnabled && soundcraft.getSession().connected;
        clearConnectionHold();
        if (!resumed && !connectionExpiredWhileAway) soundcraft.close(true);
      } else {
        songCatalog.stop();
        const retain = realModeSelected && soundcraft.getSession().formalEnabled && soundcraft.getSession().connected;
        soundcraft.close(true, retain);
        if (retain) holdConnection();
        else { clearConnectionHold(); realModeSelected = false; }
      }
      flow.cancelPopup();flow.state.observing=false;
      if(wasReal)flow.navigate('home');
      navigation.reset();setControlScope('A');
      capturePlaybackPositions();if(!demoTransportPending)syncMedia();
      if (!value) stopPlaybackFrames();
      onActive?.(value);
      active = value; flow.state.popup = null; controller = null; popupOwner = null; decision.lastFireT = -Infinity;
      q('deckConfigPanel').classList.toggle('hidden', true); q('deckHistoryPanel').classList.toggle('hidden', true);
      q('deckSuccessGlow').classList.toggle('is-pulsing', false); feedbackZone = 'center'; lastGlowAt = -Infinity;
      // Leaving/re-entering a page is navigation, not a transport command.
      renderBindings(); render();
      if (resumed) soundcraft.resumeFormal();
      if (value && connectionExpiredWhileAway) {
        header.showFeedback('离开面板已满一分钟，真实控制已断开。点击「重试连接」可重新绑定音轨。');
        connectionExpiredWhileAway = false;
      }
    },
    resetForUser() {
      header.dismiss();
      header.showFeedback('');
      lastPresetOperation=null;presetOperations.clear();presetsReadGeneration++;presetsReading=false;presetsReadError='';lastPresetsRead=-Infinity;
      ringEye.clear(); neutralPrimed = false;
      mediaGeneration++;demoTransportPending=false;flow.cancelPopup();
      songCatalog.stop();
      clearConnectionHold();
      connectionExpiredWhileAway = false;
      soundcraft.close(true);
      realModeSelected = false;
      for (const a of Object.values(media)) { a.pause(); a.removeAttribute('src'); a.dataset.trackUrl = ''; a.load(); }
      const library=flow.tracks;flow=new GazeDeckAdvancedDemo();flow.setTracks(library);navigation.reset();setControlScope('A');events.length=0;
      mapping = Object.fromEntries(DECK_GESTURES.map(g => [g, g])); decision.lastFireT = -Infinity;
      personalMappingBeforeQuick = null;
      q('deckEvents').replaceChildren(); q('deckLastAction').textContent = '用户已切换，控制流程已重置，曲目保留。'; renderBindings(); render();
    },
    prediction(p, t) {
      if (!active || header.isReading()) return;
      const e = environment();
      Object.assign(decision.settings, e.engineSettings);
      const inverse = Object.fromEntries(Object.entries(mapping).filter(([, label]) => label).map(([command, label]) => [label, command]));
      const useGuess = e.useClosestGuess === true && p.label === UNKNOWN_LABEL
        && typeof p.guess === 'string' && p.guess.length > 0 && p.guess !== UNKNOWN_LABEL;
      // Opt in only at the DJ boundary; preserve the classifier's original result for evaluation.
      const candidate = useGuess ? { ...p, label: p.guess } : p;
      const description = p.label === UNKNOWN_LABEL && p.guess ? `未知（最像「${p.guess}」）` : p.label;
      const d = decision.decide(candidate, inverse, t);
      if (d.fired) command(d.action, '眼动识别', useGuess ? `${description}，按最像动作处理；` : '');
      else record(description, { executed: false, message: d.reason, from: DECK_PAGES[flow.state.page], to: DECK_PAGES[flow.state.page] }, '眼动识别');
    },
    frame(raw, t) {
      if (active && header.isReading()) {
        if (soundcraft.isAdjusting()) soundcraft.frame(null, t);
        controller?.pause(t);
        return;
      }
      if (active && (instrument || tracksView || (presetsView || soundView || speedView || eqView || fxView) && !compactHome?.matches) && !flow.state.popup && !flow.state.observing && !soundcraft.isOpen() && !realControlStarting) {
        if (!raw || !q('deckBlueFeedback').checked) {
          ringEye.track(null, 0, 0, 'camera');
        } else {
          const blink = Math.max(raw[featureIndex.eyeBlinkLeft] || 0, raw[featureIndex.eyeBlinkRight] || 0);
          if (blink < 0.58) {
            const bsX = ((raw[featureIndex.eyeLookInLeft] + raw[featureIndex.eyeLookOutRight]) - (raw[featureIndex.eyeLookOutLeft] + raw[featureIndex.eyeLookInRight])) * 0.85;
            const bsY = ((raw[featureIndex.eyeLookDownLeft] + raw[featureIndex.eyeLookDownRight]) - (raw[featureIndex.eyeLookUpLeft] + raw[featureIndex.eyeLookUpRight])) * 0.95;
            const ix = (Number(raw[featureIndex.irisXA]) + Number(raw[featureIndex.irisXB])) / 2 - 0.35 * Number(raw[featureIndex.headYaw] || 0);
            const iy = (Number(raw[featureIndex.irisYA]) + Number(raw[featureIndex.irisYB])) / 2 - 0.25 * Number(raw[featureIndex.headPitch] || 0);
            if (Number.isFinite(ix) && Number.isFinite(iy)) {
              if (!neutralPrimed) { neutralIrisX = ix; neutralIrisY = iy; neutralPrimed = true; }
              else if (Math.hypot(bsX, bsY) < 0.14) {
                neutralIrisX += 0.04 * (ix - neutralIrisX);
                neutralIrisY += 0.04 * (iy - neutralIrisY);
              }
            }
            const cal = environment().calibration;
            const irisX = cal && Number.isFinite(ix)
              ? ((ix - cal.center) * cal.direction) / Math.max(0.025, cal.leftSpan) * 0.58
              : Number.isFinite(ix) ? -(ix - neutralIrisX) * 4.2 : 0;
            const irisY = Number.isFinite(iy) ? (iy - neutralIrisY) * 4.5 : 0;
            ringEye.track(tracksView || presetsView || soundView || speedView || eqView || fxView ? 'inner' : navigation.state.stage, bsX * 0.65 + irisX * 0.55, bsY * 0.68 + irisY * 0.52, 'camera');
          }
        }
      }
      if (active && soundcraft.hasSession()) soundcraft.frame(raw, t);
      if (soundcraft.isOpen() || soundcraft.isAdjusting() || realModeSelected) return;
      if (!active || !controller || !flow.state.popup) return;
      if (!raw || flow.state.observing) { controller.pause(t); renderPopup(raw ? '' : 'lost'); return; }
      lastFrame = performance.now();
      const popup=flow.state.popup,prior=popup.value,snapshot=controller.updateFrame(raw,t);flow.setPopupValue(snapshot.value);
      if(popup.value!==prior&&['volume','bpm'].includes(popup.kind))syncMedia();
      const moving = Math.abs(snapshot.delta) > 0 && ['left', 'right'].includes(snapshot.zone);
      if (moving && feedbackZone !== snapshot.zone) pulseSuccess(snapshot.zone === 'left' ? '左看' : '右看');
      feedbackZone = snapshot.zone;
      if (t - lastRender > 80) { lastRender = t; renderPopup(snapshot.zone); }
    },
  };
}
