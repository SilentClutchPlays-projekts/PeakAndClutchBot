import { Pathfinder } from './pathfinder.js';

export class Navigator {
  constructor(protocol, world, options = {}) {
    this.protocol = protocol;
    this.world = world;
    this.options = {
      tickMs: options.tickMs ?? 50,
      stepLength: options.stepLength ?? 0.28,
      maxVisited: options.maxVisited ?? 3000,
      maxRadius: options.maxRadius ?? 32
    };
    this.active = false;
    this.cancelRequested = false;
  }

  async walkTo(target) {
    if (!this.protocol.online || !this.protocol.position) {
      throw new Error('Cannot move before the bot is connected and positioned.');
    }
    const finder = new Pathfinder(this.world, this.options);
    const path = finder.findPath(this.protocol.position, target);
    if (!path) {
      throw new Error(`No safe path to ${target.x} ${target.y} ${target.z} was found.`);
    }

    this.active = true;
    this.cancelRequested = false;
    try {
      for (const node of path.slice(1)) {
        if (this.cancelRequested) throw new Error('Movement stopped.');
        await this.moveToNode(node);
      }
    } finally {
      this.active = false;
    }
  }

  async moveToNode(node) {
    const target = { x: node.x + 0.5, y: node.y, z: node.z + 0.5 };
    const current = { ...this.protocol.position };
    const dx = target.x - current.x;
    const dy = target.y - current.y;
    const dz = target.z - current.z;
    const distance = Math.hypot(dx, dy, dz);
    const steps = Math.max(1, Math.ceil(distance / this.options.stepLength));

    for (let step = 1; step <= steps; step += 1) {
      if (this.cancelRequested) throw new Error('Movement stopped.');
      const ratio = step / steps;
      const next = {
        x: current.x + dx * ratio,
        y: current.y + dy * ratio,
        z: current.z + dz * ratio
      };
      this.protocol.moveTo(next, true);
      await delay(this.options.tickMs);
    }
  }

  stop() {
    this.cancelRequested = true;
    this.active = false;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
