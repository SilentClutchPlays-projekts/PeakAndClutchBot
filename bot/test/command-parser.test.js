import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../code/core/command-parser.js';

test('parses automatic farming and storage toggle', () => {
  assert.deepEqual(parseCommand('/farm wheat'), {
    type: 'farm-start', crop: 'wheat', autoStore: false, corners: null
  });
  assert.deepEqual(parseCommand('/farm wheat yes'), {
    type: 'farm-start', crop: 'wheat', autoStore: true, corners: null
  });
});

test('parses coordinate area separated by a vertical bar', () => {
  assert.deepEqual(parseCommand('/farm wheat 100 64 200|110 64 210 yes'), {
    type: 'farm-start', crop: 'wheat', autoStore: true,
    corners: [{ x: 100, y: 64, z: 200 }, { x: 110, y: 64, z: 210 }]
  });
});

test('rejects malformed area coordinates', () => {
  assert.throws(() => parseCommand('/farm wheat 100 64|110 64 210'), /exactly three whole numbers/);
});
