import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLightingAdaptation, lightingAdaptationMatches, sessionRecognitionBaseline, lightingCorrectedFrame } from '../src/lighting-adaptation.js';
import { computeBaseline, normalise } from '../src/baseline.js';
import { BLENDSHAPE_CHANNELS, NUM_FEATURES } from '../src/features.js';
import { Segmenter, activityOf } from '../src/segmenter.js';
import { GestureClassifier } from '../src/classifier.js';
import { defaultProfile, addBaseline, createRawSample, materialiseSample } from '../src/profile.js';
import { buildGazeCalibration, gazeSignal, normaliseGazePosition } from '../src/gaze-slider.js';
import { mulberry32, restStream, makeStream, GESTURES } from './synthetic.js';

const reference = () => ({ ...computeBaseline(restStream(mulberry32(14), 5000).map(item => item.frame), BLENDSHAPE_CHANNELS.length), id: 'training' });
const shiftFrame = (frame, offset) => Float32Array.from(frame, (value, j) => value + offset[j]);
const capture = (baseline, offset = baseline.std.map(value => value * 4)) => ({
  entries: restStream(mulberry32(27), 5000).map(({ frame, t }) => ({ values: Array.from(shiftFrame(frame, offset)), timestampMs: t })),
  options: { profileId: 'personal', startedAt: 0, finishedAt: 5000 }, offset,
});
function segments(stream, baseline) {
  const segmenter = new Segmenter(), result = [];
  for (const { frame, t } of stream) {
    const segment = segmenter.push({ raw: frame, normalized: normalise(frame, baseline), timestampMs: t });
    if (segment) result.push(segment);
  }
  return result;
}

test('temporary adaptation preserves the complete profile, sample materialization, reference scale and gains', () => {
  const profile = defaultProfile();
  const baseline = addBaseline(profile, reference());
  profile.eyeCalibration = { baselineId: baseline.id, applied: true, gains: { irisXA: 1.3, irisXB: 1.3 } };
  const segment = segments(makeStream(GESTURES['左看'](mulberry32(4)), mulberry32(5)), baseline)[0];
  profile.samples.push(createRawSample(profile, '左看', segment));
  const before = JSON.stringify(profile), sampleBefore = materialiseSample(profile, profile.samples[0]);
  const { entries, options } = capture(baseline);
  const adaptation = buildLightingAdaptation(baseline, entries, { ...options, profileId: profile.id });
  const live = sessionRecognitionBaseline(baseline, adaptation);
  assert.equal(live.id, baseline.id);
  assert.deepEqual(live.std, baseline.std);
  assert.notDeepEqual(live.mean, baseline.mean);
  assert.equal(JSON.stringify(profile), before);
  assert.deepEqual(materialiseSample(profile, profile.samples[0]), sampleBefore);
  const restored = sessionRecognitionBaseline(baseline);
  assert.deepEqual(restored, baseline);
  assert.notEqual(restored.mean, baseline.mean);
});

test('the existing segmenter and classifier recognize offset gestures with the original templates', () => {
  const baseline = reference(), samples = [];
  for (const [label, script] of Object.entries(GESTURES)) {
    for (let n = 0; n < 6; n++) {
      const rng = mulberry32(100 + n * 17);
      const segment = segments(makeStream(script(rng), rng), baseline)[0];
      assert.ok(segment, `training segment for ${label}`);
      samples.push({ label, frames: segment.frames, durationMs: segment.durationMs });
    }
  }
  const model = new GestureClassifier(); model.fit(samples);
  const originalTemplates = JSON.stringify(model.examples);
  const { entries, options, offset } = capture(baseline);
  const adapted = sessionRecognitionBaseline(baseline, buildLightingAdaptation(baseline, entries, options));
  const shiftedRest = entries[0].values;
  assert.ok(activityOf(normalise(shiftedRest, baseline)) > 2.5, 'offset produces false activity before correction');
  assert.ok(activityOf(normalise(shiftedRest, adapted)) < 1, 'corrected resting activity is below the segmentation threshold');
  for (const [label, script] of Object.entries(GESTURES)) {
    const rng = mulberry32(874);
    const stream = makeStream(script(rng), rng).map(item => ({ ...item, frame: shiftFrame(item.frame, offset) }));
    const result = segments(stream, adapted);
    assert.equal(result.length, 1, `one offset ${label} segment`);
    assert.equal(model.predict(result[0].frames, result[0].durationMs).label, label);
  }
  assert.equal(JSON.stringify(model.examples), originalTemplates, 'no fitting or template updates during adaptation');
});

