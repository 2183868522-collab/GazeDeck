import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPresetsReadout, presetToneReadout} from '../src/gazemix-presets-state.js';

const tone = (low=0, amount=0, enabled=false) => ({eq:{enabled:true,low,mid:0,high:0},
  effects:Object.fromEntries(['reverb','delay','chorus'].map(effect => [effect,{enabled,amount}]))});
const single = {id:'one',name:'Single tone',mode:'single',tones:{A:tone(2,.4,true)}};
const pair = {id:'pair',name:'Separate tones',mode:'pair',tones:{A:tone(2,.4,true),B:tone(-1,.25,true)}};

test('native readouts preserve missing data instead of substituting demo defaults', () => {
  const state = buildPresetsReadout({live:true,ready:false,selected:single,currentTones:{A:tone()}});
  assert.equal(state.decks.A.current,null);
  assert.equal(state.changes,null);
  assert.equal(state.status.label,'未连接');
  assert.equal(presetToneReadout({low:0,mid:0,high:0,effects:{}},{live:true}),null);
  assert.equal(presetToneReadout(tone(0,40,true),{live:true}),null);
});

test('single presets use their general tone for B and both native AB targets', () => {
  const input={live:true,ready:true,selected:single,currentTones:{A:tone(),B:tone()}};
  const b=buildPresetsReadout({...input,scope:'B'});
  assert.equal(b.decks.B.pending.eq.low,2);
  assert.equal(b.decks.A.pending,null);
  const ab=buildPresetsReadout({...input,scope:'AB'});
  assert.equal(ab.changes.eq,2);
  assert.equal(ab.changes.fx,6);
  assert.equal(ab.decks.B.pending.effects.delay.amount,.4);
  assert.notEqual(ab.decks.A.pending,ab.decks.B.pending);
});

test('pair presets preserve separate AB tones and reject single targets', () => {
  const input={live:true,ready:true,selected:pair,currentTones:{A:tone(),B:tone()}};
  const ab=buildPresetsReadout({...input,scope:'AB'});
  assert.equal(ab.decks.A.pending.eq.low,2);
  assert.equal(ab.decks.B.pending.eq.low,-1);
  const b=buildPresetsReadout({...input,scope:'B'});
  assert.equal(b.selected.compatible,false);
  assert.equal(b.decks.B.pending,null);
  assert.equal(b.changes,null);
});

test('demo percentages convert once and retain its stricter preset compatibility', () => {
  const demo = {low:1,mid:0,high:-1,effects:Object.fromEntries(['reverb','delay','chorus'].map(key => [key,{enabled:false,amount:40}]))};
  assert.equal(presetToneReadout(demo).effects.reverb.amount,.4);
  const state=buildPresetsReadout({scope:'AB',selected:single,currentTones:{A:demo,B:demo}});
  assert.equal(state.selected.compatible,false);
  assert.equal(state.decks.A.pending,null);
});

test('effective native preview preserves disabled absent-plugin baseline like the apply dialog', () => {
  const requested=tone(5,.7,false);requested.eq.enabled=false;
  const record={id:'off',name:'Off',mode:'single',tones:{A:requested}};
  const input={live:true,ready:true,selected:record,currentTones:{A:tone(0,.2,false)}};
  const empty=buildPresetsReadout({...input,currentInserts:{A:[]}});
  assert.equal(empty.decks.A.pending.eq.low,0);
  assert.equal(empty.decks.A.pending.effects.reverb.amount,.2);
  assert.equal(empty.changes.identical,true);
  const unknown=buildPresetsReadout(input);
  assert.equal(unknown.decks.A.pending.eq.low,5);
  assert.equal(unknown.decks.A.pending.effects.reverb.amount,.7);
});

test('selection, saving and matching tone never masquerade as acknowledged application', () => {
  const input={live:true,ready:true,selected:single,currentTones:{A:single.tones.A}};
  for (const action of ['select','save']) {
    const state=buildPresetsReadout({...input,operation:{executed:true,message:'Stored locally',
      presetOperation:{action,phase:action==='select'?'selected':'saved',presetId:'one',scope:'A'}}});
    assert.equal(state.status.kind,'neutral');
    assert.equal(state.status.label,'未应用');
    assert.equal(state.feedback.kind,'neutral');
  }
});

test('only a matching scoped apply acknowledgement may show confirmed; stale scope and failures cannot', () => {
  const operation={executed:true,message:'Native acknowledgement',presetOperation:{action:'apply',phase:'applied',presetId:'one',scope:'A'}};
  const input={live:true,ready:true,selected:single,currentTones:{A:single.tones.A},operation};
  assert.equal(buildPresetsReadout(input).status.kind,'success');
  assert.notEqual(buildPresetsReadout({...input,scope:'B',currentTones:{B:single.tones.A}}).status.kind,'success');
  assert.notEqual(buildPresetsReadout({...input,operation:{...operation,executed:false}}).status.kind,'success');
  assert.equal(buildPresetsReadout({...input,currentTones:{A:tone()}}).status.label,'当前已不同');
  assert.equal(buildPresetsReadout({...input,operation:{executed:false,message:'Unconfirmed',presetOperation:{...operation.presetOperation,phase:'error'}}}).status.kind,'error');
});

test('native apply errors remain visible after disarming without retaining stale current parameters', () => {
  const input={live:true,ready:false,selected:single,currentTones:{A:single.tones.A}};
  const failure={action:'apply',phase:'error',presetId:'one',scope:'A'};
  for (const detail of [
    {popup:failure},
    {operation:{executed:false,message:'Result may be unconfirmed',presetOperation:failure}},
  ]) {
    const state=buildPresetsReadout({...input,...detail});
    assert.equal(state.status.kind,'error');
    assert.equal(state.status.label,'结果待核对');
    assert.equal(state.decks.A.current,null);
    assert.equal(state.changes,null);
  }
  assert.equal(buildPresetsReadout(input).status.label,'未连接');
  const unrelated=buildPresetsReadout({...input,operation:{executed:false,message:'Other scope failed',
    presetOperation:{...failure,scope:'B'}}});
  assert.equal(unrelated.status.label,'未连接');
});

test('English output localizes controls and state without leaking untranslated native result text', () => {
  const state=buildPresetsReadout({language:'en',live:true,ready:true,selected:single,currentTones:{A:tone()},
    operation:{executed:true,message:'已选择预设',presetOperation:{action:'select',phase:'selected',presetId:'one',scope:'A'}}});
  for (const value of [state.status.label,state.status.detail,state.changes.label,state.changes.detail,state.feedback.message]) {
    assert.doesNotMatch(value,/[\u3400-\u9fff]/u);
  }
  const partial=buildPresetsReadout({scope:'AB',live:true,ready:true,selected:pair,currentTones:{A:tone()}});
  assert.equal(partial.changes,null);
  assert.equal(partial.decks.B.current,null);
  assert.equal(buildPresetsReadout({popup:{phase:'preview'}}).status.label,'待确认');
  assert.equal(buildPresetsReadout({popup:{kind:'presetApply',scope:'A'}}).status.label,'待确认');
});
