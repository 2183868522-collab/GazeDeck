import { appliedTrackRate } from './soundcraft-rate-client.js';

const MAX_PREDICTION_MS = 2250;
const nonnegative = value => Number.isFinite(value) && value >= 0;
const positive = value => Number.isFinite(value) && value > 0;
const trackId = value => Number.isSafeInteger(value) && value > 0;
const playbackRate = value => Number.isFinite(value) && value >= .5 && value <= 2;

function anchor(previous, position, end, rate, playing, now) {
  if (!nonnegative(position)) return null;
  // The shared transport may outlive a shorter deck. Bound the display only,
  // leaving raw samples untouched for command acknowledgements and seeking.
  const limit = positive(end) ? end : Infinity;
  position = Math.min(position, limit);
  const speed = playing && position < limit ? rate : 0;
  // An unchanged position read must not restart the stale-display window.
  const at = previous?.value === position && !!previous.speed === !!speed ? previous.at : now;
  return { value: position, at, speed, limit };
}

function positionAt(sample, now) {
  if (!sample) return null;
  const elapsed = Math.max(0, Math.min(now - sample.at, MAX_PREDICTION_MS));
  return Math.min(sample.value + elapsed * sample.speed, sample.limit);
}

function isMoving(sample, now, position) {
  return !!sample?.speed && now - sample.at < MAX_PREDICTION_MS && position < sample.limit;
}

/**
 * Animate display coordinates between native status reads. These values must
 * never be sent back to SoundCraft or used as command receipts.
 */
export function createSoundCraftPlaybackClock() {
  let project = null;
  let lengthSamples = null;
  let identity = null;
  let tracks = new Map();

  function update(session, now) {
    const core = session?.snapshot;
    if (!session?.connected || !session.formalEnabled || !core?.projectKey || !positive(core.sampleRate)) {
      project = null;
      tracks.clear();
      identity = null;
      lengthSamples = null;
      return;
    }
    const epoch = core.playbackRateEpoch;
    const bound = [...new Set([session.bindings?.A, session.bindings?.B].filter(trackId))];
    const currentIdentity = JSON.stringify([core.projectKey, epoch, core.sampleRate, bound]);
    if (currentIdentity !== identity) {
      project = null;
      tracks.clear();
      identity = currentIdentity;
    }
    const perDeck = session.deckPlaybackSnapshot;
    const currentDecks = epoch && perDeck?.epoch === epoch && perDeck.projectKey === core.projectKey ? perDeck : null;
    const nativeRates = session.rateSnapshot;
    const currentRates = epoch && nativeRates?.projectKey === core.projectKey && nativeRates.epoch === epoch
      && nativeRates.engineAudioReady ? nativeRates : null;
    const projectPlaying = core.playing === true && !session.checkingConnection;
    lengthSamples = positive(core.lengthSamples) ? core.lengthSamples : null;
    project = anchor(project, core.positionSamples, lengthSamples, core.sampleRate / 1000, projectPlaying, now);
    for (const id of bound) {
      const track = core.tracks?.find(row => row.id === id && row.kind === 'audio');
      const transport = currentDecks?.tracks?.find(row => row.track === id);
      const nativeSource = core.sourcePositions?.find(row => row.track === id);
      const rate = appliedTrackRate(currentRates, id);
      const multiplier = playbackRate(nativeSource?.rate) ? nativeSource.rate : playbackRate(rate?.rate) ? rate.rate : 1;
      const nativePosition = nonnegative(transport?.position);
      const position = nativePosition ? transport.position : nativeSource?.sourcePositionSamples;
      if (!track || !nonnegative(position)) { tracks.delete(id); continue; }
      const materialEnd = positive(track.seekEndSeconds) ? track.seekEndSeconds * core.sampleRate : Infinity;
      const limit = Math.min(lengthSamples ?? Infinity, materialEnd,
        positive(rate?.loop_end) && position < rate.loop_end ? rate.loop_end : Infinity);
      const previous = tracks.get(id);
      const sameSource = previous?.sourceId === track.activeSourceId && previous?.nativePosition === nativePosition;
      const playing = projectPlaying && currentDecks?.playing === true && transport?.paused === false
        && (nativePosition || playbackRate(nativeSource?.rate));
      tracks.set(id, {
        sourceId: track.activeSourceId,
        nativePosition,
        sample: anchor(sameSource ? previous.sample : null, position, limit, core.sampleRate / 1000 * multiplier, playing, now),
      });
    }
  }

  function read(now) {
    const positionSamples = positionAt(project, now);
    let moving = isMoving(project, now, positionSamples);
    const trackPositions = [];
    const deckPositions = new Map();
    for (const [track, { nativePosition, sample }] of tracks) {
      const position = positionAt(sample, now);
      moving ||= isMoving(sample, now, position);
      trackPositions.push({ track, sourcePositionSamples: position, sourcePositionVerified: true });
      if (nativePosition) deckPositions.set(track, position);
    }
    return { positionSamples, lengthSamples, trackPositions, deckPositions, moving };
  }

  return { update, read };
}
