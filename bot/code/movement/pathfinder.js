export class Pathfinder {
  constructor(world, options = {}) {
    this.world = world;
    this.maxVisited = options.maxVisited ?? 3000;
    this.maxRadius = options.maxRadius ?? 32;
  }

  findPath(start, target) {
    const startNode = {
      x: Math.floor(start.x),
      y: Math.floor(start.y),
      z: Math.floor(start.z)
    };
    const targetNode = {
      x: Math.floor(target.x),
      y: Math.floor(target.y),
      z: Math.floor(target.z)
    };

    if (sameNode(startNode, targetNode)) return [startNode];
    const open = [{ node: startNode, path: [startNode], g: 0, f: heuristic(startNode, targetNode) }];
    const best = new Map([[keyOf(startNode), 0]]);
    let visited = 0;

    while (open.length && visited < this.maxVisited) {
      open.sort((a, b) => a.f - b.f);
      const current = open.shift();
      const key = keyOf(current.node);
      if (current.g !== best.get(key)) continue;
      visited += 1;

      if (sameNode(current.node, targetNode)) return current.path;
      if (Math.abs(current.node.x - startNode.x) > this.maxRadius
        || Math.abs(current.node.z - startNode.z) > this.maxRadius) continue;

      for (const next of this.neighbours(current.node)) {
        const nextKey = keyOf(next);
        const nextG = current.g + 1 + Math.abs(next.y - current.node.y) * 0.5;
        if (nextG >= (best.get(nextKey) ?? Infinity)) continue;
        best.set(nextKey, nextG);
        open.push({
          node: next,
          path: [...current.path, next],
          g: nextG,
          f: nextG + heuristic(next, targetNode)
        });
      }
    }

    return null;
  }

  neighbours(node) {
    const candidates = [
      { x: node.x + 1, y: node.y, z: node.z },
      { x: node.x - 1, y: node.y, z: node.z },
      { x: node.x, y: node.y, z: node.z + 1 },
      { x: node.x, y: node.y, z: node.z - 1 }
    ];
    const result = [];

    for (const candidate of candidates) {
      for (const y of [node.y, node.y + 1, node.y - 1]) {
        const position = { ...candidate, y };
        if (this.canStandAt(position)) {
          result.push(position);
          break;
        }
      }
    }
    return result;
  }

  canStandAt(position) {
    const feet = { x: position.x, y: position.y, z: position.z };
    const head = { x: position.x, y: position.y + 1, z: position.z };
    const floor = { x: position.x, y: position.y - 1, z: position.z };
    return this.world.isPassable(feet)
      && this.world.isPassable(head)
      && this.world.isSolid(floor);
  }
}

function heuristic(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
}

function keyOf(node) {
  return `${node.x},${node.y},${node.z}`;
}

function sameNode(a, b) {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}
