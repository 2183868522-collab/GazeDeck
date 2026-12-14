// Pure readout adapters for the track-management view. No requests, mutations,
// media playback, or fallback to project tempo/source timing occur here.
const finite = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => finite(value) && value > 0;
const nonnegative = value => finite(value) && value >= 0;
const identifier = value => Number.isSafeInteger(value) && value > 0;
const english = language => String(language || '').toLowerCase().startsWith('en');
const clean = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const channelCount = value => Number.isSafeInteger(value) && value > 0 && value <= 64 ? value : null;

function musicalKey(value) {
  const key = clean(value);
  return key && !/^(?:[-—–?]+|unknown|n\/?a|未知|未提供|未分析)$/i.test(key) ? key : null;
}

function fileFormat(value) {
  const suffix = clean(value)?.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  return ['wav','mp3','flac','aiff','aif','m4a','aac','ogg','caf'].includes(suffix)
    ? (suffix === 'aif' ? 'AIFF' : suffix.toUpperCase()) : null;
}

function explicitFormat(value) {
  const format = clean(value)?.toLowerCase();
  return ['wav','mp3','flac','aiff','aif','m4a','aac','ogg','caf'].includes(format)
    ? (format === 'aif' ? 'AIFF' : format.toUpperCase()) : null;
}

function unavailable(live) {
  return { name:'—', elapsed:null, duration:null, bpm:null, key:null, format:null,
    channels:null, playing:null, live, stale:true };
}

export function demoTracksDeckReadout(id, { tracks = [], decks = {}, language = 'zh-CN' } = {}) {
  const lane = decks[id];
  const track = lane && tracks[lane.track];
  if (!['A','B'].includes(id) || !lane || !track) return unavailable(false);
  return {
    name: track.demo && english(language) ? `Demo track ${lane.track + 1}` : clean(track.name) || '—',
    elapsed: nonnegative(lane.position) ? lane.position : null,
    duration: track.durationKnown !== false && positive(track.duration) ? track.duration : null,
    bpm: track.bpmKnown !== false && positive(lane.bpm) ? lane.bpm : null,
    key: musicalKey(track.key),
    // Synthetic silent demo tracks have no audio container or channel count.
    format: track.demo ? null : explicitFormat(track.format) || fileFormat(track.name),
    channels: track.demo ? null : channelCount(track.channels),
    playing: typeof lane.playing === 'boolean' ? lane.playing : null,
    live:false,
    stale:false,
  };
}

export function realTracksDeckReadout(id, {
  ready = false, snapshot, playback, waveforms, bindings = {}, sourceBpm, rate,
} = {}) {
  if (!['A','B'].includes(id) || !ready || !clean(snapshot?.projectKey)
      || !identifier(bindings[id])) return unavailable(true);
  const track = snapshot.tracks?.find(row => row.id === bindings[id]);
  if (!track || track.kind !== 'audio') return unavailable(true);
  const source = identifier(track.activeSourceId)
    ? snapshot.sources?.find(row => row.sourceId === track.activeSourceId) : null;
  const epoch = clean(snapshot.playbackRateEpoch);
  const currentWaveforms = epoch && waveforms?.projectKey === snapshot.projectKey
    && waveforms.epoch === epoch && waveforms.sampleRate === snapshot.sampleRate
    && waveforms.lengthSamples === snapshot.lengthSamples;
  const clips = currentWaveforms ? waveforms.tracks?.find(row => row.track === track.id)?.clips : null;
  const clip = Array.isArray(clips) && clips.length === 1 ? clips[0] : null;
  const currentPlayback = epoch && playback?.projectKey === snapshot.projectKey && playback.epoch === epoch;
  const transport = currentPlayback ? playback.tracks?.find(row => row.track === track.id) : null;
  const stateKnown = transport && typeof transport.paused === 'boolean' && typeof playback.playing === 'boolean';
  const duration = positive(track.seekEndSeconds) ? track.seekEndSeconds : null;
  const elapsed = transport && nonnegative(transport.position) && positive(snapshot.sampleRate)
    ? Math.min(transport.position / snapshot.sampleRate, duration ?? Infinity) : null;
  const reference = typeof sourceBpm === 'number' ? sourceBpm : sourceBpm?.[id];
  const multiplier = typeof rate === 'number' ? rate : rate?.rate;
  return {
    name: clean(source?.name) || clean(clip?.name) || clean(track.name) || '—',
    elapsed,
    // The native Deck's position and seek endpoint share track/material coordinates.
    // Raw source duration and shared project duration must not replace that endpoint.
    duration,
    bpm: positive(reference) && positive(multiplier) ? reference * multiplier : null,
    key:null,
    format:fileFormat(source?.path),
    channels:null,
    playing: stateKnown ? playback.playing && !transport.paused && (duration === null || elapsed !== duration) : null,
    live:true,
    stale:!stateKnown,
  };
}

