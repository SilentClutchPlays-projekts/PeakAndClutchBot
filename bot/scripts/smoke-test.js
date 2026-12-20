import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadConfig } from '../code/core/config.js';
import { getCrop } from '../code/farming/crops.js';
import { parseCommand } from '../code/core/command-parser.js';

const require = createRequire(import.meta.url);
const minecraftProtocol = require('minecraft-protocol');
const minecraftData = require('minecraft-data');
const data = minecraftData('1.12.2');
const config = await loadConfig();

assert.equal(typeof minecraftProtocol.createClient, 'function');
assert.equal(data.version.minecraftVersion, '1.12.2');
assert.equal(data.blocksByName.farmland.name, 'farmland');
assert.equal(data.blocksByName.wheat.name, 'wheat');
assert.equal(data.blocksByName.potatoes.name, 'potatoes');
assert.equal(data.blocksByName.carrots.name, 'carrots');
assert.equal(data.blocksByName.beetroots.name, 'beetroots');
assert.equal(getCrop('wheat').plantingItem, 'wheat_seeds');
assert.equal(getCrop('potato').harvestedItem, 'potato');
assert.equal(parseCommand('/farm wheat').type, 'farm-start');
assert.equal(parseCommand('/farm wheat yes').autoStore, true);
assert.equal(config.farming.autoDetectRadius, 3);

console.log('[SMOKE] minecraft-protocol loaded.');
console.log('[SMOKE] minecraft-data 1.12.2 block/item registry loaded.');
console.log('[SMOKE] config and farming command interfaces validated.');
console.log('[SMOKE] Runtime smoke test passed.');
