import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSoundCraftPlaybackClock } from '../src/soundcraft-playback-clock.js';

const sampleRate = 48000;
const samples = seconds => seconds * sampleRate;
const projectKey = 'project-1', epoch = 'epoch-1';

function session() {
  return {
    connected: true,
    formalEnabled: true,
    bindings: { A: 1, B: 2 },
    snapshot: {
      projectKey, playbackRateEpoch: epoch, sampleRate,
      positionSamples: samples(7), lengthSamples: samples(30), playing: true,
      tracks: [
        { id: 1, kind: 'audio', activeSourceId: 101, seekEndSeconds: 19 },
        { id: 2, kind: 'audio', activeSourceId: 102, seekEndSeconds: 20 },
        { id: 3, kind: 'audio', activeSourceId: 103, seekEndSeconds: 21 },
      ],
      sourcePositions: [
        { track: 1, rate: 1.5, sourcePositionSamples: samples(4) },
      ],
    },
    deckPlaybackSnapshot: {
      projectKey, epoch, playing: true,
      tracks: [
        { track: 1, position: samples(4), paused: false },
        { track: 2, position: samples(6), paused: false },
        { track: 3, position: samples(8), paused: false },
      ],
    },
    rateSnapshot: {
      projectKey, epoch, engineAudioReady: true,
      tracks: [{ track: 2, rate: .5, revision: 1, loop: { start: 0, end: samples(20) } }],
      applied: [{ track: 2, rate: .5, epoch, revision: 1, loop_start: 0, loop_end: samples(20) }],
    },
  };
}

test('project and bound decks animate at their individual rates and honor a live seek and pause', () => {
  const clock = createSoundCraftPlaybackClock();
  const input = session();
  clock.update(input, 1000);
  let readout = clock.read(1500);
  assert.equal(readout.positionSamples, samples(7.5));
  assert.deepEqual([...readout.deckPositions], [[1, samples(4.75)], [2, samples(6.25)]]);
  assert.equal(readout.moving, true);
  assert.equal(input.deckPlaybackSnapshot.tracks[0].position, samples(4));

  input.deckPlaybackSnapshot.tracks[0] = { track: 1, position: samples(2), paused: true };
  clock.update(input, 1500);
  readout = clock.read(1600);
  assert.equal(readout.deckPositions.get(1), samples(2));
  assert.equal(readout.deckPositions.get(2), samples(6.3));
  assert.equal(readout.trackPositions.length, 2);
  assert.equal(readout.moving, true);

  input.snapshot.playing = false;
  input.snapshot.positionSamples = samples(7.6);
  clock.update(input, 1600);
  readout = clock.read(1675);
  assert.equal(readout.positionSamples, samples(7.6));
  assert.equal(readout.deckPositions.get(2), samples(6));
  assert.equal(readout.moving, false);
});

test('confirmed positions do not extrapolate past material ends or the refresh window', () => {
  const clock = createSoundCraftPlaybackClock();
  const input = session();
  input.snapshot.positionSamples = samples(29.75);
  input.deckPlaybackSnapshot.tracks[0].position = samples(18.75);
  clock.update(input, 1000);
  clock.update(input, 3000);
  const readout = clock.read(4000);
  assert.equal(readout.positionSamples, samples(30));
  assert.equal(readout.deckPositions.get(1), samples(19));
  assert.equal(readout.deckPositions.get(2), samples(7.125));
  assert.equal(readout.moving, false);
});

test('an epoch change discards stale deck state and disconnect clears all projections', () => {
  const clock = createSoundCraftPlaybackClock();
  const input = session();
  clock.update(input, 1000);
  input.snapshot = { ...input.snapshot, playbackRateEpoch: 'epoch-2', sourcePositions: [] };
  clock.update(input, 1100);
  assert.deepEqual([...clock.read(1200).deckPositions], []);
  assert.deepEqual(clock.read(1200).trackPositions, []);
  clock.update({ ...input, connected: false }, 1300);
  assert.deepEqual(clock.read(1400), {
    positionSamples: null, lengthSamples: null, trackPositions: [], deckPositions: new Map(), moving: false,
  });
});
