import { REST_LABEL } from './classifier.js';
import { digits } from './gazemix-lcd-readout.js';

const byId = id => document.getElementById(id);
const gestures = {
  左看: ['left', '向左看', '保持头部稳定，眼睛向左看一次。'],
  右看: ['right', '向右看', '保持头部稳定，眼睛向右看一次。'],
  上看: ['up', '向上看', '保持头部稳定，眼睛向上看一次。'],
  下看: ['down', '向下看', '保持头部稳定，眼睛向下看一次。'],
  长眨: ['blink', '长眨', '闭眼稍作停留，然后睁开。'],
  双眨: ['double', '双眨', '连续眨眼两次。'],
  自然: ['eye', '自然', '按平时的方式眨眼和扫视。'],
};

export function gestureIcon(label) { return gestures[label]?.[0] || 'eye'; }
export function gestureGuide(label) { return gestures[label]?.[2] || '按提示完成一次动作。'; }

// A tab change moves the original video, canvas and inputs together. Keep an
// insertion point for each control so full-screen calibration and testing reuse it.
function mountable(node) {
  const anchor = document.createComment('workbench control');
  node.before(anchor);
  return (slot = null) => {
    const parent = slot || anchor.parentNode;
    if (node.parentNode === parent) return;
    const next = slot ? null : anchor.nextSibling;
    if (parent.moveBefore && node.isConnected && parent.isConnected) parent.moveBefore(node, next);
    else parent.insertBefore(node, next);
  };
}

export class TrainingWorkbench {
  constructor({ record }) {
    this.step = 'rest';
    this.stage = document.querySelector('.left > .stage');
    this.video = byId('video');
    this.mountStage = mountable(this.stage);
    this.mountCamera = mountable(document.querySelector('.camera-row'));
    this.mountFps = mountable(byId('fpsPill'));
    this.mountMeter = mountable(document.querySelector('.meter-block'));
    this.mountSegment = mountable(byId('segState'));
    this.mountFeatures = mountable(byId('featureBars'));
    this.mountLog = mountable(byId('log'));
    this.mountHint = mountable(byId('captureGestureHint'));
    this.mountCancel = mountable(byId('captureStop'));
    this.train = byId('tab-train');
    this.train.querySelectorAll('[data-wb-step]').forEach(b => b.onclick = () => this.select(b.dataset.wbStep));
    document.querySelectorAll('[data-wb-start]').forEach(b => b.onclick = () => byId('startCamera').click());
    this.recordButton = this.train.querySelector('[data-wb-action="record"]');
    this.recordButton.onclick = () => record(byId('wbGesture').value);
    this.train.querySelector('[data-wb-action="panel"]').onclick = () => document.querySelector('[data-tab="gazedeck"]').click();
    byId('wbGesture').onchange = () => this.showRecordingPlan();
    byId('wbNext').onclick = () => {
      const picker = byId('wbGesture');
      // Prefer missing classes, without starting a capture until the user is ready.
      const labels = Array.from(picker.options, option => option.value);
      const next = labels.slice(picker.selectedIndex + 1).concat(labels.slice(0, picker.selectedIndex));
      picker.value = next.find(label => !this.counts[label]) || next[0];
      this.showRecordingPlan();
      this.recordButton.focus({ preventScroll: true });
    };
    for (const event of ['playing','loadeddata','emptied','pause','ended']) {
      this.video.addEventListener(event, () => this.cameraState());
    }
  }

  cameraState() {
    const track = this.video.srcObject?.getVideoTracks().find(t => t.readyState === 'live' && !t.muted);
    const filePlaying = this.video.getAttribute('src') && !this.video.paused && !this.video.ended;
    const live = !!track || filePlaying;
    document.body.classList.toggle('wb-has-video', live && this.video.readyState >= 2);
    const label = track?.label || (filePlaying ? byId('videoFile').files[0]?.name || '' : '');
    for (const name of document.querySelectorAll('[data-wb-device]')) {
      name.textContent = label;
      name.title = label;
    }
  }

