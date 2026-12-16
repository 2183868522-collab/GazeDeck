// End-to-end UI flow test with synthetic eye-feature streams (no camera, no MediaPipe in the loop).
// Drives the real page (?test=1) through: rest calibration → recording every gesture via the on-screen
// prompts → remaining page navigation → user profiles.
// What it proves: the app's wiring and timing logic. What it cannot prove: that real faces produce
// separable features — that needs a person in front of a camera.
//
// Usage (server must be running: ./start.sh):  node tests/browser_flow.mjs
import { launch, reporter, sleep, APP_URL } from './cdp.mjs';
import { defaultProfileV1ForTest } from '../src/profile.js';
import { NUM_FEATURES } from '../src/features.js';

const { check, finish } = reporter();
const b = await launch({ port: 9334 });
const state = () => b.evaluate('window.__eyeTest.state()');

// Runs inside the page: a 30 fps feeder that plays queued gesture frames, otherwise resting-face frames,
// and "performs" the requested gesture whenever the recording prompt says 现在：X.
const FEEDER = `(async () => {
  const syn = await import('/tests/synthetic.js');
  const rng = syn.mulberry32(7);
  // A four-channel stimulus clips near 3.2 RMS, below the 3.3 factory onset.
  // Model eyelid compression with a blink and a small accompanying head turn
  // with lateral gaze. Keep the production thresholds and other fixtures intact.
  const { FEATURE_NAMES } = await import('/src/features.js');
  const index = name => FEATURE_NAMES.indexOf(name);
  window.__q = [];
  setInterval(() => {
    const f = window.__q.shift();
    if (f) {
      const frame = f.frame;
      if (frame[index('eyeBlinkLeft')] > .8) {
        frame[index('eyeSquintLeft')] = frame[index('eyeSquintRight')] = .24;
      }
      if (Math.abs(frame[index('irisXA')]) > .1) frame[index('headYaw')] = frame[index('irisXA')] * .4;
    }
    window.__eyeTest.feed(f ? f.frame : syn.restStream(rng, 34)[0].frame, performance.now());
  }, 33);
  window.__do = label => {
    for (const s of syn.makeStream(syn.GESTURES[label](rng), rng, { restBeforeMs: 300, restAfterMs: 0 })) window.__q.push(s);
  };
  new MutationObserver(() => {
    const t = document.getElementById('prompt').textContent;
    const m = /^现在：(.+)$/.exec(t);
    if (m) window.__do(m[1]);
    if (t === '自然状态录制中…') for (let i = 0; i < 8; i++) {
      for (const s of syn.makeStream(syn.GESTURES['自然'](rng), rng, { restBeforeMs: 1500, restAfterMs: 0 })) window.__q.push(s);
    }
  }).observe(document.getElementById('prompt'), { childList: true, subtree: true, characterData: true });
  return true;
})()`;

