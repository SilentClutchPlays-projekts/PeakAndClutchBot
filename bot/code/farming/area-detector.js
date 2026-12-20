import { normaliseName } from './crops.js';

const NEIGHBOURS = [
  [1, 0], [-1, 0], [0, 1], [0, -1]
];

function blockAt(world, position) {
  return world.getBlock(position);
}

export function isFarmland(block) {
  return normaliseName(block?.name) === 'farmland';
}

export function getBounds(positions) {
  if (!positions.length) return null;
  return positions.reduce((bounds, pos) => ({
    minX: Math.min(bounds.minX, pos.x), maxX: Math.max(bounds.maxX, pos.x),
    minY: Math.min(bounds.minY, pos.y), maxY: Math.max(bounds.maxY, pos.y),
    minZ: Math.min(bounds.minZ, pos.z), maxZ: Math.max(bounds.maxZ, pos.z)
  }), {
    minX: positions[0].x, maxX: positions[0].x,
    minY: positions[0].y, maxY: positions[0].y,
    minZ: positions[0].z, maxZ: positions[0].z
  });
}

export function areaFromCorners(first, second) {
  const min = (key) => Math.min(first[key], second[key]);
  const max = (key) => Math.max(first[key], second[key]);
  return {
    source: 'manual',
    bounds: {
      minX: min('x'), maxX: max('x'),
      minY: min('y'), maxY: max('y'),
      minZ: min('z'), maxZ: max('z')
    }
  };
}

export function isInsideBounds(position, bounds) {
  return position.x >= bounds.minX && position.x <= bounds.maxX
    && position.y >= bounds.minY && position.y <= bounds.maxY
    && position.z >= bounds.minZ && position.z <= bounds.maxZ;
}

export function findConnectedFarmland(world, seed, maxBlocks = 4096) {
  if (!isFarmland(blockAt(world, seed))) return { positions: [], bounds: null, truncated: false };
  if (!Number.isInteger(maxBlocks) || maxBlocks < 1) {
    throw new TypeError('maxBlocks must be a positive integer.');
  }

  const queue = [seed];
  const visited = new Set([keyOf(seed)]);
  const positions = [];
  let truncated = false;

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    positions.push(current);

    for (const [dx, dz] of NEIGHBOURS) {
      const next = { x: current.x + dx, y: current.y, z: current.z + dz };
      const key = keyOf(next);
      if (visited.has(key)) continue;
      visited.add(key);
      if (!isFarmland(blockAt(world, next))) continue;

      if (queue.length >= maxBlocks) {
        truncated = true;
        continue;
      }
      queue.push(next);
    }
  }

  return {
    positions,
    bounds: getBounds(positions),
    truncated
  };
}

export function detectFarmArea(world, playerPosition, radius = 3, maxBlocks = 4096) {
  if (!world || typeof world.getBlock !== 'function') {
    throw new TypeError('A world provider with getBlock(position) is required.');
  }
  if (!playerPosition || ![playerPosition.x, playerPosition.y, playerPosition.z].every(Number.isFinite)) {
    throw new TypeError('A numeric player position is required.');
  }

  const centerX = Math.floor(playerPosition.x);
  const centerZ = Math.floor(playerPosition.z);
  const farmlandY = Math.floor(playerPosition.y) - 1;
  const candidates = [];

  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      const distanceSquared = dx * dx + dz * dz;
      if (distanceSquared > radius * radius) continue;
      const position = { x: centerX + dx, y: farmlandY, z: centerZ + dz };
      if (isFarmland(blockAt(world, position))) {
        candidates.push({ position, distanceSquared });
      }
    }
  }

  candidates.sort((a, b) => a.distanceSquared - b.distanceSquared);
  if (!candidates.length) return null;

  const connected = findConnectedFarmland(world, candidates[0].position, maxBlocks);
  return {
    source: 'auto',
    seed: candidates[0].position,
    positions: connected.positions,
    bounds: connected.bounds,
    truncated: connected.truncated
  };
}

function keyOf(pos) {
  return `${pos.x},${pos.y},${pos.z}`;
}
