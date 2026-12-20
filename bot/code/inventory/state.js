import { EventEmitter } from 'node:events';

export class InventoryState extends EventEmitter {
  constructor(mcData) {
    super();
    this.mcData = mcData;
    this.playerSlots = [];
    this.windows = new Map();
    this.openWindow = null;
    this.selectedHotbar = 0;
  }

  handlePacket(name, packet) {
    switch (name) {
      case 'window_items':
        this.setWindowItems(packet.windowId, packet.items);
        break;
      case 'set_slot':
        this.setSlot(packet.windowId, packet.slot, packet.item);
        break;
      case 'open_window':
        this.openWindow = {
          id: packet.windowId,
          type: packet.inventoryType,
          title: packet.windowTitle,
          slotCount: packet.slotCount,
          items: []
        };
        this.windows.set(packet.windowId, this.openWindow);
        this.emit('open', this.openWindow);
        this.emit('change', { windowId: packet.windowId, kind: 'open' });
        break;
      case 'close_window':
        this.closeWindow(packet.windowId);
        break;
      case 'held_item_slot':
        this.selectedHotbar = packet.slot;
        this.emit('change', { windowId: 0, kind: 'held' });
        break;
      default:
        break;
    }
  }

  setWindowItems(windowId, slots) {
    const id = Number(windowId);
    const normalised = (slots ?? []).map((slot, index) => this.normaliseSlot(slot, index));
    if (id === 0) {
      this.playerSlots = normalised;
    } else {
      const window = this.windows.get(id) ?? {
        id,
        slotCount: 0,
        items: []
      };
      window.items = normalised;
      this.windows.set(id, window);
      if (this.openWindow?.id === id) this.openWindow = window;
      this.syncPlayerInventoryFromWindow(window);
    }
    this.emit('change', { windowId: id, kind: 'items' });
  }

  setSlot(windowId, slot, rawItem) {
    const id = Number(windowId);
    const index = Number(slot);
    if (!Number.isInteger(index) || index < 0) return;
    const value = this.normaliseSlot(rawItem, index);

    if (id === 0) {
      this.playerSlots[index] = value;
    } else if (this.windows.has(id)) {
      const window = this.windows.get(id);
      window.items[index] = value;
      if (this.openWindow?.id === id) this.openWindow = window;
      this.syncOnePlayerSlotFromWindow(window, index);
    }
    this.emit('change', { windowId: id, slot: index, kind: 'slot' });
  }

  syncPlayerInventoryFromWindow(window) {
    if (!Number.isInteger(window.slotCount)) return;
    for (let index = 0; index < 36; index += 1) {
      this.syncOnePlayerSlotFromWindow(window, window.slotCount + index);
    }
  }

  syncOnePlayerSlotFromWindow(window, windowSlot) {
    const playerSlot = windowSlot - window.slotCount + 9;
    if (playerSlot < 9 || playerSlot > 44) return;
    const item = window.items[windowSlot];
    this.playerSlots[playerSlot] = item ? { ...item, slot: playerSlot } : null;
  }

  normaliseSlot(raw, slot) {
    if (!raw || Number(raw.blockId) < 0) return null;
    const id = Number(raw.blockId);
    const definition = this.mcData.items?.[id] ?? this.mcData.itemsById?.[id];
    return {
      slot,
      id,
      name: definition?.name ?? 'unknown',
      count: Math.max(0, Number(raw.itemCount ?? 0)),
      metadata: Number(raw.itemDamage ?? 0),
      raw
    };
  }

  closeWindow(windowId) {
    const id = Number(windowId);
    this.windows.delete(id);
    if (this.openWindow?.id === id) this.openWindow = null;
    this.emit('close', id);
    this.emit('change', { windowId: id, kind: 'close' });
  }

  getPlayerInventory() {
    return this.playerSlots
      .map((item, slot) => item ? { ...item, slot } : null)
      .filter(Boolean)
      .filter((item) => item.slot >= 9 && item.slot <= 44);
  }

  getHotbar() {
    return Array.from({ length: 9 }, (_, index) => {
      const slot = 36 + index;
      const item = this.playerSlots[slot];
      return item ? { ...item, slot } : null;
    });
  }

  findItem(name) {
    const target = normalise(name);
    return this.getPlayerInventory().find((item) => item.name === target) ?? null;
  }

  countItems(names) {
    const accepted = new Set(names.map(normalise));
    return this.getPlayerInventory().reduce((sum, item) =>
      accepted.has(item.name) ? sum + item.count : sum, 0);
  }

  getWindow(windowId) {
    return this.windows.get(Number(windowId)) ?? null;
  }
}

function normalise(name) {
  return String(name).replace(/^minecraft:/, '').toLowerCase();
}
