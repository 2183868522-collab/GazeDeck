import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountSoundCraftPanel } from '../src/soundcraft-panel.js';

// These tests exercise the real connection-panel lifecycle with engine replies
// supplied by doubles. They never connect to a running service or modify audio.
function snapshot({ project = 'fixture', epoch = 'session-1', tracks } = {}) {
  const rows = tracks || [
    { id: 1, kind: 'bus', name: 'Bus' },
    { id: 2, kind: 'midi', name: 'MIDI' },
    { id: 4, kind: 'audio', inactive: true, name: 'Inactive audio' },
    { id: 8, kind: 'audio', name: 'First audio' },
    { id: 3, kind: 'audio', name: 'Second audio' },
    { id: 12, kind: 'audio', name: 'Third audio' },
  ];
  return {
    projectName: project,
    projectPath: `C:/test-only/${project}.scraft`,
    projectKey: JSON.stringify([project, rows.map(track => track.id)]),
    playbackRateEpoch: epoch,
    tracks: rows.map(track => ({ volumeDb: 0, inactive: false, ...track })),
    playing: false, positionSeconds: 0, sampleRate: 48000,
    lengthSamples: 480000, durationSeconds: 10,
  };
}

function harness({ connected = false, openingSnapshot = null, currentSnapshot = snapshot(), hooks = {} } = {}) {
  const nodes = new Map(), calls = [], outcomes = [], formalEvents = [];
  class Node {
    constructor(id = '') {
      this.id = id; this.innerHTML = ''; this.textContent = ''; this.value = '';
      this.style = { setProperty() {} }; this.dataset = {}; this.disabled = false;
      const classes = new Set();
      this.classList = {
        add: (...names) => names.forEach(name => classes.add(name)),
        remove: (...names) => names.forEach(name => classes.delete(name)),
        toggle(name, active) { if (active ?? !classes.has(name)) classes.add(name); else classes.delete(name); },
        contains: name => classes.has(name),
      };
    }
    querySelector(selector) {
      if (!nodes.has(selector)) {
        const child = new Node(selector.startsWith('#') ? selector.slice(1) : '');
        child.parentElement = this;
        nodes.set(selector, child);
      }
      return nodes.get(selector);
    }
    querySelectorAll() { return []; }
    setAttribute(name, value) { this[name] = String(value); }
    removeAttribute(name) { delete this[name]; }
    before() {}
    append() {}
    addEventListener() {}
    focus() {}
  }
  const root = new Node();
  globalThis.document = {createElement: () => new Node()};
  globalThis.window = {addEventListener() {}};
  let liveSnapshot = currentSnapshot;
  const client = {
    connected, snapshot: openingSnapshot, busy: false, volumeStreaming: false,
    fetchImpl: () => { throw new Error('No network requests are permitted in this test'); },
    async connect() {
      calls.push('connect');
      await hooks.connect?.();
      this.snapshot = structuredClone(liveSnapshot); this.connected = true;
      return this.snapshot;
    },
    async refresh() {
      calls.push('refresh');
      await hooks.refresh?.();
      this.snapshot = structuredClone(liveSnapshot);
      return this.snapshot;
    },
    async captureAudioBaseline(bindings) {
      calls.push({ capture: { ...bindings } });
      await hooks.capture?.();
      return { projectKey: this.snapshot.projectKey, epoch: this.snapshot.playbackRateEpoch };
    },
    disconnect() { calls.push('disconnect'); this.connected = false; },
  };
  const playback = {
    snapshot: null, message: '',
    unsupported: () => false,
    reset() { this.snapshot = null; },
    async read() {
      calls.push('playback');
      const override = await hooks.playback?.();
      if (override !== undefined) return override;
      this.snapshot = {
        projectKey: client.snapshot.projectKey,
        epoch: client.snapshot.playbackRateEpoch,
        tracks: client.snapshot.tracks.filter(track => track.kind === 'audio')
          .map(track => ({ track: track.id, paused: true, position: 0 })),
      };
      return this.snapshot;
    },
  };
  const panel = mountSoundCraftPanel(root, {
    client, deckPlaybackClient: playback,
    environment: () => ({ camera: false, baseline: false, sliderSettings: {} }),
    presetStore: { load() {}, list: () => [] },
    waveformsClient: { snapshot: null, cancel() {} },
    onResult: (gesture, result, source) => outcomes.push({ gesture, ...result, source }),
    onFormalMode: value => formalEvents.push(value),
  });
  const q = id => root.querySelector(`#${id}`);
  return {
    panel, client, playback, calls, outcomes, formalEvents, q,
    changeProject(value) { liveSnapshot = value; },
    bind(deck, id) {
      const node = q(`scBind${deck}`); node.value = String(id);
      root.onchange({ target: node });
    },
    click(id) {
      const node = q(id);
      root.onclick({ target: { closest: () => node }, stopPropagation() {} });
    },
  };
}

