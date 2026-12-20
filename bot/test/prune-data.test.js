import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pruneBedrockData } from '../scripts/prune-minecraft-data.js';

test('prunes Bedrock version folders but keeps shared metadata', async () => {
  const root = await mkdtemp(join(tmpdir(), 'peakbot-data-'));
  const packageRoot = join(root, 'node_modules', 'minecraft-data');
  const bedrockRoot = join(packageRoot, 'minecraft-data', 'data', 'bedrock');

  try {
    await mkdir(join(bedrockRoot, 'common'), { recursive: true });
    await mkdir(join(bedrockRoot, '1.21.0'), { recursive: true });
    await mkdir(join(bedrockRoot, '1.20.0'), { recursive: true });
    await writeFile(join(bedrockRoot, 'common', 'protocolVersions.json'), '[]');
    await writeFile(join(bedrockRoot, '1.21.0', 'blocks.json'), '{}');
    await writeFile(join(bedrockRoot, '1.20.0', 'blocks.json'), '{}');

    const removed = await pruneBedrockData(packageRoot);
    const remaining = await readdir(bedrockRoot);

    assert.deepEqual(removed.sort(), ['1.20.0', '1.21.0']);
    assert.deepEqual(remaining, ['common']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
