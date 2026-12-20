import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EntityTracker } from '../code/world/entity-tracker.js';

const require = createRequire(import.meta.url);
const data = require('minecraft-data')('1.12.2');

test('tracks wheat item entities, updates their position and removes after pickup', () => {
  const tracker = new EntityTracker(data);
  tracker.handlePacket('spawn_entity', {
    entityId: 42, type: 2, x: 1.5, y: 64.2, z: -3.5
  });
  tracker.handlePacket('entity_metadata', {
    entityId: 42,
    metadata: [{
      key: 6,
      type: 5,
      value: {
        blockId: data.itemsByName.wheat.id,
        itemCount: 3,
        itemDamage: 0
      }
    }]
  });

  tracker.handlePacket('rel_entity_move', {
    entityId: 42, dX: 32, dY: 0, dZ: -16
  });
  const drops = tracker.getItemDrops(['wheat']);
  assert.equal(drops.length, 1);
  assert.equal(drops[0].item.name, 'wheat');
  assert.equal(drops[0].item.count, 3);
  assert.equal(drops[0].x, 2.5);
  assert.equal(drops[0].z, -4);

  tracker.handlePacket('collect', { collectedEntityId: 42 });
  assert.equal(tracker.getItemDrops().length, 0);
});

test('removes dropped items on the actual 1.12.2 entity_destroy packet', () => {
  const tracker = new EntityTracker(data);
  tracker.handlePacket('spawn_entity', {
    entityId: 11, type: 2, x: 0, y: 64, z: 0
  });
  tracker.handlePacket('entity_metadata', {
    entityId: 11,
    metadata: [{
      key: 6,
      type: 5,
      value: { blockId: data.itemsByName.stone.id, itemCount: 1, itemDamage: 0 }
    }]
  });
  tracker.handlePacket('entity_destroy', { entityIds: [11] });
  assert.equal(tracker.getItemDrops().length, 0);
});

test('ignores non-item entities and filters unrelated item drops', () => {
  const tracker = new EntityTracker(data);
  tracker.handlePacket('spawn_entity', {
    entityId: 10, type: 60, x: 0, y: 64, z: 0
  });
  tracker.handlePacket('spawn_entity', {
    entityId: 11, type: 2, x: 0, y: 64, z: 0
  });
  tracker.handlePacket('entity_metadata', {
    entityId: 11,
    metadata: [{
      key: 6,
      type: 5,
      value: { blockId: data.itemsByName.stone.id, itemCount: 1, itemDamage: 0 }
    }]
  });
  assert.equal(tracker.getItemDrops(['wheat']).length, 0);
});
