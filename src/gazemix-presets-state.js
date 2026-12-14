// Pure readout preparation for tone presets. No browser storage, audio requests,
// model writes, or inference of a successful audio change from UI selection.
import { normalizeTone } from './soundcraft-preset-store.js';

const DECKS = ['A', 'B'];
const EFFECTS = ['reverb', 'delay', 'chorus'];
const PLUGINS = {reverb:'room_reverb', delay:'mod_delay', chorus:'chorus'};
const clean = value => typeof value === 'string' && value.trim() ? value.trim() : '';
const finite = value => typeof value === 'number' && Number.isFinite(value);
const english = language => String(language || '').toLowerCase().startsWith('en');
const sameNumber = (a, b) => Math.abs(a-b) < 1e-6;

export function presetToneReadout(value, {live = false} = {}) {
  try {
    if (value?.eq) return normalizeTone(value);
    // The session-only demo has no EQ bypass control and stores FX mix in %.
    // Conversion is confined to demo data; native values must already be 0–1.
    if (live || !value || EFFECTS.some(effect => !value.effects?.[effect]
        || !finite(value.effects[effect].amount) || value.effects[effect].amount < 0
        || value.effects[effect].amount > 100)) return null;
    return normalizeTone({eq:{enabled:true, low:value.low, mid:value.mid, high:value.high},
      effects:Object.fromEntries(EFFECTS.map(effect => [effect, {
        enabled:value.effects[effect].enabled, amount:value.effects[effect].amount / 100,
      }]))});
  } catch { return null; }
}

export function presetCompatible(preset, scope, {live = false} = {}) {
  if (!['A','B','AB'].includes(scope) || !['single','pair'].includes(preset?.mode)) return false;
  return live ? preset.mode === 'single' || scope === 'AB'
    : preset.mode === (scope === 'AB' ? 'pair' : 'single');
}

function effectiveTarget(requested, current, inserts) {
  const target = structuredClone(requested);
  // Match soundcraft-presets.js preview(): disabled missing plugins retain the
  // native baseline fields. A missing insert list is unknown, not an empty chain.
  if (!current || !Array.isArray(inserts)) return target;
  if (!target.eq.enabled && !inserts.some(item => item.plugin === 'eq_7band')) target.eq = {...current.eq};
  for (const effect of EFFECTS) {
    if (!target.effects[effect].enabled && !inserts.some(item => item.plugin === PLUGINS[effect])) {
      target.effects[effect] = {...current.effects[effect]};
    }
  }
  return target;
}

function compareTargets(targets, decks, en) {
  if (targets.some(deck => !decks[deck].current || !decks[deck].pending)) return null;
  let eq = 0, eqEnabled = 0, fx = 0, fxEnabled = 0, fxOn = 0, fxOff = 0;
  for (const deck of targets) {
    const {current, pending} = decks[deck];
    if (current.eq.enabled !== pending.eq.enabled) { eq++; eqEnabled++; }
    for (const band of ['low','mid','high']) if (!sameNumber(current.eq[band], pending.eq[band])) eq++;
    for (const effect of EFFECTS) {
      const before = current.effects[effect], after = pending.effects[effect];
      if (before.enabled !== after.enabled || !sameNumber(before.amount, after.amount)) fx++;
      if (before.enabled !== after.enabled) {
        fxEnabled++;
        if (after.enabled) fxOn++; else fxOff++;
      }
    }
  }
  const identical = eq === 0 && fx === 0;
  const label = identical ? (en ? 'Matches current tone' : '参数与当前一致')
    : en ? `${eq} EQ changes` : `EQ ${eq} 处变化`;
  const detail = identical ? (en ? 'No parameter differences' : '无参数差异')
    : fx && fxOn === fx ? (en ? `${fxOn} FX groups will turn on` : `FX ${fxOn} 组将开启`)
    : fx && fxOff === fx ? (en ? `${fxOff} FX groups will turn off` : `FX ${fxOff} 组将关闭`)
    : en ? `${fx} FX groups change` : `FX ${fx} 组变化`;
  return {eq, fx, eqEnabled, fxEnabled, fxOn, fxOff, identical, label, detail};
}

