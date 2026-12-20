import test from 'node:test';
import assert from 'node:assert/strict';
import { countItems, createDepositPlan, getDepositSlots } from '../code/farming/inventory.js';

const inventory = [
  { slot: 9, name: 'wheat', count: 32 },
  { slot: 10, name: 'wheat_seeds', count: 32 },
  { slot: 11, name: 'stone', count: 64 },
  { slot: 12, name: 'minecraft:wheat', count: 5 }
];

test('counts all configured crop resources across separate inventory slots', () => {
  assert.equal(countItems(inventory, ['wheat', 'wheat_seeds']), 69);
});

test('does not prepare a chest trip before the combined threshold is reached', () => {
  const plan = createDepositPlan(inventory.slice(0, 2), ['wheat', 'wheat_seeds'], 100);
  assert.equal(plan.ready, false);
  assert.equal(plan.nextSlot, null);
});

test('deposit plan selects one inventory slot at a time after the threshold', () => {
  const plan = createDepositPlan(inventory, ['wheat', 'wheat_seeds'], 64);
  assert.equal(plan.ready, true);
  assert.deepEqual(plan.nextSlot, { slot: 9, name: 'wheat', count: 32 });
  assert.equal(getDepositSlots(inventory, ['wheat', 'wheat_seeds']).length, 3);
});
