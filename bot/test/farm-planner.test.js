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
