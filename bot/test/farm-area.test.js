import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFarmArea, findConnectedFarmland, areaFromCorners } from '../code/farming/area-detector.js';

function makeWorld(blocks) {
  const map = new Map(blocks.map(({ x, y, z, name }) => [`${x},${y},${z}`, { name }]));
  return { getBlock: (pos) => map.get(`${pos.x},${pos.y},${pos.z}`) ?? { name: 'air' } };
}

test('auto-detect finds farmland within 3 blocks and expands through touching blocks', () => {
  const world = makeWorld([
    { x: 0, y: 63, z: 0, name: 'farmland' },
    { x: 1, y: 63, z: 0, name: 'farmland' },
    { x: 2, y: 63, z: 0, name: 'minecraft:farmland' },
    { x: 2, y: 63, z: 1, name: 'farmland' },
    { x: 5, y: 63, z: 5, name: 'farmland' }
  ]);
  const area = detectFarmArea(world, { x: 0.5, y: 64, z: 0.5 }, 3);
  assert.equal(area.positions.length, 4);
  assert.deepEqual(area.bounds, { minX: 0, maxX: 2, minY: 63, maxY: 63, minZ: 0, maxZ: 1 });
});

test('connected area uses only edge-touching farmland, not diagonal blocks', () => {
  const world = makeWorld([
    { x: 0, y: 63, z: 0, name: 'farmland' },
    { x: 1, y: 63, z: 1, name: 'farmland' }
  ]);
  assert.equal(findConnectedFarmland(world, { x: 0, y: 63, z: 0 }).positions.length, 1);
});

test('manual corners create an inclusive bounding cuboid regardless of order', () => {
  const area = areaFromCorners({ x: 10, y: 65, z: 20 }, { x: 2, y: 64, z: 4 });
  assert.deepEqual(area.bounds, { minX: 2, maxX: 10, minY: 64, maxY: 65, minZ: 4, maxZ: 20 });
});

test('marks a connected farm as truncated when it exceeds the scan limit', () => {
  const world = makeWorld([
    { x: 0, y: 63, z: 0, name: 'farmland' },
    { x: 1, y: 63, z: 0, name: 'farmland' },
    { x: 2, y: 63, z: 0, name: 'farmland' }
  ]);
  const area = findConnectedFarmland(world, { x: 0, y: 63, z: 0 }, 2);
  assert.equal(area.positions.length, 2);
  assert.equal(area.truncated, true);
});
