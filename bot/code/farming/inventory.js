import { normaliseName } from './crops.js';

export function countItems(inventory, itemNames) {
  const accepted = new Set(itemNames.map(normaliseName));
  return inventory.reduce((total, item) => {
    if (!item || !accepted.has(normaliseName(item.name))) return total;
    const count = Number(item.count ?? 0);
    return total + (Number.isFinite(count) && count > 0 ? count : 0);
  }, 0);
}

export function getDepositSlots(inventory, itemNames) {
  const accepted = new Set(itemNames.map(normaliseName));
  return inventory.flatMap((item, index) => {
    if (!item || !accepted.has(normaliseName(item.name))) return [];
    const count = Number(item.count ?? 0);
    if (!Number.isFinite(count) || count <= 0) return [];
    return [{ slot: Number.isInteger(item.slot) ? item.slot : index, name: normaliseName(item.name), count }];
  });
}

export function createDepositPlan(inventory, itemNames, threshold = 64) {
  const total = countItems(inventory, itemNames);
  const slots = getDepositSlots(inventory, itemNames);
  const ready = total >= threshold;
  return {
    total,
    threshold,
    ready,
    slots: ready ? slots : [],
    nextSlot: ready ? (slots[0] ?? null) : null
  };
}
