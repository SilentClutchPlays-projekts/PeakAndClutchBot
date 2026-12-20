import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFarmPlan } from '../code/farming/farm-planner.js';

function makeWorld(blocks) {
  const map = new Map(blocks.map(({ x, y, z, name, properties }) => [
    `${x},${y},${z}`, { name, properties }
  ]));
  return { getBlock: (pos) => map.get(`${pos.x},${pos.y},${pos.z}`) ?? { name: 'air' } };
}

test('farm planner selects only mature wheat growing on detected farmland', () => {
  const world = makeWorld([
    { x: 0, y: 63, z: 0, name: 'farmland' },
    { x: 1, y: 63, z: 0, name: 'farmland' },
    { x: 0, y: 64, z: 0, name: 'wheat', properties: { age: 7 } },
    { x: 1, y: 64, z: 0, name: 'wheat', properties: { age: 4 } }
  ]);
  const plan = buildFarmPlan({
    world,
    playerPosition: { x: 0.5, y: 64, z: 0.5 },
    cropName: 'wheat'
  });
  assert.equal(plan.area.farmlandCount, 2);
  assert.equal(plan.harvestTargets.length, 1);
  assert.deepEqual(plan.resourceNames, ['wheat', 'wheat_seeds']);
});

test('manual coordinates limit the plan to farmland and crops inside the requested cuboid', () => {
  const world = makeWorld([
    { x: 100, y: 63, z: 200, name: 'farmland' },
    { x: 101, y: 63, z: 200, name: 'farmland' },
    { x: 102, y: 63, z: 200, name: 'farmland' },
    { x: 100, y: 64, z: 200, name: 'wheat', properties: { age: 7 } },
    { x: 101, y: 64, z: 200, name: 'wheat', properties: { age: 7 } },
    { x: 102, y: 64, z: 200, name: 'wheat', properties: { age: 7 } }
  ]);
  const plan = buildFarmPlan({
    world,
    playerPosition: { x: 100.5, y: 64, z: 200.5 },
    cropName: 'wheat',
    corners: [
      { x: 101, y: 63, z: 200 },
      { x: 100, y: 63, z: 200 }
    ]
  });

  assert.equal(plan.area.farmlandCount, 2);
  assert.equal(plan.harvestTargets.length, 2);
  assert.deepEqual(plan.area.bounds, {
    minX: 100, maxX: 101, minY: 63, maxY: 63, minZ: 200, maxZ: 200
  });
});

test('rejects manual farm areas that exceed the configured block limit', () => {
  const world = { getBlock: () => ({ name: 'air' }) };
  assert.throws(() => buildFarmPlan({
    world,
    playerPosition: { x: 0, y: 64, z: 0 },
    cropName: 'wheat',
    corners: [
      { x: 0, y: 0, z: 0 },
      { x: 99, y: 0, z: 99 }
    ],
    maxBlocks: 4096
  }), /too large/);
});
