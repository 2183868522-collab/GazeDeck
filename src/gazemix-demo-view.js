import { demoWaveformDuration, demoWaveformMarkup, updateDemoWaveformMarkers } from './gazedeck-demo-waveforms.js';

const waveSources = new WeakMap();

// The production demo and catalog fixtures supply the same input structure.
// Cache only the curve. Positions and readouts can change on every tick.
export function paintDemoInstrument(view, tracks, decks, language = 'zh-CN') {
  const [a,b] = ['A','B'].map(id => demoWaveformDuration(tracks[decks[id].track]));
  const sharedAxis = Number.isFinite(a) && a > 0 && a === b;
  view.setAxis(sharedAxis ? a : null);
  for (const id of ['A','B']) {
    const lane = decks[id], track = tracks[lane.track];
    view.setDeck(id, {
      name: track?.demo && language === 'en' ? 'Demo track ' + (lane.track+1) : track?.name,
      elapsed: lane.position, duration: track?.durationKnown === false ? null : track?.duration,
      bpm: track?.bpmKnown === false ? null : lane.bpm, volume: lane.volume, meterLevel: Number.isFinite(lane.volume) ? lane.volume / 100 : null,
      eq: lane, playing: lane.playing,
      effects: Object.fromEntries(Object.entries(lane.effects).map(([key, effect]) => [key, effect.enabled ? effect.amount : 0])),
    });
    const host = view.waves[id];
    if (!host) continue;
    const previous = waveSources.get(host);
    const duration = demoWaveformDuration(track);
    if (!previous || previous.track !== track || previous.data !== track?.waveform || previous.pending !== track?.waveformPending ||
        previous.duration !== duration || previous.sharedAxis !== sharedAxis || previous.name !== track?.name) {
      host.innerHTML = demoWaveformMarkup(track, id, lane, {instrument:true, sharedAxis});
      waveSources.set(host, {track, data:track?.waveform, pending:track?.waveformPending, duration, sharedAxis, name:track?.name});
    }
  }
  updateDemoWaveformMarkers(view.board, decks);
}
