import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { QUICK_LABELS, RETIRED_BUNDLED_QUICK_MODEL_ID, emptyQuickState, installBundledQuickState } from '../src/quick-model.js';
import { loadBundledQuickState, readQuickPackage } from '../src/quick-model-store.js';
import { matchArchiveDigest, withdrawnSources } from '../src/withdrawn-source.js';
import { createHash } from 'node:crypto';

const assetUrl = new URL('../data/quick-model-default.v1.json', import.meta.url);
const asset = JSON.parse(await readFile(fileURLToPath(assetUrl), 'utf8'));
const fetchFile = async (url, options) => {
  assert.equal(url.href, assetUrl.href);
  assert.equal(options.cache, 'no-store');
  return { ok: true, json: async () => asset };
};

test('clean browser installs a usable, de-identified default without personal samples', async () => {
  const bundled = await loadBundledQuickState(fetchFile);
  const installed = installBundledQuickState(emptyQuickState(), bundled);
  const active = installed.versions.find(version => version.id === installed.activeVersionId);
  assert.equal(installed.initialVersionId, active.id);
  assert.equal(installed.datasets.length, 15);
  assert.equal(active.sourceSampleCount, 846);
  assert.equal(active.model.length, 168);
  assert(installed.datasets.every(d => d.samples.length > 0 && d.id !== 'builtin-source-15'));
  assert.deepEqual(new Set(active.model.map(sample => sample.label)), new Set(QUICK_LABELS));
  assert(installed.datasets.every(dataset => /^builtin-source-\d+$/.test(dataset.id)
    && /^内置来源 \d+$/.test(dataset.name)
    && dataset.samples.every(sample => sample.sessionId === '' && /^sample-\d+$/.test(sample.key))));
});

test('previous factory model gains the new source without duplicating a dataset', async () => {
  const bundled = await loadBundledQuickState(fetchFile);
  const id = 'builtin-quick-model-v2';
  const old = { ...bundled, datasets: bundled.datasets.slice(0, 14), versions: [{...bundled.versions[0], id}],
    initialVersionId: id, activeVersionId: id };
  const upgraded = installBundledQuickState(old, bundled);
  assert.equal(upgraded.activeVersionId, 'builtin-quick-model-v3');
  assert.equal(upgraded.initialVersionId, upgraded.activeVersionId);
  assert.equal(upgraded.datasets.length, 15);
  assert.equal(upgraded.versions.length, 1);
});

test('existing active model is preserved on startup', async () => {
  const bundled = await loadBundledQuickState(fetchFile);
  const custom = { ...bundled.versions[0], id: 'personal-model', name: 'Personal' };
  const current = { ...emptyQuickState(), versions: [custom],
    activeVersionId: custom.id, initialVersionId: custom.id };
  const installed = installBundledQuickState(current, bundled);
  assert.equal(installed.activeVersionId, custom.id);
  assert.equal(installed.versions.length, 1);
  assert.equal(installed.datasets.length, 0);
});

test('withdrawn source in a saved version or candidate is removed even after its dataset was removed', async t => {
  const fixtureId = '00000000-0000-4000-8000-000000000001';
  t.mock.method(withdrawnSources, 'has', matchArchiveDigest(createHash('sha256').update(fixtureId).digest('hex')));
  const bundled = await loadBundledQuickState(fetchFile);
  const datasets = bundled.datasets.map((d,i) => ({...d, id: 'local-' + i}));
  const old = { ...bundled.versions[0], id:'older-export', sourceUserIds:[datasets[0].id, fixtureId] };
  const raw = { ...emptyQuickState(), datasets, versions:[old], activeVersionId:old.id, initialVersionId:old.id, candidate:old };
  const clean = installBundledQuickState(raw, bundled);
  assert.deepEqual(clean.datasets, datasets);
  assert.equal(clean.versions.length, 1);
  assert.equal(clean.activeVersionId, bundled.activeVersionId);
  assert.equal(clean.initialVersionId, clean.activeVersionId);
  assert.deepEqual(clean.versions[0].sourceUserIds, datasets.map(d => d.id));
  assert.deepEqual(clean.versions[0].model, bundled.versions[0].model);
  assert.equal(clean.candidate, null);
  await assert.rejects(readQuickPackage({text: async () => JSON.stringify(raw)}), /撤回/);
});

test('old bundled model is replaced without changing a personal active model', async () => {
  const bundled = await loadBundledQuickState(fetchFile);
  const retired = { ...bundled.versions[0], id: RETIRED_BUNDLED_QUICK_MODEL_ID,
    sourceUserIds: [...bundled.datasets.map(dataset => dataset.id), 'builtin-source-15'] };
  const custom = { ...bundled.versions[0], id: 'personal-model', name: 'Personal' };
  const current = { ...emptyQuickState(), datasets: bundled.datasets,
    versions: [retired, custom], activeVersionId: custom.id,
    initialVersionId: retired.id };
  const installed = installBundledQuickState(current, bundled);
  assert.equal(installed.activeVersionId, custom.id);
  assert.equal(installed.initialVersionId, bundled.initialVersionId);
  assert(!installed.versions.some(version => version.id === retired.id));
  assert(installed.versions.some(version => version.id === custom.id));
  const retiredActive = installBundledQuickState({ ...current, activeVersionId: retired.id }, bundled);
  assert.equal(retiredActive.activeVersionId, bundled.activeVersionId);
});
