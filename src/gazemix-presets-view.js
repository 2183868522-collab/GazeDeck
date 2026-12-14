// Tone-preset presentation only. The host owns selection, storage, snapshots,
// parameter transactions and acknowledgement; this view never changes audio.
import { presetsArtwork } from './gazemix-presets-artwork.js';

import { digits, make } from './gazemix-lcd-readout.js';
const gestures = {up:'上看',left:'左看',down:'下看',right:'右看'};
const MINT = '#a8cbe3', LILAC = '#e9dafb', AMBER = '#e5c794';
const INK = '#f2f2ec', MUTED = '#c5cace', CURRENT = '#c5cace';
const finite = value => typeof value === 'number' && Number.isFinite(value);
const words = {
  zh:{title:'音色预设',selected:'所选预设',none:'尚未选择',single:'单轨通用',pair:'双轨配对',
    target:'应用目标',separate:'两轨分别应用',same:'同一音色应用两轨',changes:'变化摘要',
    noChanges:'暂无可比参数',readFirst:'待读取当前音色',chooseCompare:'选择后显示变化',status:'应用状态',notApplied:'未应用',
    unchanged:'声音保持原样',parameter:'参数',current:'当前',pending:'待应用',eq:'EQ 开关',
    on:'开启',off:'关闭',reverb:'混响',delay:'延迟',chorus:'合唱',toneOnly:'仅更新 EQ 与 FX',
    preserve:'音量与播放位置保持不变',otherUnchanged:'保持当前音色 · 不参与本次应用',
    library:'本地预设',demoLibrary:'演示预设',items:'项',storageError:'预设存储不可用',
    home:['返回主界面'],save:['保存当前','音色'],choose:['选择预设'],apply:['核对并','应用'],
    observe:'观察模式',working:'处理中',unavailable:'待读取',sameTone:'与预设一致'},
  en:{title:'Tone Presets',selected:'Selected preset',none:'No preset selected',single:'Single',pair:'Paired',
    target:'Apply to',separate:'Separate A/B tones',same:'Same tone on A / B',changes:'Changes',
    noChanges:'No comparison available',readFirst:'Read current tone first',chooseCompare:'Choose a preset to compare',status:'Apply status',notApplied:'Not applied',
    unchanged:'Audio is unchanged',parameter:'Parameter',current:'Current',pending:'To apply',eq:'EQ',
    on:'On',off:'Off',reverb:'Reverb',delay:'Delay',chorus:'Chorus',toneOnly:'EQ and FX only',
    preserve:'Volume and position are preserved',otherUnchanged:'Tone unchanged · outside this operation',
    library:'Local presets',demoLibrary:'Demo presets',items:'saved',storageError:'Preset storage unavailable',
    home:['Return to Home'],save:['Save Current','Tone'],choose:['Choose Preset'],apply:['Review and','Apply'],
    observe:'Observation',working:'Working',unavailable:'Not read',sameTone:'Matches preset'},
};

