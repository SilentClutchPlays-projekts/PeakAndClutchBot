import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export async function loadConfig() {
  const file = resolve(ROOT, 'config.json');
  let config;

  try {
    config = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Missing config.json at ${file}`);
    }
    if (error instanceof SyntaxError) {
      throw new Error(`config.json is not valid JSON: ${error.message}`);
    }
    throw error;
  }

  validateConfig(config);
  return config;
}

export function validateConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new TypeError('Configuration root must be a JSON object.');
  }

  const connection = config.connection ?? {};
  const farming = config.farming ?? {};

  if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535) {
    throw new TypeError('connection.port must be an integer from 1 to 65535.');
  }
  if (!['offline', 'microsoft'].includes(connection.auth)) {
    throw new TypeError('connection.auth must be "offline" or "microsoft".');
  }
  if (typeof connection.username !== 'string' || !connection.username.trim()) {
    throw new TypeError('connection.username must be a non-empty string.');
  }
  if (!['ANARCHY', 'LEGIT'].includes(config.mode)) {
    throw new TypeError('mode must be "ANARCHY" or "LEGIT".');
  }
  if (!Number.isInteger(farming.autoDetectRadius) || farming.autoDetectRadius < 1) {
    throw new TypeError('farming.autoDetectRadius must be a positive integer.');
  }
  if (!Number.isInteger(farming.depositThreshold) || farming.depositThreshold < 1) {
    throw new TypeError('farming.depositThreshold must be a positive integer.');
  }

  const chest = farming.storageChest;
  if (chest !== null && (!chest || !['x', 'y', 'z'].every((key) => Number.isFinite(chest[key])))) {
    throw new TypeError('farming.storageChest must be null or an object with numeric x, y and z.');
  }
}
