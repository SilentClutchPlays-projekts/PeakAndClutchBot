import { buildFarmPlan } from './farm-planner.js';

export class FarmingService {
  constructor({ protocol, navigator, inventoryController, config, logger = console }) {
    this.protocol = protocol;
    this.world = protocol.world;
    this.inventory = protocol.inventory;
    this.navigator = navigator;
    this.inventoryController = inventoryController;
    this.config = config;
    this.logger = logger;
    this.job = null;
    this.active = false;
    this.generation = 0;
    this.lastNoFarmNotice = 0;
    this.seedWarningShown = false;
    this.truncationWarned = false;
  }

  start(command) {
    if (!this.protocol.online || !this.world || !this.inventory) {
      throw new Error('Connect to a supported Java 1.12.2 server before starting farming.');
    }
    if (command.autoStore && !this.config.farming.storageChest) {
      throw new Error('Set farming.storageChest in config.json before using the "yes" option.');
    }

    this.stop();
    this.job = command;
    this.active = true;
    const generation = ++this.generation;
    this.logger.log(`[FARM] Started ${command.crop} farming.`);
    this.loop(generation).catch((error) => {
      if (this.active && generation === this.generation) {
        this.logger.error(`[FARM] ${error.message}`);
        this.stop();
      }
    });
  }

  stop() {
    this.active = false;
    this.generation += 1;
    this.navigator.stop();
    this.job = null;
  }

  async loop(generation) {
    while (this.isCurrent(generation)) {
      if (!this.protocol.online || !this.protocol.position) {
        await delay(1000);
        continue;
      }

      try {
        const plan = buildFarmPlan({
          world: this.world,
          playerPosition: this.protocol.position,
          cropName: this.job.crop,
          corners: this.job.corners,
          radius: this.config.farming.autoDetectRadius,
          maxBlocks: this.config.farming.maxConnectedBlocks,
          replant: this.config.farming.replant
        });

        if (!plan.area.positions.length) {
          this.noticeNoFarm();
          await delay(this.config.farming.scanIntervalMs);
          continue;
        }
        if (plan.area.truncated && !this.truncationWarned) {
          this.truncationWarned = true;
          this.logger.warn('[FARM] Farm scan reached maxConnectedBlocks; increase the configured limit to include the whole area.');
        }

        if (this.job.autoStore
          && this.inventory.countItems(plan.resourceNames) >= this.config.farming.depositThreshold) {
          await this.deposit(plan.resourceNames, plan.area, generation);
          continue;
        }

        const drop = this.findNextDrop(plan);
        if (drop) {
          await this.pickupDrop(drop, generation);
          continue;
        }

        const planting = plan.replant ? plan.plantingTargets[0] : null;
        if (planting && this.inventory.findItem(plan.plantingItem)) {
          await this.plant(planting, plan.plantingItem, plan.crop, generation);
          this.seedWarningShown = false;
          continue;
        }

        const harvest = this.nearestTarget(plan.harvestTargets);
        if (harvest) {
          await this.harvest(harvest, plan, generation);
          continue;
        }

        await delay(this.config.farming.scanIntervalMs);
      } catch (error) {
        if (!this.isCurrent(generation)) break;
        if (/No farmland found/.test(error.message)) {
          this.noticeNoFarm();
          await delay(this.config.farming.scanIntervalMs);
        } else {
          this.logger.warn(`[FARM] Waiting after recoverable error: ${error.message}`);
          await delay(1000);
        }
      }
    }
  }

  isCurrent(generation) {
    return this.active && generation === this.generation;
  }

  noticeNoFarm() {
    const now = Date.now();
    if (now - this.lastNoFarmNotice > 10000) {
      this.lastNoFarmNotice = now;
      this.logger.warn(`[FARM] No farmland found within ${this.config.farming.autoDetectRadius} blocks or its chunks are not loaded yet.`);
    }
  }

  findNextDrop(plan) {
    const drops = this.world.entities.getItemDrops(plan.resourceNames)
      .flatMap((entity) => {
        const farmPosition = findNearbyFarmPosition(entity, plan.area.positions);
        return farmPosition ? [{ ...entity, farmPosition }] : [];
      });
    if (!drops.length) return null;
    drops.sort((a, b) => distanceSquared(this.protocol.position, a) - distanceSquared(this.protocol.position, b));
    return drops[0];
  }

  nearestTarget(targets) {
    if (!targets.length) return null;
    return [...targets].sort((a, b) =>
      distanceSquared(this.protocol.position, a.crop) - distanceSquared(this.protocol.position, b.crop)
    )[0];
  }

  async pickupDrop(drop, generation) {
    this.logger.log(`[FARM] Collecting ${drop.item.name} x${drop.item.count}.`);
    await this.navigator.walkTo({
      x: Math.floor(drop.x),
      y: drop.farmPosition.y + 1,
      z: Math.floor(drop.z)
    });
    if (!this.isCurrent(generation)) return;
    await waitForEntityRemoval(this.world.entities, drop.id, this.config.farming.pickupWaitMs);
  }

