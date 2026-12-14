import { MAX_PRESETS, SoundCraftPresetStore, presetTargets } from './soundcraft-preset-store.js';
import { presetDeckBadges, presetToneWindow } from './gazemix-preset-popup-display.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const labels = {reverb:'混响',delay:'延迟',chorus:'合唱'};
const presetType = record => record.mode === 'pair' ? 'AB 双轨预设' : '单轨通用预设';
const views = {
  select: {title:'选择预设', confirm:'下看 · 选定', instructions:'选定后可预览并应用。'},
  save: {title:'保存预设', confirm:'下看 · 保存预设', instructions:'保存在当前浏览器，保存时音频保持原样。'},
  apply: {title:'预览并应用', confirm:'下看 · 应用并关闭', instructions:'仅预览参数；确认后应用 EQ 与效果器。'},
};
export function toneDescription(tone) {
  if (!tone) return '待读取';
  const eq = tone.eq;
  return `EQ ${eq.enabled ? '开启' : '关闭'}：Low ${eq.low.toFixed(1)} / Mid ${eq.mid.toFixed(1)} / High ${eq.high.toFixed(1)} dB；`
    + Object.entries(labels).map(([key,label]) => `${label} ${tone.effects[key].enabled ? '开启' : '关闭'} ${(tone.effects[key].amount*100).toFixed(1)}%`).join(' · ');
}

