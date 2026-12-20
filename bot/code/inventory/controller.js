export class InventoryController {
  constructor(protocol, inventory, world, config) {
    this.protocol = protocol;
    this.inventory = inventory;
    this.world = world;
    this.config = config;
    this.actionNumber = 0;
  }

  selectHotbar(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot > 8) {
      throw new RangeError('Hotbar slot must be between 0 and 8.');
    }
    this.protocol.write('held_item_slot', { slot });
    this.inventory.selectedHotbar = slot;
  }

  async ensureHotbarItem(itemName) {
    const target = normalise(itemName);
    const hotbar = this.inventory.getHotbar();
    const existing = hotbar.find((item) => item?.name === target);
    if (existing) {
      this.selectHotbar(existing.slot - 36);
      return existing;
    }

    const source = this.inventory.findItem(target);
    if (!source || source.slot < 9 || source.slot > 35) {
      throw new Error(`No ${target} in the main inventory or hotbar.`);
    }

    const hotbarIndex = this.inventory.selectedHotbar ?? 0;
    const before = this.inventory.playerSlots[source.slot];
    const updated = this.waitForCondition(
      () => this.inventory.getHotbar()[hotbarIndex]?.name === target,
      2000
    );
    this.protocol.write('window_click', {
      windowId: 0,
      slot: source.slot,
      mouseButton: hotbarIndex,
      action: this.nextAction(),
      mode: 2,
      item: before?.raw ?? emptySlot()
    });

    await updated;
    const result = this.inventory.getHotbar()[hotbarIndex];
    if (!result || result.name !== target) {
      throw new Error(`Could not move ${target} into the hotbar.`);
    }
    this.selectHotbar(hotbarIndex);
    return result;
  }

  async openChest(position) {
    const block = this.world.getBlock(position);
    if (!block || !['chest', 'trapped_chest'].includes(block.name)) {
      throw new Error(`No loaded chest block at ${position.x} ${position.y} ${position.z}.`);
    }
    if (!this.protocol.position) throw new Error('Player position is not known.');

    const openPromise = waitForEvent(this.inventory, 'open', 5000);
    this.protocol.write('block_place', {
      location: { x: position.x, y: position.y, z: position.z },
      direction: 1,
      hand: 0,
      cursorX: 0.5,
      cursorY: 0.5,
      cursorZ: 0.5
    });
    const [window] = await openPromise;

    if (!this.inventory.getWindow(window.id)?.items?.length) {
      await this.waitForCondition(
        () => Boolean(this.inventory.getWindow(window.id)?.items?.length),
        5000
      );
    }
    const loadedWindow = this.inventory.getWindow(window.id);
    if (!loadedWindow?.items?.length) {
      throw new Error('The chest window opened but no inventory contents arrived.');
    }
    return loadedWindow;
  }

  async depositResources(resourceNames) {
    const chestPosition = this.config.farming.storageChest;
    if (!chestPosition) throw new Error('farming.storageChest is not configured.');

    const window = await this.openChest(chestPosition);
    const windowId = window.id;
    const chestSlots = Number(window.slotCount);
    let deposited = 0;

    try {
      // Player main inventory (9..35) and hotbar (36..44) follow chest slots.
      for (let playerSlot = 9; playerSlot <= 44; playerSlot += 1) {
        const windowSlot = chestSlots + (playerSlot - 9);
        const liveWindow = this.inventory.getWindow(windowId);
        const current = liveWindow?.items?.[windowSlot];
        if (!current || !resourceNames.includes(current.name)) continue;

        await this.shiftClick(windowId, windowSlot, current);
        const updated = this.inventory.getWindow(windowId)?.items?.[windowSlot];
        const remaining = updated?.name === current.name ? updated.count : 0;
        if (remaining >= current.count) {
          throw new Error(`Storage chest did not accept ${current.name}; it may be full.`);
        }
        deposited += current.count - remaining;
      }
    } finally {
      this.protocol.write('close_window', { windowId });
      this.inventory.closeWindow(windowId);
    }

    return deposited;
  }

  async shiftClick(windowId, slot, item) {
    const beforeCount = item.count;
    const updated = this.waitForCondition(() => {
      const current = this.inventory.getWindow(windowId)?.items?.[slot];
      return !current || current.name !== item.name || current.count < beforeCount;
    }, 2500);

    this.protocol.write('window_click', {
      windowId,
      slot,
      mouseButton: 0,
      action: this.nextAction(),
      mode: 1,
      item: item.raw ?? emptySlot()
    });
    await updated;
  }

  nextAction() {
    this.actionNumber = (this.actionNumber + 1) & 0x7fff;
    return this.actionNumber;
  }

  waitForCondition(predicate, timeoutMs = 1000) {
    return waitForCondition(this.inventory, predicate, timeoutMs);
  }
}

function normalise(name) {
  return String(name).replace(/^minecraft:/, '').toLowerCase();
}

function emptySlot() {
  return { blockId: -1 };
}

function waitForEvent(emitter, eventName, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(eventName, onEvent);
      reject(new Error(`Timed out waiting for ${eventName}.`));
    }, timeoutMs);
    timer.unref?.();

    function onEvent(...args) {
      clearTimeout(timer);
      emitter.off(eventName, onEvent);
      resolve(args);
    }

    emitter.once(eventName, onEvent);
  });
}

function waitForCondition(emitter, predicate, timeoutMs) {
  if (predicate()) return Promise.resolve(true);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off('change', onChange);
      reject(new Error('Timed out waiting for the expected inventory update.'));
    }, timeoutMs);
    timer.unref?.();

    function onChange() {
      if (!predicate()) return;
      clearTimeout(timer);
      emitter.off('change', onChange);
      resolve(true);
    }

    emitter.on('change', onChange);
  });
}