const captures = h => h.calls.filter(call => call && typeof call === 'object').map(call => call.capture);
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const settle = () => new Promise(resolve => setImmediate(resolve));

test('one click connects, skips non-audio and inactive tracks, and enables the existing formal path', async () => {
  const h = harness();
  assert.equal(await h.panel.startRealControl(), true);
  assert.deepEqual(captures(h), [{ A: 8, B: 3 }]);
  assert.deepEqual(h.calls.slice(0, 2), ['connect', 'playback']);
  assert.deepEqual(h.formalEvents, [true]);
  assert.equal(h.panel.getSession().formalEnabled, true);
  assert.equal(h.panel.getSession().connected, true);
  assert.equal(h.panel.isOpen(), false);
  assert.equal(h.calls.includes('disconnect'), false);
});

test('one click preserves same-session manual bindings and completes a partial binding', async t => {
  for (const [a, b, expected] of [[12, 8, { A: 12, B: 8 }], ['', 12, { A: 8, B: 12 }]]) {
    await t.test(`A=${a || 'unbound'}, B=${b}`, async () => {
      const initial = snapshot();
      const h = harness({ connected: true, openingSnapshot: initial, currentSnapshot: initial });
      h.panel.open(); h.bind('A', a); h.bind('B', b);
      assert.equal(await h.panel.startRealControl(), true);
      assert.deepEqual(captures(h), [expected]);
      assert.equal(h.calls.filter(call => call === 'connect').length, 1);
    });
  }
});

test('one click pairs afresh after a project change or a new epoch at the same path', async t => {
  for (const replacement of [snapshot({ project: 'other' }), snapshot({ epoch: 'session-2' })]) {
    await t.test(replacement.projectName + '/' + replacement.playbackRateEpoch, async () => {
      const h = harness({ connected: true, openingSnapshot: snapshot(), currentSnapshot: replacement });
      h.panel.open(); h.bind('A', 12); h.bind('B', 8);
      assert.equal(await h.panel.startRealControl(), true);
      assert.deepEqual(captures(h), [{ A: 8, B: 3 }]);
    });
  }
});

test('one click refuses a project with fewer than two active audio tracks', async () => {
  const current = snapshot({ tracks: [
    { id: 1, kind: 'bus', name: 'Bus' },
    { id: 2, kind: 'audio', name: 'Only audio' },
    { id: 3, kind: 'audio', inactive: true, name: 'Disabled' },
  ] });
  const h = harness({ currentSnapshot: current });
  assert.equal(await h.panel.startRealControl(), false);
  assert.deepEqual(captures(h), []);
  assert.deepEqual(h.formalEvents, []);
  assert.equal(h.panel.getSession().formalEnabled, false);
  assert.equal(h.outcomes.at(-1).gesture, '一键开启真实控制');
  assert.equal(h.outcomes.at(-1).executed, false);
});

test('connection, playback, and initial-audio capture failures leave formal control disabled', async t => {
  for (const stage of ['connect', 'playback', 'capture']) {
    await t.test(stage, async () => {
      const h = harness({ hooks: { [stage]: async () => { throw new Error(`${stage} failed`); } } });
      assert.equal(await h.panel.startRealControl(), false);
      assert.equal(h.panel.getSession().formalEnabled, false);
      assert.deepEqual(h.formalEvents, []);
      assert.match(h.outcomes.at(-1).message, new RegExp(`${stage} failed`));
      assert.equal(h.outcomes.at(-1).executed, false);
      if (stage !== 'capture') assert.deepEqual(captures(h), []);
    });
  }
});

test('playback metadata from another project or epoch cannot enable automatic pairing', async t => {
  for (const metadata of [
    { projectKey: 'other-project', epoch: 'session-1' },
    { projectKey: snapshot().projectKey, epoch: 'other-session' },
  ]) {
    await t.test(metadata.epoch, async () => {
      const h = harness({ hooks: { playback: async () => ({ ...metadata, tracks: [{ track: 8 }, { track: 3 }] }) } });
      assert.equal(await h.panel.startRealControl(), false);
      assert.deepEqual(captures(h), []);
      assert.deepEqual(h.formalEvents, []);
    });
  }
});

test('playback confirmation requires a moving target inside a clip and never repeats the write', async t => {
  for (const {name, scope, samples, expected} of [
    {name:'A past its end while B is moving', scope:'A', samples:[[480000,1],[481000,1001]], expected:false},
    {name:'both cursors parked despite a playing transport', scope:'AB', samples:[[1,2]], expected:false},
    {name:'B wraps then advances while A is parked', scope:'AB', samples:[[0,479999],[0,100],[0,200]], expected:true},
  ]) await t.test(name, async () => {
    const model = snapshot();
    model.audioReady = true;
    for (const track of model.tracks) track.playbackRanges = [{start:0, end:480000}];
    const h = harness({currentSnapshot:model});
    await h.panel.startRealControl();
    let writes = 0, reads = 0;
    h.client.play = async () => { writes++; };
    h.playback.toggle = async track => { writes++; return {playing:true, tracks:[{track,paused:false}]}; };
    h.playback.read = async () => {
      const [a,b] = samples[Math.min(reads++,samples.length-1)];
      return {playing:true, epoch:model.playbackRateEpoch, projectKey:model.projectKey,
        tracks:[{track:8,paused:a===0,position:a},{track:3,paused:false,position:b}]};
    };
    await h.panel.runFormal('togglePlayback','手动控制','左看','',scope);
    assert.equal(writes,1);
    assert.equal(h.outcomes.at(-1).executed, expected);
    assert.match(h.outcomes.at(-1).message, expected ? /已播放/ : /播放未确认/);
    if (expected) assert.ok(reads >= 3);
  });
});

