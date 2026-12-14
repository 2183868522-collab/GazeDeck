import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instrumentEnvelope } from '../src/gazemix-waveforms.js';

test('LCD waveform fill keeps unavailable material gaps clear', () => {
  const markup = instrumentEnvelope([
    null, [-0.5, 0.5], [-0.25, 0.25], null, [-1, 1], [-0.5, 0.5], null,
  ], { width: 700, top: 0, bottom: 100 });
  const fills = [...markup.matchAll(/<path data-mix-wave-fill d="([^"]+)"/g)].map(match => match[1]);
  assert.equal(fills.length, 2);
  assert.equal(fills[0], 'M150.00 25.00L250.00 37.50L250.00 62.50L150.00 75.00Z');
  assert.equal(fills[1], 'M450.00 0.00L550.00 25.00L550.00 75.00L450.00 100.00Z');
  assert.match(markup, /data-mix-wave-trace d="M150\.00 25\.00L250\.00 37\.50M450\.00 0\.00L550\.00 25\.00/);
});