test('natural blinks do not pull the temporary resting centre towards closed eyes', () => {
  const baseline = reference(), { entries, options, offset } = capture(baseline);
  for (let i = 45; i < 51; i++) { entries[i].values[0] = 0.95; entries[i].values[1] = 0.95; }
  const adaptation = buildLightingAdaptation(baseline, entries, options);
  assert.ok(Math.abs(adaptation.mean[0] - baseline.mean[0] - offset[0]) < 0.01);
});

test('missing, sparse, non-finite or interrupted captures are rejected without changing the baseline', () => {
  const baseline = reference(), before = JSON.stringify(baseline);
  const { entries, options } = capture(baseline);
  assert.throws(() => buildLightingAdaptation(baseline, [], options), /有效人脸/);
  assert.throws(() => buildLightingAdaptation(baseline, entries.slice(0, 20), options), /有效人脸/);
  assert.throws(() => buildLightingAdaptation(baseline, entries.filter(e => e.timestampMs < 1500 || e.timestampMs > 2500), options), /画面中断/);
  assert.throws(() => buildLightingAdaptation(baseline, entries.slice(0, 100), options), /画面中断/);
  assert.throws(() => buildLightingAdaptation(baseline, entries.map(e => ({ ...e, values: new Array(NUM_FEATURES).fill(NaN) })), options), /有效人脸/);
  assert.throws(() => buildLightingAdaptation(baseline, entries, { ...options, finishedAt: 2500 }), /采集时间/);
  assert.equal(JSON.stringify(baseline), before);
});

test('a moving or drifting capture is rejected, leaving an earlier accepted adaptation usable', () => {
  const baseline = reference(), { entries, options } = capture(baseline);
  const accepted = buildLightingAdaptation(baseline, entries, options), before = JSON.stringify(accepted);
  const moving = entries.map((e, i) => ({ ...e, values: e.values.map((value, j) => value + baseline.std[j] * (i % 2 ? 5 : -5)) }));
  assert.throws(() => buildLightingAdaptation(baseline, moving, options), /不稳定/);
  const drifting = entries.map((e, i) => ({ ...e, values: e.values.map((value, j) => value + baseline.std[j] * i / entries.length * 8) }));
  assert.throws(() => buildLightingAdaptation(baseline, drifting, options), /不稳定/);
  assert.equal(JSON.stringify(accepted), before);
  assert.equal(lightingAdaptationMatches(accepted, 'personal', baseline), true);
});

test('adaptation cannot be reused for a different user, environment or overwritten baseline', () => {
  const baseline = reference(), { entries, options } = capture(baseline);
  const adaptation = buildLightingAdaptation(baseline, entries, options);
  assert.equal(lightingAdaptationMatches(adaptation, 'personal', baseline), true);
  assert.equal(lightingAdaptationMatches(adaptation, 'another-user', baseline), false);
  assert.equal(lightingAdaptationMatches(adaptation, 'personal', { ...baseline, id: 'another-environment' }), false);
  assert.equal(lightingAdaptationMatches(adaptation, 'personal', { ...baseline, mean: baseline.mean.map(v => v + 0.1) }), false);
  assert.equal(lightingAdaptationMatches(adaptation, 'personal', null), false);
});

test('slider input uses the same translation, preserving centre and left/right calibration spans', () => {
  const baseline = reference(), { entries, options, offset } = capture(baseline);
  const adaptation = buildLightingAdaptation(baseline, entries, options);
  const center = gazeSignal(baseline.mean);
  const calibration = buildGazeCalibration({ left: [center - 0.12], center: [center], right: [center + 0.12] });
  const before = JSON.stringify(calibration);
  const shifted = shiftFrame(baseline.mean, offset), original = Array.from(shifted);
  const corrected = lightingCorrectedFrame(shifted, adaptation);
  assert.ok(Math.abs(normaliseGazePosition(gazeSignal(corrected), calibration)) < 0.03);
  assert.deepEqual(Array.from(shifted), original, 'camera frame is not mutated');
  assert.equal(JSON.stringify(calibration), before);
  assert.equal(lightingCorrectedFrame(null, adaptation), null);
  assert.equal(lightingCorrectedFrame(shifted, null), shifted);
});
