import { detectFarmArea, areaFromCorners, isFarmland } from './area-detector.js';
import { getCrop, getCropResourceNames, isMatureCrop } from './crops.js';

export function buildFarmPlan({
  world,
  playerPosition,
  cropName,
  corners = null,
  radius = 3,
  maxBlocks = 4096,
  replant = true
}) {
  const crop = getCrop(cropName);
  let area;

  if (corners) {
    const explicit = areaFromCorners(corners[0], corners[1]);
    const positions = [];
    const bounds = explicit.bounds;
    const volume = (bounds.maxX - bounds.minX + 1)
      * (bounds.maxY - bounds.minY + 1)
      * (bounds.maxZ - bounds.minZ + 1);

    if (volume > maxBlocks) {
      throw new Error(`Farm area is too large (${volume} blocks; limit ${maxBlocks}).`);
    }

    for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
      for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
        for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
          const position = { x, y, z };
          if (isFarmland(world.getBlock(position))) positions.push(position);
        }
      }
    }

    area = { ...explicit, positions, farmlandCount: positions.length };
  } else {
    const detected = detectFarmArea(world, playerPosition, radius, maxBlocks);
    if (!detected) {
      throw new Error(`No farmland found within ${radius} blocks of the bot.`);
    }
    area = { ...detected, farmlandCount: detected.positions.length };
  }

  const harvestTargets = [];
  const plantingTargets = [];
  for (const farmland of area.positions) {
    const cropPosition = { x: farmland.x, y: farmland.y + 1, z: farmland.z };
    const cropBlock = world.getBlock(cropPosition);
    if (!cropBlock) continue;
    if (isMatureCrop(cropBlock, crop)) {
      harvestTargets.push({ farmland, crop: cropPosition });
    } else if (cropBlock.name === 'air') {
      plantingTargets.push({ farmland, crop: cropPosition });
    }
  }

  return {
    crop: cropName,
    area,
    harvestTargets,
    plantingTargets,
    resourceNames: getCropResourceNames(crop),
    plantingItem: crop.plantingItem,
    replant: Boolean(replant)
  };
}
