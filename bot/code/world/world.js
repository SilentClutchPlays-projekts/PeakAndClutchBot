import { ChunkStore } from './chunk-store.js';
import { EntityTracker } from './entity-tracker.js';

export class WorldState {
  constructor(mcData, dimension = 0) {
    this.chunks = new ChunkStore(mcData, dimension);
    this.entities = new EntityTracker(mcData);
  }

  getBlock(position) {
    return this.chunks.getBlock(position);
  }

  isPassable(position) {
    return this.chunks.isPassable(position);
  }

  isSolid(position) {
    return this.chunks.isSolid(position);
  }

  handlePacket(name, packet) {
    if (name === 'map_chunk') this.chunks.loadChunk(packet);
    else if (name === 'unload_chunk') this.chunks.unloadChunk(packet);
    else if (name === 'block_change') {
      this.chunks.setBlockState(packet.location, packet.type);
    } else if (name === 'multi_block_change') {
      for (const record of packet.records ?? []) {
        const horizontal = Number(record.horizontalPos ?? 0);
        const position = {
          x: packet.chunkX * 16 + ((horizontal >> 4) & 0x0f),
          y: record.y,
          z: packet.chunkZ * 16 + (horizontal & 0x0f)
        };
        this.chunks.setBlockState(position, record.blockId);
      }
    }

    this.entities.handlePacket(name, packet);
  }

  setDimension(dimension) {
    this.chunks.setDimension(dimension);
    this.entities.clear();
  }
}