try {
  // Seed the v0.1 profile before the first app boot creates a default IndexedDB user.
  const legacy = defaultProfileV1ForTest();
  legacy.name = '旧档案';
  legacy.samples = [{ id: 'legacy', label: '自然', durationMs: 120, createdAt: 1, frames: [0, 1, 2].map(() => Array(NUM_FEATURES).fill(0)) }];
  await b.send('Page.enable');
  const seed = await b.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.setItem('eye-gesture-control/profile/v1', JSON.stringify(${JSON.stringify(legacy)}))`,
  });
  await b.send('Page.navigate', { url: `${APP_URL}?test=1` });
  await b.waitFor(`!!window.__eyeTest`, 15000, 'test hook');
  await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seed.result.identifier });
  const migrated = await state();
  check('v0.1 data migrated to first user', migrated.user === '旧档案' && migrated.samples === 1 && migrated.users === 1,
    `${migrated.user}, ${migrated.samples} sample(s), ${migrated.users} user(s)`);
  await b.evaluate(FEEDER);
  await b.evaluate(`window.__eyeTest.setSettings({ repeats: 3, recordWindowMs: 2000 })`);
  // MIN_OFF_MS=150 reproduces the v0.2.2 behaviour (double blink split in two) for before/after comparison.
  if (process.env.MIN_OFF_MS) {
    await b.evaluate(`window.__eyeTest.setSettings({ segmenter: { ...${JSON.stringify((await import('../src/segmenter.js')).DEFAULT_SEGMENTER_SETTINGS)}, minOffMs: ${Number(process.env.MIN_OFF_MS)} } })`);
  }

  const dblClick = async sel => {
    await b.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
    await sleep(200);
    await b.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
    await sleep(200);
  };
  await b.evaluate(`document.getElementById('calibrate').click()`);
  // The migrated sample keeps the original environment active until explicitly switched.
  await b.waitFor(`document.getElementById('wbEnvironmentDialog').open`, 15000, 'new training environment');
  await dblClick('#activatePendingBaseline');
  await b.waitFor(`document.getElementById('baselineInfo').textContent.startsWith('已校准')`, 15000, 'calibration');
  check('calibration via UI', true, await b.text('baselineInfo'));

  await b.evaluate(`document.querySelector('[data-wb-step="samples"]').click()`);
  for (const label of ['自然', '长眨', '双眨', '左看', '右看']) {
    await b.evaluate(`(() => {
      const picker = document.getElementById('wbGesture');
      picker.value = ${JSON.stringify(label)};
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('status').textContent = '';
      document.querySelector('[data-wb-action="record"]').click();
    })()`);
    await b.waitFor(`document.getElementById('status').textContent.includes('录到')`, 60000, `recording ${label}`);
    const status = await b.text('status');
    const n = parseInt(/录到 (\d+)/.exec(status)[1], 10);
    const added = Number(await b.text('wbAdded'));
    const cumulative = Number(await b.text('wbCumulative'));
    check(`record「${label}」`, (label === '自然' ? n >= 5 : n === 3) && added === n && cumulative === n, status);
    if (label === '自然') {
      await b.evaluate(`document.getElementById('wbNext').click()`);
      check('next chooses a missing class without recording', await b.evaluate(`
        document.getElementById('wbGesture').value === '长眨' && window.__eyeTest.state().mode === 'idle'`));
    }
  }
  const s = await state();
  check('classifier knows all recorded labels', s.labels.length === 5, s.labels.join(','));
  const undoBefore = s.counts['右看'];
  await b.evaluate(`document.getElementById('wbUndo').click()`);
  const undoAfter = (await state()).counts['右看'];
  check('录制后「撤销」 removes one sample', undoAfter === undoBefore - 1, `${undoBefore} → ${undoAfter}`);

  const tabs = await b.evaluate(`[...document.querySelectorAll('.tabs [data-tab]')].map(button => button.dataset.tab).join(',')`);
  check('only current pages appear in navigation', tabs === 'train,settings,test,gazedeck,quick', tabs);
  const removed = await b.evaluate(`!!document.querySelector('#tab-eval, #tab-board, #tab-music')`);
  check('retired pages are removed from the DOM', !removed);

  // Second person: new user starts empty and uncalibrated; switching back restores the first user's data.
  const firstSamples = (await state()).samples;
  await b.evaluate(`document.getElementById('newUser').click()`);
  await sleep(300);
  const second = await state();
  check('new user starts empty', second.users === 2 && second.samples === 0 && !second.calibrated, `${second.user}: ${second.samples} samples`);
  const firstId = await b.evaluate(`document.getElementById('userSelect').options[0].value`);
  await b.evaluate(`(() => { const s = document.getElementById('userSelect'); s.value = ${JSON.stringify(firstId)}; s.dispatchEvent(new Event('change')); })()`);
  await sleep(300);
  const back = await state();
  check('switch back restores first user', back.user === '旧档案' && back.samples === firstSamples && back.calibrated, `${back.user}: ${back.samples} samples`);
  await b.send('Page.reload');
  await b.waitFor(`!!window.__eyeTest`, 15000, 'test hook after reload');
  const reloaded = await state();
  check('active user survives reload', reloaded.user === '旧档案' && reloaded.samples === firstSamples && reloaded.users === 2);

  // Destructive actions in the management dialog require explicit confirmation.
  await b.evaluate(`document.querySelector('[data-tab="train"]').click()`);
  await b.evaluate(`document.querySelector('#wbTrainingDetails > summary').click()`);
  const manage = async (label, action) => {
    await b.evaluate(`document.querySelector('#wbTrainingDetails button[data-manage="${label}"]').click()`);
    await b.waitFor(`document.getElementById('wbGestureMenu').open`, 2000, 'gesture menu');
    await b.evaluate(`document.querySelector('#wbGestureMenu button[data-${action}]').click()`);
    await b.waitFor(`document.getElementById('wbActionDialog').open`, 2000, 'confirm gesture action');
    await b.evaluate(`document.getElementById('wbActionAccept').click()`);
  };
  await manage('左看', 'clear');
  await b.waitFor(`!window.__eyeTest.state().counts['左看']`, 2000, 'clear samples');
  check('表格「清空」 removes that gesture\'s samples', !((await state()).counts['左看']), JSON.stringify((await state()).counts));
  await manage('上看', 'del');
  await b.waitFor(`!window.__eyeTest.state().gestures.includes('上看')`, 2000, 'delete gesture');
  check('表格「删除」 removes the gesture', !(await state()).gestures.includes('上看'), (await state()).gestures.join(','));
  await b.evaluate(`document.querySelector('[data-tab="settings"]').click()`);
  await dblClick('#resetProfile');
  check('设置「清空此用户」 empties samples and calibration', (await state()).samples === 0 && !(await state()).calibrated);
  const usersBefore = (await state()).users;
  await dblClick('#deleteUser');
  check('设置「删除此用户」 removes the user', (await state()).users === usersBefore - 1 && (await state()).user !== '旧档案', `${usersBefore} → ${(await state()).users}, now ${(await state()).user}`);

  const logLines = await b.evaluate(`[...document.querySelectorAll('#log li')].slice(0, 8).map(li => li.textContent)`);
  console.log('\nrecent log:\n  ' + logLines.join('\n  '));
} catch (e) {
  check('flow run', false, e.message);
} finally {
  check('no console errors / exceptions', b.problems.length === 0, b.problems.slice(0, 5).join(' ; '));
  b.close();
  process.exit(finish());
}
