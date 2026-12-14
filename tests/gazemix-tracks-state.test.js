import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoTracksDeckReadout, realTracksDeckReadout, tracksOperationFeedback } from '../src/gazemix-tracks-state.js';

function realFixture() {
  return {
    ready:true,
    snapshot:{projectKey:'project-1',playbackRateEpoch:'epoch-1',sampleRate:48000,lengthSamples:480000,
      durationSeconds:10,tempoBpm:128,
      tracks:[{id:7,name:'Deck A',kind:'audio',activeSourceId:13,seekEndSeconds:4.25}],
      sources:[{sourceId:13,name:'Selected music',path:'C:\\Music\\selected.wav',durationSeconds:91}]},
    playback:{projectKey:'project-1',epoch:'epoch-1',playing:true,tracks:[{track:7,paused:false,position:96000}]},
    bindings:{A:7},sourceBpm:{A:100},rate:{rate:1.2},
  };
}

test('demo readout preserves unknown metadata and distinguishes synthetic tracks', () => {
  const options = {tracks:[{name:'演示曲目 1',demo:true,duration:15,bpm:120,key:'—'}],
    decks:{A:{track:0,position:3,bpm:120,playing:true}},language:'en'};
  assert.deepEqual(demoTracksDeckReadout('A',options), {
    name:'Demo track 1',elapsed:3,duration:15,bpm:120,key:null,format:null,channels:null,playing:true,live:false,stale:false,
  });
  options.tracks[0] = {name:'local.FLAC',demo:false,duration:240,durationKnown:false,bpmKnown:false,key:'Unknown'};
  const unknown = demoTracksDeckReadout('A',options);
  assert.equal(unknown.duration,null);
  assert.equal(unknown.bpm,null);
  assert.equal(unknown.key,null);
  assert.equal(unknown.format,'FLAC');
  assert.equal(unknown.channels,null);
});

test('real readout uses active source and track endpoint, not project tempo or raw source length', () => {
  const input = realFixture();
  assert.deepEqual(realTracksDeckReadout('A',input), {
    name:'Selected music',elapsed:2,duration:4.25,bpm:120,key:null,format:'WAV',channels:null,playing:true,live:true,stale:false,
  });
  delete input.snapshot.tracks[0].seekEndSeconds;
  delete input.sourceBpm.A;
  const missing = realTracksDeckReadout('A',input);
  assert.equal(missing.duration,null);
  assert.equal(missing.bpm,null);
});

test('old epoch, disconnected and missing bindings never supply confirmed transport state', () => {
  const input=realFixture();
  input.playback.epoch='old-epoch';
  const stale=realTracksDeckReadout('A',input);
  assert.equal(stale.elapsed,null);
  assert.equal(stale.playing,null);
  assert.equal(stale.stale,true);
  input.ready=false;
  assert.equal(realTracksDeckReadout('A',input).name,'—');
  input.ready=true;input.bindings.A=8;
  assert.equal(realTracksDeckReadout('A',input).duration,null);
});

test('single clip names require the current waveform model and no metadata is invented', () => {
  const input=realFixture();
  input.snapshot.tracks[0].activeSourceId=null;
  input.waveforms={projectKey:'project-1',epoch:'epoch-1',sampleRate:48000,lengthSamples:480000,
    tracks:[{track:7,clips:[{name:'Actual clip'}]}]};
  const current=realTracksDeckReadout('A',input);
  assert.equal(current.name,'Actual clip');
  assert.equal(current.format,null);
  input.waveforms.epoch='old';
  assert.equal(realTracksDeckReadout('A',input).name,'Deck A');
});

test('only acknowledged audio operations receive success feedback', () => {
  for (const message of ['已打开 Deck A 的连续选曲。','已取消换曲','进入观察模式，音乐继续播放']) {
    assert.equal(tracksOperationFeedback({executed:true,message},{live:true}).kind,'neutral');
  }
  for (const message of ['Deck A 已播放','SoundCraft 整个工程已暂停','Deck A 已换为「Music」，时长 4.2 秒，从开头继续播放',
    '工程相对定位已确认：+2 秒；回读位置 0:02','已保留 Deck B 的位置变化 +1 秒']) {
    assert.equal(tracksOperationFeedback({executed:true,message},{live:true}).kind,'success');
  }
  assert.equal(tracksOperationFeedback({executed:true,message:'Deck A 已换为「Music」，时长 4.2 秒，从开头继续播放'},
    {live:true}).message,'A：换曲完成');
  assert.equal(tracksOperationFeedback({executed:true,message:'工程相对定位已确认：+2 秒；回读位置 0:02'},
    {live:true}).message,'AB：定位已确认');
  assert.equal(tracksOperationFeedback({executed:true,message:'SoundCraft 整个工程已暂停'},
    {live:true}).message,'AB：暂停已确认');
  assert.equal(tracksOperationFeedback({executed:true,message:'Deck B 已播放'},
    {live:true}).message,'B：播放已确认');
  assert.equal(tracksOperationFeedback({executed:false,message:'Deck A 已播放'},{live:true}).kind,'error');
  assert.equal(tracksOperationFeedback({executed:true,message:'结果未确认：Deck A 已播放'},{live:true}).kind,'error');
  assert.equal(tracksOperationFeedback({executed:true,message:'Deck A 已装载「Music」，从起点保持暂停'},{live:true}).kind,'neutral');
  assert.equal(tracksOperationFeedback({executed:true,message:'Deck A 已装载「Music」，从起点保持暂停'},{live:false}).kind,'success');
});

test('English feedback remains concise and does not leak Chinese result text', () => {
  const playback=tracksOperationFeedback({executed:true,message:'SoundCraft 整个工程已播放（A/B 共用播放头）'},
    {scope:'AB',live:true,language:'en'});
  assert.deepEqual(playback,{message:'AB: play confirmed',kind:'success'});
  const failure=tracksOperationFeedback({executed:false,message:'操作可能已执行，请重新连接核对'},
    {scope:'A',live:true,language:'en'});
  assert.deepEqual(failure,{message:'Execution unconfirmed',kind:'error'});
  assert.doesNotMatch(tracksOperationFeedback({executed:true,message:'已打开工程定位弹窗'},
    {language:'en'}).message,/[\u3400-\u9fff]/u);
});