  async harvest(target, plan, generation) {
    if (!this.isCurrent(generation)) return;
    await this.navigator.walkTo(target.crop);
    if (!this.isCurrent(generation)) return;

    const block = this.world.getBlock(target.crop);
    if (!block || block.name !== this.cropBlockName(plan.crop)
      || Number(block.properties?.age) < cropMaxAge(plan.crop)) return;

    this.logger.log(`[FARM] Harvesting ${plan.crop} at ${target.crop.x} ${target.crop.y} ${target.crop.z}.`);
    this.protocol.write('block_dig', {
      status: 0,
      location: target.crop,
      face: 1
    });
    await delay(this.config.farming.digStartDelayMs);
    if (!this.isCurrent(generation)) return;
    this.protocol.write('block_dig', {
      status: 2,
      location: target.crop,
      face: 1
    });

    const broken = await waitForBlockAt(
      this.world,
      target.crop,
      (current) => current?.name === 'air',
      this.config.farming.blockUpdateWaitMs
    );
    if (!this.isCurrent(generation) || !broken || !plan.replant) return;

    try {
      await this.plant(target, plan.plantingItem, plan.crop, generation);
      this.seedWarningShown = false;
    } catch (error) {
      if (!this.seedWarningShown) {
        this.seedWarningShown = true;
        this.logger.warn(`[FARM] Cannot replant yet: ${error.message}. The bot will collect dropped seeds/items and retry.`);
      }
    }
  }

  cropBlockName(cropName) {
    return ({
      wheat: 'wheat',
      potato: 'potatoes',
      carrot: 'carrots',
      beetroot: 'beetroots'
    })[cropName];
  }

  async plant(target, itemName, cropName, generation) {
    if (!this.isCurrent(generation)) return;
    await this.inventoryController.ensureHotbarItem(itemName);
    if (!this.isCurrent(generation)) return;

    const farmland = target.farmland;
    const cropPosition = target.crop ?? {
      x: farmland.x,
      y: farmland.y + 1,
      z: farmland.z
    };
    this.protocol.write('block_place', {
      location: { x: farmland.x, y: farmland.y, z: farmland.z },
      direction: 1,
      hand: 0,
      cursorX: 0.5,
      cursorY: 1,
      cursorZ: 0.5
    });

    const planted = await waitForBlockAt(
      this.world,
      cropPosition,
      (current) => current?.name === this.cropBlockName(cropName),
      this.config.farming.plantWaitMs
    );
    if (!planted && this.isCurrent(generation)) {
      this.logger.warn(`[FARM] Server has not confirmed planting ${cropName} at ${cropPosition.x} ${cropPosition.y} ${cropPosition.z} yet.`);
    }
  }

  async deposit(resourceNames, area, generation) {
    if (!this.isCurrent(generation)) return;
    const count = this.inventory.countItems(resourceNames);
    if (count < this.config.farming.depositThreshold) return;

    this.logger.log(`[FARM] ${count} farm resources collected. Heading to storage chest.`);
    const chest = this.config.farming.storageChest;
    const approaches = [
      { x: chest.x + 1, y: chest.y + 1, z: chest.z },
      { x: chest.x - 1, y: chest.y + 1, z: chest.z },
      { x: chest.x, y: chest.y + 1, z: chest.z + 1 },
      { x: chest.x, y: chest.y + 1, z: chest.z - 1 }
    ];
    let reached = false;
    let lastError = null;
    for (const target of approaches) {
      if (!this.isCurrent(generation)) return;
      try {
        await this.navigator.walkTo(target);
        reached = true;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!reached) {
      throw new Error(`Could not reach the storage chest: ${lastError?.message ?? 'no safe approach'}`);
    }
    if (!this.isCurrent(generation)) return;

    const deposited = await this.inventoryController.depositResources(resourceNames);
    this.logger.log(`[FARM] Deposited ${deposited} farm resources, one inventory slot at a time.`);

    const returnFarmland = area.seed ?? area.positions[0];
    if (returnFarmland && this.isCurrent(generation)) {
      await this.navigator.walkTo({
        x: returnFarmland.x,
        y: returnFarmland.y + 1,
        z: returnFarmland.z
      });
      this.logger.log('[FARM] Returned to the farm area.');
    }
    await delay(500);
  }
}

function cropMaxAge(name) {
  return name === 'beetroot' ? 3 : 7;
}

function findNearbyFarmPosition(entity, farmlandPositions) {
  const x = Math.floor(entity.x);
  const z = Math.floor(entity.z);
  let nearest = null;
  let nearestDistance = Infinity;

  for (const farmland of farmlandPositions) {
    const dx = x - farmland.x;
    const dz = z - farmland.z;
    if (Math.abs(dx) > 1 || Math.abs(dz) > 1) continue;
    if (entity.y < farmland.y || entity.y > farmland.y + 4) continue;
    const distance = dx * dx + dz * dz;
    if (distance < nearestDistance) {
      nearest = farmland;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function distanceSquared(a, b) {
  if (!a) return Infinity;
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForBlockAt(world, position, predicate, timeoutMs) {
  if (predicate(world.getBlock(position))) return Promise.resolve(true);

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      world.chunks.off('block', onBlock);
      resolve(predicate(world.getBlock(position)));
    }, timeoutMs);

    function onBlock(update) {
      if (update.x !== position.x || update.y !== position.y || update.z !== position.z) return;
      if (!predicate(update.block)) return;
      clearTimeout(timer);
      world.chunks.off('block', onBlock);
      resolve(true);
    }

    world.chunks.on('block', onBlock);
  });
}

function waitForEntityRemoval(entities, entityId, timeoutMs) {
  if (!entities.entities.has(entityId)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      entities.off('remove', onRemove);
      resolve(!entities.entities.has(entityId));
    }, timeoutMs);

    function onRemove({ entity }) {
      if (entity.id !== entityId) return;
      clearTimeout(timer);
      entities.off('remove', onRemove);
      resolve(true);
    }

    entities.on('remove', onRemove);
  });
}