test('a moving deck with no fresh output signal reports silence without replaying', async () => {
  const model = snapshot();
  model.audioReady = true;
  for (const track of model.tracks) track.playbackRanges = [{start:0, end:480000}];
  const h = harness({currentSnapshot:model});
  await h.panel.startRealControl();
  let writes = 0;
  const reading = position => ({playing:true, epoch:model.playbackRateEpoch, projectKey:model.projectKey,
    outputBlocks:42, tracks:[{track:8, paused:false, position}, {track:3, paused:true, position:0}]});
  h.playback.toggle = async () => { writes++; return reading(1000); };
  h.playback.read = async () => reading(2000);
  await h.panel.runFormal('togglePlayback','手动控制','左看','','A');
  assert.equal(writes,1);
  assert.match(h.outcomes.at(-1).message,/暂未检测到主输出信号/);
});

test('repeated clicks share the busy guard while a connection is pending', async () => {
  const gate = deferred();
  const h = harness({ hooks: { connect: () => gate.promise } });
  const first = h.panel.startRealControl();
  assert.equal(h.panel.isBusy(), true);
  assert.equal(await h.panel.startRealControl(), false);
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(h.calls.filter(call => call === 'connect').length, 1);
  assert.deepEqual(captures(h), [{ A: 8, B: 3 }]);
  assert.deepEqual(h.formalEvents, [true]);
});

test('only the latest dialog opens when a short engine operation finishes', async () => {
  const h = harness();
  await h.panel.startRealControl();
  h.client.busy = true;
  const opened = [];
  const open = name => h.panel.openDialogAfterReceipt(() => opened.push(name), () => true, assert.fail);
  const first = open('seek');
  const latest = open('preview');
  assert.deepEqual(opened, []);
  h.client.busy = false;
  h.panel.tick();
  await Promise.all([first, latest]);
  assert.deepEqual(opened, ['preview']);
});

test('a waiting dialog cannot open after the view, session or connection changes', async t => {
  for (const change of ['view','epoch','disconnect']) {
    await t.test(change, async () => {
      const h = harness();
      await h.panel.startRealControl();
      h.client.busy = true;
      let currentView = true;
      const waiting = h.panel.openDialogAfterReceipt(assert.fail, () => currentView, assert.fail);
      if (change === 'view') currentView = false;
      if (change === 'epoch') h.client.snapshot.playbackRateEpoch = 'another-session';
      if (change === 'disconnect') h.panel.close(true);
      h.client.busy = false;
      h.panel.tick();
      await waiting;
    });
  }
});

test('leaving during connect or audio capture ignores late completion', async t => {
  for (const stage of ['connect', 'capture']) {
    await t.test(stage, async () => {
      const gate = deferred();
      const h = harness({ hooks: { [stage]: () => gate.promise } });
      const starting = h.panel.startRealControl();
      await settle();
      h.panel.close(true);
      gate.resolve();
      assert.equal(await starting, false);
      assert.equal(h.panel.getSession().formalEnabled, false);
      assert.deepEqual(h.formalEvents, []);
      assert.equal(h.panel.isOpen(), false);
      if (stage === 'connect') assert.deepEqual(captures(h), []);
    });
  }
});

test('a session changed during initial-audio capture cannot become enabled', async () => {
  let h;
  h = harness({ hooks: { capture: async () => { h.client.snapshot.playbackRateEpoch = 'replacement'; } } });
  assert.equal(await h.panel.startRealControl(), false);
  assert.equal(h.panel.getSession().formalEnabled, false);
  assert.deepEqual(h.formalEvents, []);
});

test('the original manual enable entry still uses its explicitly selected A/B tracks', async () => {
  const initial = snapshot();
  const h = harness({ connected: true, openingSnapshot: initial, currentSnapshot: initial });
  h.panel.open(); h.bind('A', 12); h.bind('B', 3);
  h.click('scEnableFormal');
  await settle();
  assert.deepEqual(captures(h), [{ A: 12, B: 3 }]);
  assert.deepEqual(h.formalEvents, [true]);
  assert.equal(h.calls.includes('refresh'), true);
  assert.equal(h.calls.includes('connect'), false);
});
