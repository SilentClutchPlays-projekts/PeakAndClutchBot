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
    if (error.code === 'ENOENT') throw new Error(`Missing config.json at ${file}`);
    if (error instanceof SyntaxError) {
      throw new Error(`config.json is not valid JSON: ${error.message}`);
    }
    throw error;
  }

  validateConfig(config);
  return config;
}

export function validateConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError('Configuration root must be a JSON object.');
  }

  const connection = config.connection ?? {};
  const farming = config.farming ?? {};
  const movement = config.movement ?? {};

  if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535) {
    throw new TypeError('connection.port must be an integer from 1 to 65535.');
  }
  if (!['offline', 'microsoft'].includes(connection.auth)) {
    throw new TypeError('connection.auth must be "offline" or "microsoft".');
  }
  if (typeof connection.username !== 'string' || !connection.username.trim()) {
    throw new TypeError('connection.username must be a non-empty string.');
  }
  if (connection.version !== '1.12.2' && connection.version !== 'auto') {
    throw new TypeError('This build supports connection.version "1.12.2" or "auto".');
  }
  if (typeof connection.autoReconnect !== 'boolean') {
    throw new TypeError('connection.autoReconnect must be true or false.');
  }
  for (const key of ['reconnectInitialMs', 'reconnectMaxMs']) {
    if (!Number.isInteger(connection[key]) || connection[key] < 500) {
      throw new TypeError(`connection.${key} must be an integer of at least 500.`);
    }
  }
  if (connection.reconnectMaxMs < connection.reconnectInitialMs) {
    throw new TypeError('connection.reconnectMaxMs must be >= reconnectInitialMs.');
  }

  if (!['ANARCHY', 'LEGIT'].includes(config.mode)) {
    throw new TypeError('mode must be "ANARCHY" or "LEGIT".');
  }
  for (const mode of ['legit', 'anarchy']) {
    const profile = movement[mode];
    if (!profile || !Number.isInteger(profile.tickMs) || profile.tickMs < 20
      || !Number.isFinite(profile.stepLength) || profile.stepLength <= 0 || profile.stepLength > 0.5) {
      throw new TypeError(`movement.${mode} must have tickMs >= 20 and stepLength from 0 to 0.5.`);
    }
  }
  for (const key of ['maxVisited', 'maxRadius']) {
    if (!Number.isInteger(movement[key]) || movement[key] < 1) {
      throw new TypeError(`movement.${key} must be a positive integer.`);
    }
  }

  for (const key of ['autoDetectRadius', 'maxConnectedBlocks', 'depositThreshold', 'scanIntervalMs',
    'pickupWaitMs', 'digStartDelayMs', 'blockUpdateWaitMs', 'plantWaitMs']) {
    if (!Number.isInteger(farming[key]) || farming[key] < 1) {
      throw new TypeError(`farming.${key} must be a positive integer.`);
    }
  }
  if (farming.autoDetectRadius !== 3) {
    throw new TypeError('farming.autoDetectRadius must remain 3 to match the farm detection rule.');
  }
  if (typeof farming.replant !== 'boolean') {
    throw new TypeError('farming.replant must be true or false.');
  }

  const chest = farming.storageChest;
  if (chest !== null && (!chest || !['x', 'y', 'z'].every((key) => Number.isInteger(chest[key])))) {
    throw new TypeError('farming.storageChest must be null or an object with integer x, y and z.');
  }
}
