import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { InventoryState } from '../code/inventory/state.js';
import { InventoryController } from '../code/inventory/controller.js';

const require = createRequire(import.meta.url);
const data = require('minecraft-data')('1.12.2');

function rawItem(name, count) {
  return {
    blockId: data.itemsByName[name].id,
    itemCount: count,
    itemDamage: 0
  };
}

function makeInventory() {
  const inventory = new InventoryState(data);
  const items = Array.from({ length: 46 }, () => ({ blockId: -1 }));
  items[9] = rawItem('wheat_seeds', 32);
  items[10] = rawItem('wheat', 32);
  items[36] = rawItem('stone', 64);
  inventory.handlePacket('window_items', { windowId: 0, items });
  return inventory;
}

test('moves the requested seed into the selected hotbar slot and waits for that slot update', async () => {
  const inventory = makeInventory();
  const writes = [];
  const protocol = {
    write(name, fields) {
      writes.push({ name, fields });
      if (name !== 'window_click' || fields.mode !== 2) return;

      const source = inventory.playerSlots[fields.slot];
      const hotbarSlot = 36 + fields.mouseButton;
      const previousHotbar = inventory.playerSlots[hotbarSlot];
      inventory.handlePacket('set_slot', {
        windowId: 0,
        slot: fields.slot,
        item: previousHotbar?.raw ?? { blockId: -1 }
      });
      inventory.handlePacket('set_slot', {
        windowId: 0,
        slot: hotbarSlot,
        item: source.raw
      });
    }
  };
  const controller = new InventoryController(protocol, inventory, {}, {});

  const item = await controller.ensureHotbarItem('wheat_seeds');
  assert.equal(item.name, 'wheat_seeds');
  assert.equal(inventory.getHotbar()[0].name, 'wheat_seeds');
  assert.ok(writes.some((entry) => entry.name === 'held_item_slot' && entry.fields.slot === 0));
});

test('deposits matching stacks one slot at a time and waits for each source slot to empty', async () => {
  const inventory = makeInventory();
  const clickedSlots = [];
  const chestWindowId = 5;
  const chestSlotCount = 27;
  const protocol = {
    online: true,
    position: { x: 10, y: 65, z: 10 },
    write(name, fields) {
      if (name === 'block_place') {
        inventory.handlePacket('open_window', {
          windowId: chestWindowId,
          inventoryType: 'minecraft:chest',
          windowTitle: 'Chest',
          slotCount: chestSlotCount
        });
        const items = Array.from({ length: 63 }, () => ({ blockId: -1 }));
        items[27] = rawItem('wheat_seeds', 32);
        items[28] = rawItem('wheat', 32);
        inventory.handlePacket('window_items', { windowId: chestWindowId, items });
      }

      if (name === 'window_click' && fields.mode === 1) {
        clickedSlots.push(fields.slot);
        const window = inventory.getWindow(fields.windowId);
        const source = window.items[fields.slot];
        const destination = window.items.findIndex((item, index) =>
          index < chestSlotCount && (!item || item.name === source.name)
        );
        const existing = window.items[destination];
        const moved = existing
          ? { ...existing.raw, itemCount: existing.count + source.count }
          : source.raw;

        inventory.handlePacket('set_slot', {
          windowId: chestWindowId,
          slot: destination,
          item: moved
        });
        inventory.handlePacket('set_slot', {
          windowId: chestWindowId,
          slot: fields.slot,
          item: { blockId: -1 }
        });
      }
    }
  };
  const world = { getBlock: () => ({ name: 'chest' }) };
  const config = { farming: { storageChest: { x: 10, y: 64, z: 10 } } };
  const controller = new InventoryController(protocol, inventory, world, config);

  const deposited = await controller.depositResources(['wheat', 'wheat_seeds']);
  assert.equal(deposited, 64);
  assert.deepEqual(clickedSlots, [27, 28]);
  assert.equal(inventory.getWindow(chestWindowId), null);
  assert.equal(inventory.countItems(['wheat', 'wheat_seeds']), 0);
});