// Local selection/save never writes engine parameters. Apply submits one native
// transaction after the user has seen the per-track before/after preview.
export function mountSoundCraftPresets(root, {client, tones, environment, eyesEnabled, onResult, onState, onError,
  store = new SoundCraftPresetStore(), now = () => performance.now()}) {
  let session = null, generation = 0, selected = null, storageError = '', lastFace = -Infinity;
  const q = id => root.querySelector(`#${id}`);
  try { store.load(); } catch (error) { storageError = error.message; }
  const entries = () => store.list();
  function summary() {
    const records = entries(), record = records.find(item => item.id === selected) || null;
    return {count:records.length, selected:record, storageError};
  }
  root.classList.add('playback-popup', 'tone-preset-popup');
  root.setAttribute('aria-labelledby', 'scPresetTitle');
  root.setAttribute('aria-describedby', 'scPresetInstructions');
  root.innerHTML = `<div class="playback-modal">
    <div class="sc-volume-card playback-face">
      <div class="playback-window playback-header">
        <div class="playback-identity">
          <span class="eyebrow">SoundCraft · 音色预设</span><h2 id="scPresetTitle"></h2>
        </div>
        <div class="playback-target">
          <span class="preset-lcd-decks" id="scPresetDecks"></span>
          <div class="preset-lcd-target-copy">
            <span id="scPresetScope"></span>
            <strong class="playback-track-name"><span id="scPresetContext"></span><span id="scPresetContextType"></span></strong>
          </div>
        </div>
      </div>
      <div id="scPresetListPane" class="playback-window preset-lcd-list hidden">
        <div class="preset-lcd-table-head" aria-hidden="true">
          <span>序号</span><span>预设名称</span><span>预设类型</span><span>状态</span>
        </div>
        <ol id="scPresetList" class="preset-lcd-rows" aria-label="音色预设"></ol>
        <p id="scPresetEmpty" class="muted hidden">暂无已保存的音色预设</p>
      </div>
      <div id="scPresetNamePane" class="playback-window preset-lcd-name hidden">
        <label id="scPresetNameLabel">新预设名称
          <input id="scPresetName" maxlength="60" aria-label="新音色预设名称（最多60字）" aria-describedby="scPresetAutoName">
          <small id="scPresetAutoName">可沿用自动名称</small>
        </label>
        <div class="preset-lcd-count"><span>当前预设库</span><strong id="scPresetSaveCount"></strong></div>
      </div>
      <div id="scPresetPreview" class="preset-lcd-preview hidden"></div>
      <div class="playback-window preset-lcd-status" id="scPresetStatusPane">
        <div><p id="scPresetStatus" role="status" aria-live="polite"></p><p id="scPresetInstructions"></p></div>
        <div class="preset-lcd-count hidden" id="scPresetListCountPane"><span>已保存</span><strong id="scPresetListCount"></strong></div>
      </div>
    </div>
    <div class="row sc-live-actions playback-actions">
      <button type="button" id="scPresetPrevious">左看 · 上一个</button>
      <button type="button" id="scPresetNext">右看 · 下一个</button>
      <button type="button" id="scPresetCancel">上看 · 取消</button>
      <button type="button" id="scPresetConfirm" class="primary">下看 · 确认</button>
      <button type="button" id="scPresetObserve">进入观察模式</button>
    </div>
  </div>`;
  function operation(phase, presetId) {
    if (!session) return null;
    const record = session.kind === 'select' ? entries()[session.index] : session.kind === 'apply' ? session.record : null;
    return {action:session.kind,phase,presetId:presetId === undefined ? record?.id ?? null : presetId,scope:session.scope};
  }
  function report(gesture, message, executed, source = '手动控制', phase, presetId) {
    const presetOperation = phase ? operation(phase,presetId) : null;
    onResult?.(gesture,{executed,message,from:'音色预设',to:'音色预设',...(presetOperation?{presetOperation}:{})},source);
  }
  function issue(s) {
    if (!client.connected || client.snapshot?.projectKey !== s.snapshot.projectKey
      || client.snapshot?.playbackRateEpoch !== s.snapshot.epoch || client._generation !== s.coreGeneration)
      return '连接或工程会话已变化，请关闭后重新读取，未自动发送修改';
    return '';
  }
  function close(result = {}) {
    session = null; generation++; root.classList.toggle('hidden',true);
    onState?.(false,{...result,summary:summary()});
  }
  function preview(s) {
    if (s.kind === 'select') return '';
    return s.ids.map(({deck,track}) => {
      const row = s.snapshot.tracks.find(item => item.track === track);
      const before = row?.tone;
      const requested = s.targets?.find(item => item.track === track)?.tone;
      const after=requested?structuredClone(requested):null;
      if(after&&Array.isArray(row.inserts)) {
        if(!after.eq.enabled&&!row.inserts.some(item=>item.plugin==='eq_7band'))after.eq=structuredClone(before.eq);
        for(const [key,plugin]of Object.entries({reverb:'room_reverb',delay:'mod_delay',chorus:'chorus'}))
          if(!after.effects[key].enabled&&!row.inserts.some(item=>item.plugin===plugin))after.effects[key]=structuredClone(before.effects[key]);
      }
      const core = client.snapshot;
      const trackInfo = core?.tracks?.find(item => item.id === track);
      const source = trackInfo && core.sources?.find(item => item.sourceId === trackInfo.activeSourceId);
      return presetToneWindow({deck, name:source?.name || trackInfo?.name || `ID ${track}`, before, after});
    }).join('');
  }
  function renderList(records, index) {
    const start = Math.max(0, index - 2);
    q('scPresetList').innerHTML = records.slice(start, start + 5).map((record, offset) => {
      const candidate = start + offset === index;
      const chosen = record.id === selected;
      const state = candidate ? (chosen ? '候选 · 已选' : '候选') : chosen ? '已选' : '';
      const ordinal = String(start + offset + 1).padStart(2, '0');
      return `<li class="preset-lcd-row"${candidate ? ' data-candidate aria-current="true"' : ''}${chosen ? ' data-selected' : ''}>
        <span>${ordinal}</span><span data-i18n-skip title="${escape(record.name)}">${escape(record.name)}</span>
        <span>${presetType(record)}</span><span>${state}</span>
      </li>`;
    }).join('');
    q('scPresetEmpty').classList.toggle('hidden', records.length > 0);
  }
  function render() {
    const s = session; if (!s) return;
    const records = entries(), view = views[s.kind];
    const selecting = s.kind === 'select', saving = s.kind === 'save', applying = s.kind === 'apply';
    root.dataset.presetKind = s.kind;
    root.dataset.playbackScope = s.scope;
    q('scPresetTitle').textContent = view.title;
    q('scPresetDecks').innerHTML = presetDeckBadges(s.scope);
    q('scPresetScope').textContent = applying ? '待应用预设' : '作用对象';
    const context = q('scPresetContext');
    context.toggleAttribute('data-i18n-skip', applying);
    context.textContent = applying ? s.record.name : saving && s.scope === 'AB' ? '双轨分别保存' : `Deck ${s.scope}`;
    q('scPresetContextType').textContent = applying ? ' · ' + presetType(s.record) : '';
    q('scPresetStatusPane').dataset.state = s.observing ? 'observing' : s.failed ? 'error' : s.finishing ? 'applying' : 'pending';
    q('scPresetStatus').textContent = s.observing?'观察模式：长眨恢复；未发送修改':s.status;
    q('scPresetNamePane').classList.toggle('hidden', !saving);
    if (q('scPresetName').value !== s.name) q('scPresetName').value=s.name;
    q('scPresetName').disabled=s.finishing||s.observing;
    q('scPresetListPane').classList.toggle('hidden', !selecting);
    if (selecting) renderList(records, s.index);
    q('scPresetPreview').classList.toggle('hidden', selecting);
    if (!selecting) q('scPresetPreview').innerHTML = preview(s);
    const count = `${records.length} / ${MAX_PRESETS}`;
    q('scPresetSaveCount').textContent = count;
    q('scPresetListCount').textContent = count;
    q('scPresetListCountPane').classList.toggle('hidden', !selecting);
    q('scPresetInstructions').textContent = view.instructions;
    for (const id of ['scPresetPrevious','scPresetNext']) {q(id).classList.toggle('hidden',!selecting);q(id).disabled=s.finishing||s.observing||!records.length;}
    q('scPresetCancel').disabled=s.finishing;
    q('scPresetConfirm').disabled=s.finishing||s.observing||s.failed||(selecting&&!records.length);
    q('scPresetConfirm').textContent = view.confirm;
    q('scPresetObserve').disabled=s.finishing;q('scPresetObserve').textContent=s.observing?'长眨 · 退出观察模式':'长眨 · 观察／恢复';
  }
  async function confirm(source) {
    const s=session; if(!s || s.finishing || s.observing || s.failed)return;
    const error=issue(s); if(error){s.status=error;render();return;}
    if(s.kind==='select') {
      const record=entries()[s.index];if(!record)return;
      selected=record.id; report('下看',`已选择「${record.name}」，尚未应用到音频`,true,source,'selected');close();return;
    }
    if(s.kind==='save') {
      try {
        const captured=Object.fromEntries(s.ids.map(({deck,track})=>[deck,s.snapshot.tracks.find(item=>item.track===track).tone]));
        const record=store.save({name:s.name,mode:s.scope==='AB'?'pair':'single',tones:s.scope==='AB'?captured:{A:captured[s.scope]}});
        selected=record.id;storageError='';report('下看',`已保存「${record.name}」；音频及已有预设保持不变`,true,source,'saved',record.id);close();
      } catch(error) {s.status=`保存失败：${error.message}；未覆盖已有预设，可修改名称后重试`;report('下看',s.status,false,source,'error');render();}
      return;
    }
    s.finishing=true;s.status='正在一次性应用并等待原生引擎回读…';render();const ticket=generation;
    try {
      const result=await tones.apply(s.targets,s.snapshot);
      if(ticket!==generation || session!==s)return;
      if(!result || typeof result.changed!=='boolean')throw new Error('未取得完整应用回执，请重新连接核对');
      report('下看',result.changed?`已应用「${s.record.name}」至 Deck ${s.scope}；播放进度保持`:'音色已与预设相同，未重复修改',true,source,result.changed?'applied':'unchanged');
      close({committed:result.changed,result,presetOperation:operation(result.changed?'applied':'unchanged')});
    } catch(error) {
      if(ticket!==generation || session!==s)return;
      s.finishing=false;s.failed=true;s.status=`${error.message}；请关闭并重新连接核对，未重发`;
      report('下看',s.status,false,source,'error');onError?.(error);render();
    }
  }
  function gesture(gesture,source='手动控制',note='') {
    const s=session;if(!s)return;
    if(s.finishing)return;
    if(gesture==='双眨'||gesture==='上看'){report(gesture,note+(s.failed?'已关闭；此前提交失败或结果未确认，请重新连接核对，未重发':'已取消本次预设操作，未发送音色修改'),true,source,s.failed?'error':'cancelled');close();return;}
    if(source==='眼动识别'&&(!eyesEnabled?.()||!environment().camera||!environment().baseline||now()-lastFace>750)) {
      s.status='当前人脸或静息校准未就绪，未执行预设操作';report(gesture,s.status,false,source,'error');render();return;
    }
    if(gesture==='长眨'){s.observing=!s.observing;report(gesture,s.observing?'进入预设观察模式':'恢复预设操作',true,source);render();return;}
    if(s.observing)return;
    if(gesture==='下看'){void confirm(source);return;}
    if(s.kind==='select'&&['左看','右看'].includes(gesture)&&entries().length) {
      s.index=(s.index+(gesture==='左看'?-1:1)+entries().length)%entries().length;
      report(gesture,`候选「${entries()[s.index].name}」，尚未选定或应用`,true,source);render();
    }
  }
  root.onclick=event=>{const button=event.target.closest('button');if(!button||button.disabled)return;
    const gestureName={scPresetPrevious:'左看',scPresetNext:'右看',scPresetCancel:'上看',scPresetConfirm:'下看',scPresetObserve:'长眨'}[button.id];
    if(gestureName){event.stopPropagation?.();gesture(gestureName);}};
  root.oninput=event=>{if(session?.kind==='save'&&event.target.id==='scPresetName')session.name=event.target.value;};
  root.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();gesture('双眨');}});
  return {
    isOpen:()=>!!session, summary,
    phase:()=>session?{action:session.kind,phase:session.failed?'error':session.finishing?'applying':session.kind==='select'?'selecting':session.kind==='save'?'saving':'preview',
      scope:session.scope,presetId:session.kind==='select'?entries()[session.index]?.id??null:session.kind==='apply'?session.record?.id??null:null,status:session.status,observing:session.observing}:null,
    open(kind,{scope,ids,snapshot}) {
      if(session || !['save','select','apply'].includes(kind))throw new Error('请先完成当前预设弹窗');
      if(storageError)throw new Error(`音色预设存储不可用：${storageError}；不会覆盖原有内容`);
      const record=entries().find(item=>item.id===selected);
      if(kind==='apply'&&!record)throw new Error('请先下看选择一个预设');
      const targets=kind==='apply'?presetTargets(record,scope,Object.fromEntries(ids.map(item=>[item.deck,item.track]))):null;
      for(const {track}of ids) {const row=snapshot?.tracks.find(item=>item.track===track);if(!row?.available)throw new Error(row?.reason||'所选轨道音色不可读取');}
      session={kind,scope,ids,snapshot:structuredClone(snapshot),coreGeneration:client._generation,record,targets,index:Math.max(0,entries().findIndex(item=>item.id===selected)),
        name:`音色预设 ${new Date().toLocaleString()}`,status:kind==='select'?`${entries().length} 个预设；选定不会立即应用`:'已读取当前真实音色；等待确认',observing:false,finishing:false,openedAt:now()};
      generation++;root.classList.toggle('hidden',false);render();onState?.(true,{summary:summary()});
      if(kind==='save')q('scPresetName').focus?.();else q('scPresetConfirm').focus?.();
    },
    gesture,
    frame(raw){lastFace=raw?now():-Infinity;},
    tick(){const s=session;if(s&&!s.finishing&&(now()-s.openedAt>120000||issue(s))){report('预设状态',s.failed?'已关闭；此前提交失败或结果未确认，请重新连接核对，未重发':'弹窗已取消（超时或会话变化），未发送修改',false,'手动控制',s.failed?'error':'cancelled');close();}},
    detach(){if(session)close();},
  };
}
