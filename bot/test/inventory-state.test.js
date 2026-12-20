import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { InventoryState } from '../code/inventory/state.js';

const require = createRequire(import.meta.url);
const data = require('minecraft-data')('1.12.2');

test('reads player inventory and counts all farm resources across slots', () => {
  const inventory = new InventoryState(data);
  const empty = { blockId: -1 };
  const slots = Array.from({ length: 46 }, () => empty);
  slots[9] = { blockId: data.itemsByName.wheat.id, itemCount: 32, itemDamage: 0 };
  slots[10] = { blockId: data.itemsByName.wheat_seeds.id, itemCount: 32, itemDamage: 0 };
  slots[36] = { blockId: data.itemsByName.carrot.id, itemCount: 12, itemDamage: 0 };

  inventory.handlePacket('window_items', { windowId: 0, items: slots });
  assert.equal(inventory.countItems(['wheat', 'wheat_seeds']), 64);
  assert.equal(inventory.getHotbar()[0].name, 'carrot');
  assert.equal(inventory.findItem('wheat_seeds').slot, 10);
});

test('tracks chest window slots independently from player inventory', () => {
  const inventory = new InventoryState(data);
  inventory.handlePacket('open_window', {
    windowId: 2, inventoryType: 'minecraft:chest', windowTitle: 'Chest', slotCount: 27
  });
  const slots = Array.from({ length: 63 }, () => ({ blockId: -1 }));
  slots[27] = { blockId: data.itemsByName.wheat.id, itemCount: 64, itemDamage: 0 };
  inventory.handlePacket('window_items', { windowId: 2, items: slots });
  assert.equal(inventory.getWindow(2).items[27].name, 'wheat');
  inventory.handlePacket('close_window', { windowId: 2 });
  assert.equal(inventory.getWindow(2), null);
});