  setSurface(tab, fullscreen = false, recording = false, testCapture = false) {
    const tabId = !fullscreen && tab !== 'gazedeck' ? tab : '';
    const key = testCapture ? 'trial' : tabId + (recording ? '-recording' : '');
    if (this.surface === key) return;
    this.surface = key;
    const cameraTab = tabId === 'train' || tabId === 'quick';
    const root = testCapture ? byId('wbTestCapture') : cameraTab ? byId('tab-' + tabId) : null;
    const slot = name => root ? root.querySelector('[data-wb-slot="' + name + '"]') : null;
    const wasPlaying = !this.video.paused;
    this.mountStage(testCapture ? byId('wbTestCameraSlot') : cameraTab ? byId(tabId + 'CameraSlot') : null);
    this.mountCamera(cameraTab ? byId(tabId + 'CameraControls') : tabId ? byId('panelCameraControls') : null);
    this.mountFps(slot('fps'));
    this.mountMeter(slot('meter'));
    this.mountSegment(slot('segment'));
    this.mountLog(slot('log'));
    this.mountFeatures(slot('features'));
    this.mountHint(testCapture ? byId('wbCaptureHint') : recording ? byId('wbCueSlot') : null);
    this.mountCancel(recording ? byId('wbCancelSlot') : null);
    document.body.classList.toggle('bench-view', !!tabId);
    document.body.classList.toggle('wb-recording', recording);
    document.querySelectorAll('.wb-device[open]').forEach(d => d.open = false);
    byId('wbLiveTask').hidden = !recording;
    byId('wbRecState').hidden = !recording;
    byId('wbIdleTasks').hidden = recording;
    byId('wbTaskHeading').textContent = recording ? '当前录制' : '当前步骤';
    if (wasPlaying && this.video.paused) this.video.play().catch(() => {});
    this.cameraState();
    if (tabId) window.scrollTo({top: 0, behavior: 'instant'});
  }

  select(step) {
    this.step = step;
    const steps = this.train.querySelectorAll('[data-wb-step]');
    steps.forEach((b,i) => {
      b.setAttribute('aria-pressed', String(b.dataset.wbStep === step));
      if (b.dataset.wbStep === step) byId('wbStepNumber').textContent = (i+1)+' / '+steps.length;
    });
    this.train.querySelectorAll('[data-wb-task]').forEach(p => p.hidden = p.dataset.wbTask !== step);
  }

