export const CROPS = Object.freeze({
  wheat: Object.freeze({
    blockName: 'wheat',
    harvestedItem: 'wheat',
    plantingItem: 'wheat_seeds',
    extraDrops: ['wheat_seeds'],
    maxAge: 7
  }),
  potato: Object.freeze({
    blockName: 'potatoes',
    harvestedItem: 'potato',
    plantingItem: 'potato',
    extraDrops: [],
    maxAge: 7
  }),
  carrot: Object.freeze({
    blockName: 'carrots',
    harvestedItem: 'carrot',
    plantingItem: 'carrot',
    extraDrops: [],
    maxAge: 7
  }),
  beetroot: Object.freeze({
    blockName: 'beetroots',
    harvestedItem: 'beetroot',
    plantingItem: 'beetroot_seeds',
    extraDrops: ['beetroot_seeds'],
    maxAge: 3
  })
});

export function getCrop(name) {
  const crop = CROPS[String(name).toLowerCase()];
  if (!crop) {
    throw new Error(`Unknown crop "${name}". Supported crops: ${Object.keys(CROPS).join(', ')}.`);
  }
  return crop;
}

export function getCropResourceNames(crop) {
  return [...new Set([crop.harvestedItem, ...crop.extraDrops])];
}

export function isMatureCrop(block, crop) {
  if (!block || normaliseName(block.name) !== crop.blockName) return false;

  const properties = block.getProperties?.() ?? block.properties ?? block.state ?? {};
  const age = Number(properties.age ?? block.age);
  return Number.isFinite(age) && age >= crop.maxAge;
}

export function normaliseName(name) {
  return String(name ?? '').replace(/^minecraft:/, '').toLowerCase();
}
