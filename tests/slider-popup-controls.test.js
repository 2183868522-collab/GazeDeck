// Execute the training slider's actual handlers against DOM-free doubles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { SLIDER_GESTURES } from '../src/gaze-slider.js';

const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
function sourceFunction(name) {
  const start = app.indexOf(`function ${name}(`);
  const end = app.indexOf('\nfunction ', start + 1);
  assert.ok(start >= 0 && end > start);
  return app.slice(start, end);
}
function setup() {
  const elements = new Map();
  const controller = { value: 20, pause() {} };
  const session = { controller, initialValue: 70, lastCommandT: -Infinity };
  const profile = {
    music: { volume: 70 },
    settings: { engine: { minMargin: .2, refractoryMs: 700 } },
    gazeSlider: { settings: { timeoutMs: 20000, confirmGesture: '长眨', cancelGesture: '上看' } },
  };
  const context = vm.createContext({
    gazeSliderSession: session, SLIDER_GESTURES, profile,
    classifier: { labels: () => ['上看', '下看'], predict: seg => seg },
    segmenter: { reset() {} }, mode: 'gaze-slider',
    performance: { now: () => 1000 }, setTimeout: () => 1, clearTimeout() {},
    renderGazeSlider() {},
    log() {}, persist() {}, setCaptureWorkspace() {}, setStatus() {},
    document: { body: { classList: { remove() {} } } },
    REST_LABEL: '自然', UNKNOWN_LABEL: '未知',
    $: id => { if (!elements.has(id)) elements.set(id, { textContent: '', classList: { add() {}, remove() {} } }); return elements.get(id); },
  });
  vm.runInContext(['armGazeSliderTimeout', 'restoreGazeSlider', 'handleGazeSliderSegment', 'finishGazeSlider'].map(sourceFunction).join('\n'), context);
  return { context, session, controller, profile };
}

test('training volume slider restores on up and saves and closes on down', () => {
  const h = setup();
  h.context.handleGazeSliderSegment({ frames: { label: '上看', margin: 1 } }, 1000);
  assert.equal(h.controller.value, 70);
  assert.equal(h.context.gazeSliderSession, h.session);
  assert.equal(h.context.mode, 'gaze-slider');
  assert.equal(h.profile.music.volume, 70);
  h.controller.value = 40;
  h.context.handleGazeSliderSegment({ frames: { label: '下看', margin: 1 } }, 2000);
  assert.equal(h.context.gazeSliderSession, null);
  assert.equal(h.context.mode, 'idle');
  assert.equal(h.profile.music.volume, 40);
});

test('old long-blink confirm mapping cannot bypass the new scheme and low confidence does not execute', () => {
  const h = setup();
  h.context.handleGazeSliderSegment({ frames: { label: '长眨', margin: 1 } }, 1000);
  h.context.handleGazeSliderSegment({ frames: { label: '下看', margin: .1 } }, 2000);
  assert.equal(h.context.gazeSliderSession, h.session); assert.equal(h.profile.music.volume, 70);
  h.context.handleGazeSliderSegment({ frames: { label: '上看', margin: 1 } }, 3000);
  h.context.handleGazeSliderSegment({ frames: { label: '下看', margin: 1 } }, 3100);
  assert.equal(h.context.gazeSliderSession, h.session, 'refractory period blocks an immediate second command');
});