  updateTraining({ profile, history, counts, total, baseline, slider, adapted, result }) {
    const environment = history.findIndex(b => b.id === profile.activeBaselineId);
    byId('wbEnvironment').textContent = environment < 0 ? '—' : String(environment + 1);
    byId('wbSampleCount').textContent = total;
    byId('wbStep-rest').textContent = baseline ? '已完成' : '待校准';
    byId('wbStep-directions').textContent = baseline && profile.eyeCalibration?.baselineId === profile.activeBaselineId ? '已完成' : '可选';
    const covered = profile.gestures.filter(label => counts[label]).length;
    byId('wbStep-samples').textContent = `${covered}/${profile.gestures.length} 类`;
    byId('wbStep-slider').textContent = slider ? '已完成' : '待校准';
    byId('wbOn').textContent = profile.settings.segmenter.onThreshold;
    byId('wbOff').textContent = profile.settings.segmenter.offThreshold;
    byId('onMark').style.left = profile.settings.segmenter.onThreshold / 8 * 100 + '%';
    byId('offMark').style.left = profile.settings.segmenter.offThreshold / 8 * 100 + '%';
    const selection = profile.id + '/' + (profile.activeBaselineId || '');
    const picker = byId('wbGesture');
    const previous = this.selection === selection ? picker.value : null;
    picker.replaceChildren(...profile.gestures.map(label =>
      new Option(`${label} · ${counts[label] || 0}`, label)));
    picker.value = profile.gestures.includes(previous) ? previous :
      (profile.gestures.find(label => !counts[label]) || profile.gestures[0] || '');
    if (this.selection !== selection) {
      this.selection = selection;
      this.select(baseline ? 'samples' : 'rest');
    } else this.select(this.step);

    this.hasBaseline = !!baseline;
    this.counts = counts;
    this.repeats = profile.settings.repeats;
    this.recordButton.disabled = !baseline || !picker.value || adapted;
    this.showRecordingPlan(result);
    byId('wbLightingNotice').hidden = !adapted;
    byId('wbLightTip').hidden = adapted || !total || !!profile.pendingBaselineId;
    byId('calibrate').disabled = adapted;
    byId('calibrate').textContent = baseline ? '重新静息校准' : '开始静息校准';
    byId('calibrateGaze').disabled = !baseline || adapted;
    byId('calibrateSlider').disabled = !baseline || adapted;
    byId('calibrateSlider').textContent = slider ? '重新校准滑块' : '录制滑块左右标尺';
    byId('tryGazeSlider').disabled = !slider;
    byId('wbPendingButton').hidden = !profile.pendingBaselineId;
    if (profile.pendingBaselineId && this.pendingEnvironment !== profile.pendingBaselineId) this.select('rest');
    this.pendingEnvironment = profile.pendingBaselineId;
    if (!baseline) this.activity(null);
  }

  showRecordingPlan(result) {
    const picker = byId('wbGesture');
    const label = picker.value;
    const natural = label === REST_LABEL;
    const count = this.counts[label] || 0;
    const finished = result?.label === label;
    byId('wbRecordPlan').hidden = finished;
    byId('wbSampleResult').hidden = !finished;
    byId('wbRecordGuide').textContent = !this.hasBaseline ? '请先完成静息校准' : natural
      ? '自然眨眼和扫视，帮助减少误触。'
      : '先看中央，倒数后做一次动作，再看回中央。';
    byId('wbRecordTarget').hidden = !this.hasBaseline || natural;
    if (finished) {
      byId('wbResultTitle').textContent = !result.saved ? '未能保存，请检查存储空间'
        : !result.added ? '未采集到动作，请重试'
        : !natural && result.added < this.repeats ? '部分完成，可继续补录' : '本轮录制完成';
      byId('wbAdded').textContent = '+' + result.added;
      byId('wbCumulative').textContent = count;
    }
    const offerNext = finished && result.saved && result.added > 0 && picker.options.length > 1;
    byId('wbNext').hidden = !offerNext;
    this.recordButton.classList.toggle('primary', !offerNext);
    this.recordButton.textContent = finished && result.added ? '继续录制'
      : natural ? '录制 20 秒' : `录制 ${this.repeats} 次`;
    byId('wbUndo').hidden = !count || (finished && !result.added);
  }

  activity(value) {
    const raw = value == null ? '—' : value.toFixed(1);
    digits(byId('wbActivityDigits'),raw,48,2,'var(--wb-amber)',.96);
  }

  recording(label, current, target, collected) {
    this.select('samples');
    byId('wbStep-samples').textContent = '录制中';
    const [icon, name, guide] = gestures[label] || ['eye',label,'按提示完成一次动作。'];
    byId('wbLiveGesture').textContent = name;
    byId('wbGestureGuide').textContent = guide;
    byId('wbLiveTask').querySelector('use').setAttribute('href','assets/gazemix/workbench-icons.svg#i-'+icon);
    byId('wbTrial').textContent = label === REST_LABEL ? '0 / 20 s' : current + ' / ' + target;
    byId('wbTrialBar').max = target; byId('wbTrialBar').value = current - 1;
    byId('wbTrialBar').style.setProperty('--wb-ticks', target);
    byId('wbCollected').textContent = collected;
  }
}