function label(parent,x,y,size=16,fill=INK,anchor='start') {
  return make(parent,'text',{x,y,'font-size':size,fill,'font-weight':600,'text-anchor':anchor});
}
function html(parent,tag,className=''){
  const element=parent.ownerDocument.createElement(tag);
  if(className)element.className=className;
  parent.append(element);return element;
}
function attr(node,key,value) {
  if (node && node.getAttribute(key)!==String(value)) node.setAttribute(key,String(value));
}
function text(node,value) {
  if (node && node.textContent!==String(value)) node.textContent=String(value);
}
function fontSize(node,value) {
  if(node.getAttribute('font-size')!==String(value)){
    attr(node,'font-size',value);delete node.dataset.fullValue;
  }
}
function bounded(node,value,width) {
  if (!node) return;
  const full=String(value ?? '—');
  if (node.dataset.fullValue===full && node.dataset.width===String(width)) return;
  node.dataset.fullValue=full;node.dataset.width=String(width);
  attr(node,'aria-label',full);
  text(node,full);
  const measure=()=>{
    try { const actual=node.getComputedTextLength?.();if(actual>0)return actual; } catch { /* hidden variant */ }
    const size=Number(node.getAttribute('font-size'))||16;
    return Array.from(node.textContent).reduce((sum,ch)=>sum+(/[^\u0000-\u00ff]/u.test(ch)?size:size*.57),0);
  };
  const chars=Array.from(full);
  let low=0,high=chars.length;
  if(measure()<=width)return;
  while(low<high){const mid=Math.ceil((low+high)/2);text(node,chars.slice(0,mid).join('')+'…');if(measure()<=width)low=mid;else high=mid-1;}
  text(node,chars.slice(0,low).join('')+'…');
}
function badge(parent,x,y,size=27) {
  return {rect:make(parent,'rect',{x,y,width:size,height:size,rx:5}),text:label(parent,x+size/2,y+size*.78,size*.78,'#182129','middle')};
}
function paintBadge(item,deck) {
  attr(item.rect,'fill',deck==='A'?MINT:LILAC);attr(item.text,'fill',deck==='A'?'#182129':'#251e2f');text(item.text,deck);
}
const eqFormat=value=>finite(value)?(value>0?'+':'')+value.toFixed(1).replace('-','−'):'—';
const mixFormat=value=>finite(value)?String(Number((value*100).toFixed(1))):'—';
const compactLabels = {
  en:{
    'Preset storage unavailable':'Storage error','Observation mode':'Observation',
    'Invalid preset data':'Invalid preset','Incompatible target':'Incompatible',
    'Awaiting confirmation':'To confirm','Waiting for readout':'Not read',
    'Current tone differs':'Tone changed','Result unconfirmed':'Unconfirmed',
    'Operation incomplete':'Incomplete','Choose a preset':'Choose preset',
    'Not connected':'Offline','Saving preset':'Saving',
    'No comparison available':'No comparison','Choose a preset to compare':'Choose a preset',
    'Read current tone first':'Read current tone',
    'The current tone is unchanged':'Tone unchanged',
    'The selected parameters already match the current tone':'Already matches',
    'Existing presets were not overwritten':'Presets retained',
    'Gaze commands are suspended':'Gaze paused',
    'Close the dialog and check the current state':'Close and check status',
    'Check the current state before trying again':'Check status and retry',
    'Connect to read native tone parameters':'Connect to read tones',
    'Native tone parameters are unavailable':'Tone data unavailable',
    'Invalid parameter values were not displayed':'Invalid values hidden',
    'Choose a preset compatible with this target':'Choose a matching preset',
    'Waiting for the audio-engine response':'Waiting for audio',
    'Reading current tone parameters':'Reading tone data',
    'Parameter comparison only; audio is unchanged':'Preview only',
    'Selection does not apply audio changes':'Selection only',
    'Saving the current tone does not change audio':'Saving tone only',
    'Wait for the current operation to finish':'Please wait',
    'Current parameters are unknown; comparison is unavailable':'No current values',
    'The native audio operation was acknowledged':'Audio confirmed',
    'Demo tone settings were confirmed':'Demo tone confirmed',
    'The last apply was acknowledged; current parameters now differ':'Tone changed since apply',
    'The previous supported tone change was restored':'Previous tone restored',
  },
  zh:{
    '预设存储不可用':'存储异常','预设不可读取':'预设异常','请选择预设':'待选择',
    '结果待核对':'待核对','操作未完成':'未完成','目标不兼容':'不兼容','当前已不同':'音色已变',
  },
};
const compactReadout = (value,locale) => compactLabels[locale][value] || value;
let instance=0;

