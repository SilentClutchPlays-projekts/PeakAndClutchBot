import { readdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

/**
 * Remove Bedrock-only game-version data from minecraft-data.
 * Keep the shared Bedrock metadata directory because minecraft-data loads
 * protocol/version indexes for both editions when its entry point is imported.
 * PeakAndClutchBot currently targets Java Edition only.
 *
 * @param {string} minecraftDataPackageRoot Absolute path to node_modules/minecraft-data.
 * @returns {Promise<string[]>} Names of removed Bedrock version directories.
 */
export async function pruneBedrockData(minecraftDataPackageRoot) {
  const bedrockRoot = join(
    minecraftDataPackageRoot,
    'minecraft-data',
    'data',
    'bedrock'
  );
  const entries = await readdir(bedrockRoot, { withFileTypes: true });
  const removed = [];

  for (const entry of entries) {
    if (entry.name === 'common') continue;

    await rm(join(bedrockRoot, entry.name), {
      recursive: true,
      force: true
    });
    removed.push(entry.name);
  }

  return removed;
}

async function main() {
  const packageEntry = require.resolve('minecraft-data');
  const packageRoot = dirname(packageEntry);
  const removed = await pruneBedrockData(packageRoot);

  console.log(
    `[INSTALL] Removed ${removed.length} unused Bedrock data folders. Java Edition data retained.`
  );
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : null;

if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error(`[INSTALL] Could not prune Bedrock data: ${error.message}`);
    process.exitCode = 1;
  });
}
