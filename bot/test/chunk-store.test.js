import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ChunkStore } from '../code/world/chunk-store.js';

const require = createRequire(import.meta.url);
const data = require('minecraft-data')('1.12.2');

function writeVarInt(value) {
  const bytes = [];
  let current = value >>> 0;
  while (current > 0x7f) {
    bytes.push((current & 0x7f) | 0x80);
    current >>>= 7;
  }
  bytes.push(current);
  return Buffer.from(bytes);
}

function encodeSection(blocks, bitsPerBlock = 4, includeSky = true) {
  const palette = [0];
  for (const { stateId } of blocks) {
    if (!palette.includes(stateId)) palette.push(stateId);
  }
  const paletteIndex = new Map(palette.map((state, index) => [state, index]));
  const longCount = Math.ceil((4096 * bitsPerBlock) / 64);
  const words = new Uint32Array(longCount * 2);

  for (const { index, stateId } of blocks) {
    const bitIndex = index * bitsPerBlock;
    const wordIndex = bitIndex >>> 5;
    const startBit = bitIndex & 31;
    const value = paletteIndex.get(stateId);
    words[wordIndex] |= value << startBit;
    if (startBit + bitsPerBlock > 32) {
      words[wordIndex + 1] |= value >>> (32 - startBit);
    }
  }

  const header = [
    Buffer.from([bitsPerBlock]),
    writeVarInt(palette.length),
    ...palette.map(writeVarInt),
    writeVarInt(longCount)
  ];
  const packed = Buffer.alloc(longCount * 8);
  for (let i = 0; i < longCount; i += 1) {
    packed.writeUInt32BE(words[i * 2 + 1], i * 8);
    packed.writeUInt32BE(words[i * 2], i * 8 + 4);
  }

  return Buffer.concat([
    ...header,
    packed,
    Buffer.alloc(2048), // block light
    ...(includeSky ? [Buffer.alloc(2048)] : [])
  ]);
}

function encodeGlobalSection(blocks, bitsPerBlock = 12, includeSky = true) {
  const longCount = Math.ceil((4096 * bitsPerBlock) / 64);
  const words = new Uint32Array(longCount * 2);

  for (const { index, stateId } of blocks) {
    const bitIndex = index * bitsPerBlock;
    const wordIndex = bitIndex >>> 5;
    const startBit = bitIndex & 31;
    words[wordIndex] |= stateId << startBit;
    if (startBit + bitsPerBlock > 32) {
      words[wordIndex + 1] |= stateId >>> (32 - startBit);
    }
  }

  const packed = Buffer.alloc(longCount * 8);
  for (let i = 0; i < longCount; i += 1) {
    packed.writeUInt32BE(words[i * 2 + 1], i * 8);
    packed.writeUInt32BE(words[i * 2], i * 8 + 4);
  }

  return Buffer.concat([
    Buffer.from([bitsPerBlock]),
    writeVarInt(0),
    writeVarInt(longCount),
    packed,
    Buffer.alloc(2048),
    ...(includeSky ? [Buffer.alloc(2048)] : [])
  ]);
}

function makeChunkPacket() {
  const farmlandState = (data.blocksByName.farmland.id << 4) | 7;
  const wheatState = (data.blocksByName.wheat.id << 4) | 7;
  const section3 = encodeSection([{ index: 15 * 256, stateId: farmlandState }]);
  const section4 = encodeSection([{ index: 0, stateId: wheatState }]);

  return {
    x: 0,
    z: 0,
    groundUp: true,
    bitMap: (1 << 3) | (1 << 4),
    chunkData: Buffer.concat([section3, section4, Buffer.alloc(256)]),
    blockEntities: []
  };
}

test('decodes 1.12.2 section palettes and packed longs into block IDs/metadata', () => {
  const world = new ChunkStore(data, 0);
  world.loadChunk(makeChunkPacket());

  const farmland = world.getBlock({ x: 0, y: 63, z: 0 });
  const wheat = world.getBlock({ x: 0, y: 64, z: 0 });

  assert.equal(farmland.name, 'farmland');
  assert.equal(wheat.name, 'wheat');
  assert.equal(wheat.properties.age, 7);
  assert.equal(world.getLoadedChunkCount(), 1);
});

test('decodes global-palette values that cross packed 32-bit word boundaries', () => {
  const world = new ChunkStore(data, -1);
  const wheatState = (data.blocksByName.wheat.id << 4) | 7;
  const section = encodeGlobalSection([
    { index: 2, stateId: wheatState },
    { index: 3, stateId: wheatState },
    { index: 4, stateId: wheatState }
  ], 12, false);
  const packet = {
    x: 0,
    z: 0,
    groundUp: true,
    bitMap: 1,
    chunkData: Buffer.concat([section, Buffer.alloc(256)]),
    blockEntities: []
  };
  world.loadChunk(packet);

  assert.equal(world.getBlock({ x: 2, y: 0, z: 0 }).name, 'wheat');
  assert.equal(world.getBlock({ x: 3, y: 0, z: 0 }).properties.age, 7);
  assert.equal(world.getBlock({ x: 4, y: 0, z: 0 }).name, 'wheat');
});

test('rejects truncated palette and packed section payloads', () => {
  const world = new ChunkStore(data, 0);
  // Valid palette header and expected long-count, but no packed long data.
  const truncated = Buffer.from([4, 1, 0, 0x80, 0x02]);
  assert.throws(() => world.loadChunk({
    x: 0, z: 0, groundUp: true, bitMap: 1, chunkData: truncated
  }), /ended while reading packed block states/i);
});

test('unloads a chunk from the world cache', () => {
  const world = new ChunkStore(data, 0);
  world.loadChunk(makeChunkPacket());
  world.unloadChunk({ x: 0, z: 0 });
  assert.equal(world.getLoadedChunkCount(), 0);
  assert.equal(world.getBlock({ x: 0, y: 63, z: 0 }), null);
});
