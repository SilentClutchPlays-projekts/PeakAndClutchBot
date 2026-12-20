import { EventEmitter } from 'node:events';

export class EntityTracker extends EventEmitter {
  constructor(mcData) {
    super();
    this.mcData = mcData;
    this.entities = new Map();
  }

  handlePacket(name, packet) {
    switch (name) {
      case 'spawn_entity':
        this.spawnObject(packet);
        break;
      case 'entity_metadata':
        this.updateMetadata(packet);
        break;
      case 'entity_teleport':
        this.move(packet.entityId, packet.x, packet.y, packet.z);
        break;
      case 'rel_entity_move':
      case 'entity_move_look':
        this.moveRelative(packet);
        break;
      case 'entity_destroy':
        for (const id of packet.entityIds ?? []) this.remove(id, 'destroyed');
        break;
      case 'collect':
        this.remove(packet.collectedEntityId, 'collected');
        break;
      default:
        break;
    }
  }

  spawnObject(packet) {
    // In the 1.12.2 object entity registry, type 2 is an item entity.
    const entity = {
      id: packet.entityId,
      type: packet.type,
      isItem: Number(packet.type) === 2,
      x: packet.x,
      y: packet.y,
      z: packet.z,
      item: null
    };
    this.entities.set(entity.id, entity);
    this.emit('spawn', entity);
  }

  updateMetadata(packet) {
    const entity = this.entities.get(packet.entityId);
    if (!entity) return;
    const metadata = packet.metadata ?? [];
    for (const entry of metadata) {
      if (entity.isItem && entry.key === 6 && entry.value?.blockId >= 0) {
        entity.item = this.resolveItem(entry.value);
      }
    }
    this.emit('update', entity);
  }

  resolveItem(stack) {
    const definition = this.mcData.items?.[stack.blockId]
      ?? this.mcData.itemsById?.[stack.blockId];
    return {
      id: stack.blockId,
      name: definition?.name ?? 'unknown',
      count: Math.max(0, Number(stack.itemCount ?? 0)),
      metadata: Number(stack.itemDamage ?? 0)
    };
  }

  move(id, x, y, z) {
    const entity = this.entities.get(id);
    if (!entity) return;
    Object.assign(entity, { x, y, z });
    this.emit('update', entity);
  }

  moveRelative(packet) {
    const entity = this.entities.get(packet.entityId);
    if (!entity) return;
    entity.x += Number(packet.dX ?? 0) / 32;
    entity.y += Number(packet.dY ?? 0) / 32;
    entity.z += Number(packet.dZ ?? 0) / 32;
    this.emit('update', entity);
  }

  remove(id, reason = 'removed') {
    const entity = this.entities.get(id);
    if (!entity) return;
    this.entities.delete(id);
    this.emit('remove', { entity, reason });
  }

  getItemDrops(itemNames = null) {
    const accepted = itemNames ? new Set(itemNames) : null;
    return [...this.entities.values()].filter((entity) =>
      entity.isItem && entity.item?.count > 0
      && (!accepted || accepted.has(entity.item.name))
    );
  }

  clear() {
    this.entities.clear();
  }
}