export function mountPresetsView(host,{onGesture,language=globalThis.document?.documentElement.lang}={}) {
  const prefix='mixpresets'+ ++instance+'-';
  host.innerHTML=presetsArtwork.replace(/\bid="([^"]+)"/g,(_,id)=>`id="${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g,(_,id)=>`url(#${prefix}${id})`)
    .replace(/\bhref="#([^"]+)"/g,(_,id)=>`href="#${prefix}${id}"`);
  const board=host.firstElementChild;
  const blocks=Object.fromEntries([...board.querySelectorAll('[data-presets-block]')].map(node=>[node.dataset.presetsBlock,node]));
  const zones=[...board.querySelectorAll('[data-mix-nav="inner"]')];
  const doc=board.ownerDocument;
  let model={scope:'A',language,live:false,ready:false,decks:{A:{},B:{}}}, destroyed=false;
  const compact=html(host,'section','mix-presets-compact');
  const compactControls=html(compact,'div','mix-presets-compact-controls');
  const compactButtons={};
  for(const side of ['up','left','down','right']){
    const button=html(compactControls,'button');button.type='button';
    button.dataset.presetsGesture=side;compactButtons[side]=button;
  }
  const compactInfo=html(compact,'section','mix-presets-compact-info');
  const compactTitle=html(compactInfo,'h2');
  const compactSelectedCaption=html(compactInfo,'p','mix-presets-compact-caption');
  const compactSelected=html(compactInfo,'strong','mix-presets-compact-name');
  const compactMetadata=html(compactInfo,'p','mix-presets-compact-metadata');
  const compactStatusNode=html(compactInfo,'p','mix-presets-compact-status');
  const compactStatusDetail=html(compactInfo,'p','mix-presets-compact-detail');
  const compactChanges=html(compactInfo,'p','mix-presets-compact-changes');
  const compactDecks=html(compact,'div','mix-presets-compact-decks');
  const compactCards={};
  for(const deck of ['A','B']){
    const article=html(compactDecks,'article','mix-presets-compact-card');article.dataset.deck=deck;
    const title=html(article,'h3');
    const eq=html(article,'p','mix-presets-compact-caption');
    const table=html(article,'table');
    const header=html(html(table,'thead'),'tr');
    const heads=[html(header,'th'),html(header,'th'),html(header,'th')];heads.forEach(node=>node.scope='col');
    const body=html(table,'tbody'),rows=[];
    for(let i=0;i<6;i++){
      const tr=html(body,'tr'),label=html(tr,'th');label.scope='row';
      rows.push({label,current:html(tr,'td'),pending:html(tr,'td')});
    }
    compactCards[deck]={article,title,eq,table,heads,rows};
  }
  const compactContext=html(compact,'p','mix-presets-compact-context');
  const compactStorage=html(compact,'p','mix-presets-compact-storage');
  const media=doc.defaultView?.matchMedia?.('(max-width:760px)');
  function renderVisibility(){
    attr(board,'aria-hidden',String(!!media?.matches));
    attr(compact,'aria-hidden',String(!media?.matches));
  }
  media?.addEventListener?.('change',renderVisibility);
  const chosen={caption:label(blocks.identity,501,337,12.5,MUTED),name:label(blocks.identity,501,374,31),
    badge:make(blocks.identity,'rect',{x:501,y:388,width:83,height:21,rx:4,fill:'#223d37'}),
    type:label(blocks.identity,542.5,402.5,11.5,'#a9c8ba','middle')};
  const target={caption:label(blocks.scope,773,337,12.5,MUTED),value:label(blocks.scope,773,375,26),detail:label(blocks.scope,773,402,13,MUTED)};
  const change={caption:label(blocks.changes,952,337,12.5,MUTED),value:label(blocks.changes,952,373,16,AMBER),detail:label(blocks.changes,952,402,14,'#bfd0c5')};
  const state={caption:label(blocks.status,1131,337,12.5,MUTED),dot:make(blocks.status,'circle',{cx:1137,cy:364,r:3.5,fill:AMBER}),
    value:label(blocks.status,1150,376,28,AMBER),detail:label(blocks.status,1131,402,13,MUTED)};
  const context={badge:badge(blocks.context,509,772,25),name:label(blocks.context,546,791,18,LILAC),
    value:label(blocks.context,705,791,13.5,MUTED),pairTitle:label(blocks.context,510,790,15),pairDetail:label(blocks.context,692,790,13.5,MUTED)};
  const storage=label(blocks.storage,1065,791,13,MUTED);

  function createCard(block,paired,deck){
    const [labelX,currentX,pendingX,headerX]=paired?(deck==='A'?[393,610,747,395]:[874,1080,1217,870]):[414,765,1110,410];
    const card={block,paired,deck,badge:badge(block,headerX,445),name:label(block,headerX+39,466,paired?21:23),
      eq:label(block,paired?headerX:1268,paired?491:465,paired?12.5:14,MUTED,paired?'start':'end'),
      parameter:label(block,labelX,(paired?520:507)-10,13.5,MUTED),current:label(block,currentX,(paired?520:507)-10,14,CURRENT,'middle'),
      pending:label(block,pendingX,(paired?520:507)-10,14,AMBER,'middle'),rows:[]};
    const top=paired?520:507;
    make(block,'path',{d:`M${paired?(deck==='A'?332:857):332} ${top}H${paired?(deck==='A'?823:1348):1348}`,stroke:'#647783','stroke-opacity':.35,'stroke-width':.8});
    const baselines=paired?[546,580,614,655,689,723]:[539,575,611,653,689,725];
    for(let i=0;i<6;i++){
      const baseline=baselines[i],x1=paired?(deck==='A'?320:845):320,x2=paired?(deck==='A'?835:1360):1360;
      if(i%2===0)make(block,'rect',{x:x1,y:baseline-28,width:x2-x1,height:33,fill:deck==='A'?MINT:LILAC,'fill-opacity':.025,'data-row-shade':''});
      if(i===3)make(block,'path',{d:`M${x1+12} ${baseline-34}H${x2-12}`,stroke:'#647783','stroke-opacity':.3,'stroke-width':.8});
      const row={baseline,index:i,dot:make(block,'circle',{cx:labelX-12,cy:baseline-10,r:2.5,fill:AMBER,opacity:0}),label:label(block,labelX,baseline-2,paired?17:19)};
      for(const [key,center]of [['current',currentX],['pending',pendingX]]){
        const g=make(block,'g',{'data-preset-value':`${key}.${i}`});
        row[key]={g,center,digits:make(g,'g'),unit:label(g,center+32,baseline-2,12,CURRENT),
          enabled:make(g,'rect',{x:center-65,y:baseline-22,width:36,height:23,rx:4,fill:'#263330'}),
          state:label(g,center-47,baseline-6,12,MUTED,'middle')};
      }
      card.rows.push(row);
    }
    return card;
  }
  const cards=[createCard(blocks['parameters-single'],false,'A'),createCard(blocks['parameters-A'],true,'A'),createCard(blocks['parameters-B'],true,'B')];

  function enabledFor(side){
    const acceptsInput = !model.busy && !model.reading || side !== 'up' && model.dialogsWhileBusy;
    let enabled=!!onGesture&&!model.observing&&!model.popup&&acceptsInput;
    if(side!=='up'&&model.live&&!model.ready)enabled=false;
    if(side==='right'&&(!model.selected||model.selected.compatible===false))enabled=false;
    if(side==='left'&&model.storageError)enabled=false;
    return enabled;
  }
  function renderCompact(scope,w,statusLabel,changeText,changeDetail,library){
    const pair=scope==='AB';
    attr(compact,'lang',String(model.language||'').startsWith('en')?'en':'zh-CN');
    attr(compact,'data-status-kind',model.status?.kind||'neutral');
    text(compactTitle,`${w.title} · Deck ${scope}`);
    text(compactSelectedCaption,w.selected);text(compactSelected,model.selected?.name||w.none);
    const type=model.selected?(model.selected.mode==='pair'?w.pair:w.single):'—';
    text(compactMetadata,`${w.target}: Deck ${pair?'A + B':scope} · ${type}`);
    text(compactStatusNode,statusLabel);text(compactStatusDetail,model.status?.detail||w.unchanged);
    text(compactChanges,`${w.changes}: ${model.changes?.label||changeText} · ${model.changes?.detail||changeDetail}`);
    for(const side of Object.keys(compactButtons)){
      const key=side==='up'?'home':side==='left'?'save':side==='down'?'choose':'apply';
      text(compactButtons[side],w[key].join(' '));compactButtons[side].disabled=!enabledFor(side);
    }
    for(const deck of ['A','B']){
      const item=compactCards[deck],data=model.decks?.[deck]||{},show=pair||scope===deck;
      item.article.hidden=!show;
      if(!show)continue;
      text(item.title,`Deck ${deck} · ${data.name||'—'}`);
      const on=value=>typeof value==='boolean'?(value?w.on:w.off):'—';
      text(item.eq,`${w.eq}: ${on(data.current?.eq?.enabled)} → ${on(data.pending?.eq?.enabled)}`);
      [w.parameter,w.current,w.pending].forEach((value,index)=>text(item.heads[index],value));
      for(let i=0;i<6;i++){
        const row=item.rows[i],effect=i>=3,key=effect?['reverb','delay','chorus'][i-3]:['low','mid','high'][i];
        text(row.label,effect?w[key]:['LOW','MID','HIGH'][i]);
        const before=effect?data.current?.effects?.[key]:data.current?.eq?.[key];
        const after=effect?data.pending?.effects?.[key]:data.pending?.eq?.[key];
        const valueText=value=>effect
          ?value&&finite(value.amount)&&typeof value.enabled==='boolean'?`${on(value.enabled)} · ${mixFormat(value.amount)}%`:'—'
          :finite(value)?`${eqFormat(value)} dB`:'—';
        text(row.current,valueText(before));text(row.pending,valueText(after));
        const known=effect?before&&after:finite(before)&&finite(after);
        const changed=known&&(effect?before.enabled!==after.enabled||Math.abs(before.amount-after.amount)>.00001:Math.abs(before-after)>.00001);
        row.pending.classList.toggle('is-changed',!!changed);
      }
    }
    const other=scope==='A'?'B':'A';
    text(compactContext,pair?`${w.toneOnly} · ${w.preserve}`:`Deck ${other} · ${model.decks?.[other]?.name||'—'}: ${w.otherUnchanged}`);
    text(compactStorage,library);
  }

  function renderCard(card,deck,w){
    const data=model.decks?.[deck]||{},color=deck==='A'?MINT:LILAC;
    paintBadge(card.badge,deck);
    bounded(card.name,data.name||'—',card.paired?300:390);
    const eqState=tone=>typeof tone?.eq?.enabled==='boolean'?(tone.eq.enabled?w.on:w.off):'—';
    bounded(card.eq,`${w.eq}: ${eqState(data.current)} → ${eqState(data.pending)}`,card.paired?380:360);
    text(card.parameter,w.parameter);text(card.current,w.current);text(card.pending,w.pending);
    card.rows.forEach(row=>{
      const i=row.index,effect=i>=3,key=effect?['reverb','delay','chorus'][i-3]:['low','mid','high'][i];
      const before=effect?data.current?.effects?.[key]:data.current?.eq?.[key];
      const after=effect?data.pending?.effects?.[key]:data.pending?.eq?.[key];
      const known=effect?before&&after:finite(before)&&finite(after);
      const changed=known&&(effect?before.enabled!==after.enabled||Math.abs(before.amount-after.amount)>.00001:Math.abs(before-after)>.00001);
      attr(row.dot,'opacity',changed?1:0);
      text(row.label,effect?w[key]:['LOW','MID','HIGH'][i]);attr(row.label,'fill',effect?INK:color);
      for(const column of ['current','pending']){
        const part=row[column],value=column==='current'?before:after;
        const ink=column==='pending'&&changed?AMBER:CURRENT;
        digits(part.digits,effect?mixFormat(value?.amount):eqFormat(value),part.center+(effect?9:-10),row.baseline-25,ink);
        text(part.unit,effect?'%':'dB');attr(part.unit,'x',part.center+(effect?50:32));attr(part.unit,'fill',ink);
        attr(part.enabled,'visibility',effect?'visible':'hidden');attr(part.state,'visibility',effect?'visible':'hidden');
        if(effect){
          const enabled=typeof value?.enabled==='boolean'?value.enabled:null;
          attr(part.enabled,'fill',ink===AMBER?'#403b29':enabled?'#293b34':'#263330');
          text(part.state,enabled===null?'—':enabled?w.on:w.off);attr(part.state,'fill',enabled?ink:MUTED);
        }
      }
    });
    if(!card.paired){
      const glass=board.querySelector('[data-presets-solo-glass]');
      attr(glass,'fill',`url(#${prefix}tracks-glass-${deck.toLowerCase()})`);
      for(const shade of card.block.querySelectorAll('[data-row-shade]'))attr(shade,'fill',color);
    }
  }
  function render(){
    const scope=['A','B','AB'].includes(model.scope)?model.scope:'A',pair=scope==='AB';
    const locale=String(model.language||'').toLowerCase().startsWith('en')?'en':'zh',w=words[locale];
    attr(board,'lang',locale==='en'?'en':'zh-CN');attr(board,'data-control-scope',scope);
    attr(board,'aria-label',`${w.title} · Deck ${scope}`);
    attr(board,'data-status-kind',model.status?.kind||'neutral');
    board.querySelectorAll('[data-presets-layout]').forEach(node=>{
      attr(node,'aria-hidden',String(pair?node.dataset.presetsLayout!=='pair':node.dataset.presetsLayout!=='single'));
    });
    renderVisibility();
    board.classList.toggle('is-observing',!!model.observing);board.classList.toggle('is-busy',!!model.busy||!!model.popup);
    text(chosen.caption,w.selected);fontSize(chosen.name,model.selected?31:locale==='en'?22:25);
    bounded(chosen.name,model.selected?.name||w.none,222);
    const type=model.selected?.mode==='pair'?w.pair:w.single;
    text(chosen.type,model.selected?type:'—');attr(chosen.badge,'opacity',model.selected?1:.45);
    text(target.caption,w.target);text(target.value,pair?'Deck A + B':`Deck ${scope}`);
    bounded(target.detail,pair?(model.selected?.mode==='single'?w.same:w.separate):model.decks?.[scope]?.name||'—',132);
    text(change.caption,w.changes);
    const diff=model.changes, fullChanges=diff?.label||w.noChanges;
    const compactChanges=locale==='en'&&diff
      ?diff.identical?'No changes':`EQ: ${diff.eq} changes`:compactReadout(fullChanges,locale);
    const hasCurrent=pair?model.decks?.A?.current&&model.decks?.B?.current:model.decks?.[scope]?.current;
    const emptyDetail=!model.selected&&hasCurrent?w.chooseCompare:model.reading?w.unavailable:w.readFirst;
    const fullDetail=diff?.detail||emptyDetail;
    const compactDetail=locale==='en'&&diff
      ?diff.identical?'Parameters match':!diff.fx?'FX unchanged':diff.fxOn===diff.fx?`${diff.fx} FX on`:diff.fxOff===diff.fx?`${diff.fx} FX off`:`${diff.fx} FX changed`
      :compactReadout(fullDetail,locale);
    bounded(change.value,compactChanges,132);bounded(change.detail,compactDetail,132);
    attr(change.value,'aria-label',fullChanges);attr(change.detail,'aria-label',fullDetail);
    text(state.caption,w.status);fontSize(state.value,locale==='en'?18:24);
    const statusLabel=model.status?.label||(model.observing?w.observe:model.busy?w.working:w.notApplied);
    const statusDetail=model.status?.detail||w.unchanged;
    const statusInk=model.status?.kind==='success'?MINT:model.status?.kind==='error'?'#f2a18c':AMBER;
    bounded(state.value,compactReadout(statusLabel,locale),108);attr(state.value,'aria-label',statusLabel);
    attr(state.value,'fill',statusInk);attr(state.dot,'fill',statusInk);
    bounded(state.detail,compactReadout(statusDetail,locale),139);attr(state.detail,'aria-label',statusDetail);
    cards.forEach(card=>renderCard(card,card.paired?card.deck:scope==='B'?'B':'A',w));
    for(const item of [context.badge.rect,context.badge.text,context.name,context.value])attr(item,'visibility',pair?'hidden':'visible');
    for(const item of [context.pairTitle,context.pairDetail])attr(item,'visibility',pair?'visible':'hidden');
    if(pair){text(context.pairTitle,w.toneOnly);bounded(context.pairDetail,w.preserve,325);}
    else{
      const other=scope==='A'?'B':'A';paintBadge(context.badge,other);
      bounded(context.name,model.decks?.[other]?.name||'—',146);attr(context.name,'fill',other==='A'?MINT:LILAC);
      bounded(context.value,w.otherUnchanged,310);
    }
    const count=Number.isSafeInteger(model.count)&&model.count>=0?String(model.count):'—';
    const library=model.storageError?w.storageError:`${model.live?w.library:w.demoLibrary}: ${count} ${w.items}`;
    bounded(storage,library,168);
    attr(storage,'fill',model.storageError?'#f2a18c':MUTED);
    for(const zone of zones){
      const side=zone.dataset.side;
      const key=side==='up'?'home':side==='left'?'save':side==='down'?'choose':'apply';
      const lines=w[key];
      zone.querySelectorAll('[data-presets-nav-line]').forEach((node,i)=>text(node,lines[i]||''));
      const enabled=enabledFor(side);
      attr(zone,'aria-disabled',String(!enabled));attr(zone,'tabindex',enabled?0:-1);attr(zone,'aria-label',lines.join(' '));
      zone.dataset.deckCommand=gestures[side];
    }
    renderCompact(scope,w,statusLabel,fullChanges,fullDetail,library);
  }
  function activate(event){
    const zone=event.target.closest?.('[data-mix-nav="inner"]');
    if(!zone||!board.contains(zone)||zone.getAttribute('aria-disabled')!=='false')return;
    if(event.type==='keydown'){
      if(!['Enter',' '].includes(event.key)||event.repeat)return;
      event.preventDefault();
    }
    event.stopPropagation();onGesture?.(gestures[zone.dataset.side]);
  }
  function activateCompact(event){
    const button=event.target.closest?.('[data-presets-gesture]');
    if(!button||!compact.contains(button)||button.disabled||!enabledFor(button.dataset.presetsGesture))return;
    event.stopPropagation();onGesture?.(gestures[button.dataset.presetsGesture]);
  }
  board.addEventListener('click',activate);board.addEventListener('keydown',activate);
  compact.addEventListener('click',activateCompact);
  function setModel(next={}){model={...next};render();}
  function destroy(){
    destroyed=true;board.removeEventListener('click',activate);board.removeEventListener('keydown',activate);
    compact.removeEventListener('click',activateCompact);media?.removeEventListener?.('change',renderVisibility);compact.remove();
  }
  doc.fonts?.ready?.then(()=>{
    if(destroyed)return;
    board.querySelectorAll('[data-full-value]').forEach(node=>delete node.dataset.fullValue);render();
  }).catch(()=>{});
  render();
  return {board,setModel,destroy};
}