function operationReadout(operation, selected, scope) {
  const metadata = operation?.presetOperation;
  const relevant = !!metadata && metadata.scope === scope
    && (metadata.presetId == null || metadata.presetId === selected?.id);
  return {metadata:relevant ? metadata : null, executed:operation?.executed === true,
    message:relevant ? clean(operation?.message) : ''};
}

function describeStatus({en, live, ready, selected, compatible, invalidPreset, changes,
  observing, busy, reading, storageError, readError, popup, operation}) {
  const state = (kind, zhLabel, enLabel, zhDetail, enDetail) => ({kind,
    label:en ? enLabel : zhLabel, detail:en ? enDetail : zhDetail});
  if (storageError) return state('error','预设存储不可用','Preset storage unavailable',
    '未覆盖已有预设','Existing presets were not overwritten');
  if (observing || popup?.observing) return state('observing','观察模式','Observation mode',
    '眼动命令已暂停','Gaze commands are suspended');
  if (popup?.phase === 'error') return state('error',popup.action === 'apply' ? '结果待核对' : '操作未完成',
    popup.action === 'apply' ? 'Result unconfirmed' : 'Operation incomplete',
    '请关闭弹窗并核对状态','Close the dialog and check the current state');
  const metadata = operation.metadata;
  const failure = metadata?.phase === 'error' ? state('error',metadata.action === 'apply' ? '结果待核对' : '操作未完成',
    metadata.action === 'apply' ? 'Result unconfirmed' : 'Operation incomplete',
    '请核对后重新操作','Check the current state before trying again') : null;
  // Native failures can disarm real control. Preserve the explicit failure
  // message while the separate data gate still clears all current readouts.
  if (live && !ready) return failure || state('neutral','未连接','Not connected',
    '连接后读取真实音色','Connect to read native tone parameters');
  if (readError) return state('error','读取失败','Read failed',
    '未取得可核对的音色','Native tone parameters are unavailable');
  if (invalidPreset || selected && !compatible) return state('error',
    invalidPreset ? '预设不可读取' : '目标不兼容', invalidPreset ? 'Invalid preset data' : 'Incompatible target',
    invalidPreset ? '未显示无效参数' : '请重新选择适合目标的预设',
    invalidPreset ? 'Invalid parameter values were not displayed' : 'Choose a preset compatible with this target');
  if (popup?.phase === 'applying') return state('pending','应用中','Applying',
    '等待音色修改回执','Waiting for the audio-engine response');
  if (reading) return state('pending','正在读取','Reading',
    '正在读取当前音色','Reading current tone parameters');
  if (popup?.phase === 'preview') return state('pending','待确认','Awaiting confirmation',
    '仅核对参数，尚未改变声音','Parameter comparison only; audio is unchanged');
  if (popup?.phase === 'selecting') return state('neutral','选择中','Selecting',
    '选择不会立即应用','Selection does not apply audio changes');
  if (popup?.phase === 'saving') return state('neutral','保存中','Saving preset',
    '保存当前音色，不改变声音','Saving the current tone does not change audio');
  if (busy) return state('pending','处理中','Working',
    '请等待当前操作完成','Wait for the current operation to finish');
  if (failure) return failure;
  if (!selected) return state('neutral','请选择预设','Choose a preset',
    '当前音色保持不变','The current tone is unchanged');
  if (!changes) return state('neutral','待读取','Waiting for readout',
    '当前参数未知，尚不能比较','Current parameters are unknown; comparison is unavailable');
  if (operation.executed && metadata?.action === 'apply'
      && ['applied','unchanged'].includes(metadata.phase)) {
    if (changes.identical) return state('success','已确认','Confirmed',
      live ? '音色应用已取得真实回执' : '演示音色已确认',
      live ? 'The native audio operation was acknowledged' : 'Demo tone settings were confirmed');
    return state('neutral','当前已不同','Current tone differs',
      '最近应用已确认，当前参数已有变化','The last apply was acknowledged; current parameters now differ');
  }
  if (operation.executed && metadata?.action === 'undo'
      && ['undone','restored','applied'].includes(metadata.phase)) return state('neutral','已撤回','Undone',
    '已恢复支持撤回的上次音色','The previous supported tone change was restored');
  return state('neutral','未应用','Not applied',changes.identical ? '所选参数与当前相同' : '声音保持原样',
    changes.identical ? 'The selected parameters already match the current tone' : 'Audio is unchanged');
}

