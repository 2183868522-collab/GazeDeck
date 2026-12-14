import { FEATURE_NAMES, NUM_FEATURES } from './features.js';

// A session-only translation into the original training coordinate system.
// Neither the training baseline, its scale, nor any recorded sample is changed.
export const LIGHTING_CAPTURE_MS = 5000;
const MIN_FRAMES = 60;
const MAX_GAP_MS = 600;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const finiteVector = values => values?.length === NUM_FEATURES && Array.from(values).every(Number.isFinite);
const centreOf = frames => Array.from({ length: NUM_FEATURES }, (_, j) => median(frames.map(frame => frame[j])));
const rms = values => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);

export function buildLightingAdaptation(reference, entries, { profileId, startedAt, finishedAt, createdAt = Date.now() } = {}) {
  if (!reference?.id || !finiteVector(reference.mean) || !finiteVector(reference.std)
      || reference.std.some(value => value <= 0)) throw new Error('请先选择有样本的有效训练环境');
  if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || finishedAt - startedAt < LIGHTING_CAPTURE_MS - 100) {
    throw new Error('采集时间不足，请重新适配');
  }
  const valid = entries.filter(entry => finiteVector(entry.values) && Number.isFinite(entry.timestampMs)
    && entry.timestampMs >= startedAt && entry.timestampMs <= finishedAt);
  if (valid.length < MIN_FRAMES || valid.length < entries.length * 0.8) {
    throw new Error('有效人脸数据不足，请保持面部可见后重试');
  }
  const times = [startedAt, ...valid.map(entry => entry.timestampMs), finishedAt];
  if (times.some((time, i) => i && (time < times[i - 1] || time - times[i - 1] > MAX_GAP_MS))) {
    throw new Error('采集期间画面中断，请稳定摄像头后重试');
  }
  const frames = valid.map(entry => entry.values);
  const centre = centreOf(frames);
  // Natural blinks remain allowed. The robust centre is not pulled by brief
  // closures; sustained movement or a drifting gaze invalidates this capture.
  const stable = frames.filter(frame => rms(frame.map((value, j) => (value - centre[j]) / reference.std[j])) <= 2);
  const first = centreOf(frames.slice(0, Math.floor(frames.length / 2)));
  const last = centreOf(frames.slice(Math.floor(frames.length / 2)));
  const drift = first.map((value, j) => Math.abs(value - last[j]) / reference.std[j]);
  const directionIndices = ['irisXA', 'irisYA', 'irisXB', 'irisYB', 'headYaw', 'headPitch'].map(name => FEATURE_NAMES.indexOf(name));
  if (stable.length < frames.length * 0.8 || rms(drift) > 0.75 || directionIndices.some(j => drift[j] > 2.5)) {
    throw new Error('静息数据不稳定，请看中央并保持头部稳定后重试');
  }
  return {
    profileId, baselineId: reference.id, createdAt, numFrames: frames.length,
    referenceMean: Array.from(reference.mean), referenceStd: Array.from(reference.std),
    mean: centre, offset: centre.map((value, j) => value - reference.mean[j]),
  };
}

export function lightingAdaptationMatches(adaptation, profileId, baseline) {
  return !!adaptation && adaptation.profileId === profileId && adaptation.baselineId === baseline?.id
    && baseline.mean.every((value, j) => value === adaptation.referenceMean[j])
    && baseline.std.every((value, j) => value === adaptation.referenceStd[j]);
}

export function sessionRecognitionBaseline(reference, adaptation = null) {
  if (!reference) return null;
  const baseline = structuredClone(reference);
  if (adaptation) baseline.mean = [...adaptation.mean];
  return baseline;
}

// Sliders use raw iris geometry rather than the DTW normalization branch.
// Apply the same translation to their input; keep their saved three-point
// calibration and span unchanged. This is a centre correction, not a new scale.
export function lightingCorrectedFrame(raw, adaptation) {
  if (!raw || !adaptation) return raw;
  return Float32Array.from(raw, (value, j) => value - adaptation.offset[j]);
}
