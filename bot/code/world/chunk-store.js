import { EventEmitter } from 'node:events';

const BLOCKS_PER_SECTION = 4096;
const BLOCK_LIGHT_BYTES = 2048;
const SKY_LIGHT_BYTES = 2048;
const BIOME_BYTES = 256;
const MAX_PALETTE_BITS = 8;

/**
 * Java 1.12.2 chunk store. Decodes the legacy section palette + packed-long
 * block-state format and stores only block IDs/metadata needed by this bot.
 * No prismarine-chunk, Mineflayer or other chunk package is required.
 */
export class ChunkStore extends EventEmitter {
  constructor(mcData, dimension = 0) {
    super();
    this.mcData = mcData;
    this.dimension = dimension;
    this.chunks = new Map();
    if (mcData?.version?.minecraftVersion !== '1.12.2') {
      throw new Error('The custom chunk decoder currently supports Minecraft Java 1.12.2 only.');
    }
    const blockEntries = Object.values(mcData.blocks ?? {});
    const maxBlockId = Math.max(0, ...blockEntries.map((block) => Number(block?.id ?? 0)));
    this.globalBitsPerBlock = Math.max(4, Math.ceil(Math.log2((maxBlockId + 1) * 16)));
  }

  setDimension(dimension) {
    this.dimension = Number(dimension) || 0;
    this.chunks.clear();
  }

  loadChunk(packet) {
    const { x, z, groundUp, bitMap } = packet;
    const key = chunkKey(x, z);
    const chunk = groundUp
      ? new Uint16Array(16 * BLOCKS_PER_SECTION)
      : (this.chunks.get(key) ?? new Uint16Array(16 * BLOCKS_PER_SECTION));
    const data = Buffer.isBuffer(packet.chunkData)
      ? packet.chunkData
      : Buffer.from(packet.chunkData ?? []);
    const hasSkyLight = this.dimension !== -1;
    let offset = 0;

    for (let sectionY = 0; sectionY < 16; sectionY += 1) {
      if ((bitMap & (1 << sectionY)) === 0) continue;
      const decoded = readSection(data, offset, this.globalBitsPerBlock);
      offset = decoded.offset;
      chunk.set(decoded.states, sectionY * BLOCKS_PER_SECTION);

      ensureBytes(data, offset, BLOCK_LIGHT_BYTES, 'block light');
      offset += BLOCK_LIGHT_BYTES;
      if (hasSkyLight) {
        ensureBytes(data, offset, SKY_LIGHT_BYTES, 'sky light');
        offset += SKY_LIGHT_BYTES;
      }
    }

    if (groundUp) {
      ensureBytes(data, offset, BIOME_BYTES, 'biome data');
      offset += BIOME_BYTES;
    }
    if (offset > data.length) {
      throw new Error(`Chunk ${x},${z} payload is truncated.`);
    }

    this.chunks.set(key, chunk);
    this.emit('chunk', { x, z, groundUp, bitMap });
  }

  unloadChunk(packet) {
    const x = Number(packet.chunkX ?? packet.x);
    const z = Number(packet.chunkZ ?? packet.z);
    this.chunks.delete(chunkKey(x, z));
    this.emit('unload', { x, z });
  }

  setBlockState(position, stateId) {
    const x = Math.floor(position.x);
    const y = Math.floor(position.y);
    const z = Math.floor(position.z);
    if (y < 0 || y > 255) return false;

    const chunk = this.chunks.get(chunkKey(floorDiv(x, 16), floorDiv(z, 16)));
    if (!chunk) return false;
    const index = y * 256 + mod(z, 16) * 16 + mod(x, 16);
    chunk[index] = Number(stateId) & 0xffff;
    this.emit('block', { x, y, z, block: this.getBlock({ x, y, z }) });
    return true;
  }

  getBlock(position) {
    const x = Math.floor(position.x);
    const y = Math.floor(position.y);
    const z = Math.floor(position.z);
    if (y < 0 || y > 255) return null;

    const chunk = this.chunks.get(chunkKey(floorDiv(x, 16), floorDiv(z, 16)));
    if (!chunk) return null;
    const index = y * 256 + mod(z, 16) * 16 + mod(x, 16);
    const state = chunk[index];
    const id = state >> 4;
    const metadata = state & 0x0f;
    const definition = this.mcData.blocks?.[id] ?? this.mcData.blocksById?.[id];
    if (!definition) return { id, metadata, name: 'unknown', properties: {} };

    return {
      id,
      stateId: state,
      metadata,
      name: definition.name,
      displayName: definition.displayName,
      boundingBox: definition.boundingBox,
      hardness: definition.hardness,
      diggable: definition.diggable,
      properties: { age: metadata, moisture: metadata }
    };
  }