function feedbackReadout(operation, en, fallback) {
  const metadata = operation.metadata;
  if (!metadata || !operation.message) return {kind:'neutral', message:fallback.detail};
  const success = operation.executed && metadata.action === 'apply' && ['applied','unchanged'].includes(metadata.phase);
  const error = metadata.phase === 'error';
  if (!en) return {kind:error ? 'error' : success ? 'success' : 'neutral', message:operation.message};
  const messages = {
    selected:'Preset selected; audio is unchanged', saved:'Preset saved; audio is unchanged',
    applied:metadata.action === 'undo' ? 'Previous tone restored' : 'Tone application confirmed',
    unchanged:'Tone settings already match; no change was sent',
    cancelled:'Preset operation cancelled', error:'Operation unconfirmed; check current audio settings',
    undone:'Previous tone restored', restored:'Previous tone restored',
  };
  return {kind:error ? 'error' : success ? 'success' : 'neutral', message:messages[metadata.phase] || fallback.detail};
}

export function buildPresetsReadout({scope = 'A', language = 'zh-CN', live = false,
  ready = !live, busy = false, observing = false, reading = false, readError = '', storageError = '',
  presets = [], count, selected = null, currentTones = {}, currentInserts = {}, pendingTones,
  names = {}, operation, popup = null} = {}) {
  scope = ['A','B','AB'].includes(scope) ? scope : 'A';
  const en = english(language), targets = scope === 'AB' ? DECKS : [scope];
  const record = selected && clean(selected.name) && ['single','pair'].includes(selected.mode) ? selected : null;
  const compatible = !!record && presetCompatible(record, scope, {live});
  let invalidPreset = !!selected && !record;
  const decks = Object.fromEntries(DECKS.map(deck => {
    const current = (!live || ready) ? presetToneReadout(currentTones[deck], {live}) : null;
    const included = targets.includes(deck);
    const requested = compatible && included
      ? presetToneReadout(record.tones?.[record.mode === 'pair' ? deck : 'A'], {live}) : null;
    if (compatible && included && !requested) invalidPreset = true;
    const pending = requested && (pendingTones?.[deck]
      ? presetToneReadout(pendingTones[deck], {live})
      : live ? effectiveTarget(requested, current, currentInserts[deck]) : requested);
    return [deck, {name:clean(names[deck]) || '—', current, pending:included ? pending : null}];
  }));
  if (invalidPreset) for (const deck of targets) decks[deck].pending = null;
  const picked = record ? {id:record.id, name:clean(record.name), mode:record.mode, compatible:compatible && !invalidPreset} : null;
  const changes = compatible && !invalidPreset ? compareTargets(targets, decks, en) : null;
  const result = operationReadout(operation, picked, scope);
  let phase = popup && typeof popup === 'object' ? popup : null;
  // The native popup publishes a phase object; the existing demo popup keeps
  // only its kind. Interpret those existing demo stages without changing it.
  if (phase && !phase.phase) {
    const action = {presetSelect:'select',presetSave:'save',presetApply:'apply'}[phase.kind];
    phase = action ? {...phase,action,phase:{select:'selecting',save:'saving',apply:'preview'}[action]} : null;
  }
  if (phase?.scope && phase.scope !== scope) phase = null;
  const status = describeStatus({en,live,ready,selected:picked,compatible,invalidPreset,changes,
    observing,busy,reading,storageError:clean(storageError),readError:clean(readError),popup:phase,operation:result});
  return {scope,language,live:!!live,ready:!!ready,busy:!!busy,observing:!!observing,
    reading:!!reading,readError:clean(readError),storageError:clean(storageError),selected:picked,
    count:Number.isSafeInteger(count) && count >= 0 ? count : Array.isArray(presets) ? presets.length : 0,
    changes,decks,status,feedback:feedbackReadout(result,en,status)};
}
