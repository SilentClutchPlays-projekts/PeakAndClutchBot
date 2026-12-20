import test from 'node:test';
import assert from 'node:assert/strict';
import { Pathfinder } from '../code/movement/pathfinder.js';

test('finds a route around a solid obstacle without walking through it', () => {
  const walls = new Set(['1,1,0']);
  const world = {
    isPassable: (pos) => pos.y > 0 && !walls.has(`${pos.x},${pos.y},${pos.z}`),
    isSolid: (pos) => pos.y === 0
  };
  const finder = new Pathfinder(world, { maxVisited: 200, maxRadius: 8 });
  const path = finder.findPath({ x: 0, y: 1, z: 0 }, { x: 2, y: 1, z: 0 });

  assert.ok(path);
  assert.deepEqual(path[0], { x: 0, y: 1, z: 0 });
  assert.deepEqual(path.at(-1), { x: 2, y: 1, z: 0 });
  assert.equal(path.some((node) => walls.has(`${node.x},${node.y},${node.z}`)), false);
});

test('returns null when the target is unreachable', () => {
  const world = {
    isPassable: (pos) => pos.y > 0 && pos.x === 0 && pos.z === 0,
    isSolid: (pos) => pos.y === 0
  };
  const finder = new Pathfinder(world, { maxVisited: 20, maxRadius: 4 });
  assert.equal(finder.findPath({ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }), null);
});