function operationKind(message, live) {
  if (/Deck\s*(?:AB|A|B)\s*已(?:播放|暂停)(?:\s|[（(，；。]|$)/u.test(message)
      || /SoundCraft\s*整个工程已(?:播放|暂停)(?:\s|[（(，；。]|$)/u.test(message)) return 'playback';
  if (/Deck\s*[AB]\s*已换为「[^」]+」，时长\s*\d+(?:\.\d+)?\s*秒，(?:保持暂停|从开头继续播放)/u.test(message)
      || !live && /Deck\s*[AB]\s*已装载「[^」]+」，从起点保持暂停/u.test(message)) return 'track';
  if (/工程相对定位已确认：/u.test(message)
      || /已保留\s*Deck\s*[AB]\s*的位置变化/u.test(message)
      || !live && /Deck\s*(?:AB|A|B)\s*已相对定位\s*-?\d+(?:\.\d+)?\s*秒/u.test(message)) return 'seek';
  return null;
}

export function tracksOperationFeedback(result, { scope = 'A', live = false, language = 'zh-CN' } = {}) {
  const message = clean(result?.message);
  const en = english(language);
  if (!message) return { message:en ? 'Waiting for an operation' : '等待操作', kind:'neutral' };
  if (live && message.includes('暂未检测到主输出信号')) return {
    message:en ? 'Moving · No output signal yet' : '进度前进中 · 暂无输出信号', kind:'neutral',
  };
  const uncertain = /未确认|未能|未执行|失败|不一致|可能已执行|结果不明|连接异常/u.test(message);
  const confirmed = result?.executed === true && !uncertain ? operationKind(message, live) : null;
  if (confirmed) {
    const deck = message.match(/Deck\s*(AB|A|B)(?=\s|[：:的已])/u)?.[1]
      || (message.includes('整个工程') || message.includes('工程相对定位') ? 'AB' : scope);
    const summary = confirmed === 'track' ? 'track loaded' : confirmed === 'seek' ? 'seek confirmed'
      : message.includes('暂停') ? 'pause confirmed' : 'play confirmed';
    const chineseSummary = confirmed === 'track' ? '换曲完成' : confirmed === 'seek' ? '定位已确认'
      : message.includes('暂停') ? '暂停已确认' : '播放已确认';
    return { message:en ? `${deck}: ${summary}` : `${deck}：${chineseSummary}`, kind:'success' };
  }
  const pending = /正在|处理中|等待.*回执|请稍候/u.test(message);
  const neutral = !uncertain && (pending || result?.executed === true);
  if (!en) return { message, kind:neutral ? 'neutral' : 'error' };
  if (uncertain) return { message:'Execution unconfirmed', kind:'error' };
  if (pending) return { message:'Waiting for confirmation', kind:'neutral' };
  if (/观察模式/u.test(message)) return {
    message:/退出|恢复/u.test(message) ? 'Controls resumed' : 'Observation mode',
    kind:neutral ? 'neutral' : 'error',
  };
  if (/已取消|已关闭/u.test(message)) return { message:'Cancelled', kind:'neutral' };
  if (/已打开/u.test(message)) return { message:'Controls opened', kind:'neutral' };
  if (/返回主界面|已进入/u.test(message)) return { message:'Navigation updated', kind:'neutral' };
  return { message:neutral ? 'Control state updated' : 'Operation not completed', kind:neutral ? 'neutral' : 'error' };
}