  isPassable(position) {
    const block = this.getBlock(position);
    if (!block) return false;
    if (['water', 'flowing_water', 'lava', 'flowing_lava', 'fire', 'cactus', 'portal'].includes(block.name)) {
      return false;
    }
    return block.boundingBox === 'empty'
      || ['wheat', 'potatoes', 'carrots', 'beetroots', 'tallgrass', 'double_plant', 'deadbush'].includes(block.name);
  }

  isSolid(position) {
    const block = this.getBlock(position);
    return Boolean(block && block.boundingBox === 'block');
  }

  getLoadedChunkCount() {
    return this.chunks.size;
  }
}

function readSection(buffer, initialOffset, globalBitsPerBlock) {
  let offset = initialOffset;
  ensureBytes(buffer, offset, 1, 'section bits per block');
  const wireBitsPerBlock = buffer.readUInt8(offset);
  offset += 1;

  let palette = null;
  let bitsPerBlock = wireBitsPerBlock;
  const paletteLength = readVarInt(buffer, offset);
  offset = paletteLength.offset;

  if (wireBitsPerBlock <= MAX_PALETTE_BITS) {
    if (wireBitsPerBlock < 4 || paletteLength.value < 1) {
      throw new Error('Invalid 1.12.2 section palette header.');
    }
    palette = [];
    let cursor = offset;
    for (let i = 0; i < paletteLength.value; i += 1) {
      const entry = readVarInt(buffer, cursor);
      palette.push(entry.value);
      cursor = entry.offset;
    }
    offset = cursor;
  } else {
    bitsPerBlock = globalBitsPerBlock;
  }

  const longCountResult = readVarInt(buffer, offset);
  offset = longCountResult.offset;
  const longCount = longCountResult.value;
  const expectedLongCount = Math.ceil((BLOCKS_PER_SECTION * bitsPerBlock) / 64);
  if (!Number.isInteger(longCount) || longCount < 1 || longCount > 4096) {
    throw new Error(`Invalid chunk section long count: ${longCount}.`);
  }
  if (longCount !== expectedLongCount) {
    throw new Error(
      `Unexpected chunk section long count ${longCount}; expected ${expectedLongCount} for ${bitsPerBlock} bits per block.`
    );
  }

  ensureBytes(buffer, offset, longCount * 8, 'packed block states');
  const words = new Uint32Array(longCount * 2);
  for (let i = 0; i < longCount; i += 1) {
    const high = buffer.readUInt32BE(offset + i * 8);
    const low = buffer.readUInt32BE(offset + i * 8 + 4);
    words[i * 2] = low;
    words[i * 2 + 1] = high;
  }
  offset += longCount * 8;

  const states = new Uint16Array(BLOCKS_PER_SECTION);
  const mask = (1 << bitsPerBlock) - 1;
  for (let index = 0; index < BLOCKS_PER_SECTION; index += 1) {
    const bitIndex = index * bitsPerBlock;
    const wordIndex = bitIndex >>> 5;
    const startBit = bitIndex & 31;
    let packed = words[wordIndex] >>> startBit;
    if (startBit + bitsPerBlock > 32) {
      packed |= words[wordIndex + 1] << (32 - startBit);
    }
    const paletteIndex = packed & mask;
    const stateId = palette ? (palette[paletteIndex] ?? 0) : paletteIndex;
    states[index] = stateId & 0xffff;
  }

  return { states, offset };
}

function readVarInt(buffer, initialOffset) {
  let value = 0;
  let position = 0;
  let offset = initialOffset;

  while (true) {
    ensureBytes(buffer, offset, 1, 'VarInt');
    const byte = buffer[offset];
    offset += 1;
    value |= (byte & 0x7f) << position;

    if ((byte & 0x80) === 0) break;
    position += 7;
    if (position >= 35) throw new Error('Chunk section contains an oversized VarInt.');
  }
  return { value: value >>> 0, offset };
}

function ensureBytes(buffer, offset, count, label) {
  if (offset + count > buffer.length) {
    throw new Error(`Chunk payload ended while reading ${label} (needed ${count} bytes).`);
  }
}

function chunkKey(x, z) {
  return `${x},${z}`;
}

function floorDiv(value, divisor) {
  return Math.floor(value / divisor);
}

function mod(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}
