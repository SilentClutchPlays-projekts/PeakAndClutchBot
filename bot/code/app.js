import readline from 'node:readline';
import { loadConfig } from './core/config.js';
import { parseCommand } from './core/command-parser.js';
import { getCrop } from './farming/crops.js';
import { ProtocolClient } from './protocol/client.js';
import { Navigator } from './movement/navigator.js';
import { InventoryController } from './inventory/controller.js';
import { FarmingService } from './farming/farming-service.js';

function printHelp() {
  console.log('\nCommands:');
  console.log('  /farm wheat                         Auto-detect connected farm within 3 blocks');
  console.log('  /farm wheat yes                     Store farm drops in configured chest');
  console.log('  /farm wheat 100 64 200|110 64 210   Use an exact farm-area cuboid');
  console.log('  /farm potato | carrot | beetroot   Farm a specific crop');
  console.log('  /farm stop                          Stop farming');
  console.log('  /status                             Show bot/world/inventory status');
  console.log('  /help                               Show commands');
  console.log('  /quit                               Exit the bot');
  console.log('\nSupported crops: wheat, potato, carrot, beetroot.\n');
}

function makeRuntime(protocol, config) {
  const profile = config.movement[config.mode.toLowerCase()];
  const navigator = new Navigator(protocol, protocol.world, {
    tickMs: profile.tickMs,
    stepLength: profile.stepLength,
    maxVisited: config.movement.maxVisited,
    maxRadius: config.movement.maxRadius
  });
  const inventoryController = new InventoryController(
    protocol,
    protocol.inventory,
    protocol.world,
    config
  );
  const farming = new FarmingService({
    protocol,
    navigator,
    inventoryController,
    config,
    logger: console
  });
  return { navigator, inventoryController, farming };
}

export async function startBot() {
  const config = await loadConfig();
  const runtimeConfig = applyEnvironment(config);
  const protocol = new ProtocolClient();
  let runtime = null;
  let farmRequest = null;
  let stopped = false;
  let reconnectDelay = runtimeConfig.connection.reconnectInitialMs;
  let reconnectTimer = null;
  let headlessConnected = false;
  let worldActionsSupported = false;

  console.log('================================================');
  console.log('              PeakAndClutchBot 0.1.0');
  console.log(`              Mode: ${runtimeConfig.mode}`);
  console.log(`              Target: ${runtimeConfig.connection.host || '(not configured)'}`);
  console.log('================================================');
  console.log('Custom gameplay engine | minecraft-protocol | minecraft-data');
  console.log('Java Edition 1.12.2 world interaction | no Mineflayer | no build step');

  protocol.on('connecting', ({ host, port }) => {
    console.log(`[CONNECTING] ${host}:${port}`);
  });

  protocol.on('ready', ({ version, username, worldActionsSupported: supported }) => {
    reconnectDelay = runtimeConfig.connection.reconnectInitialMs;
    worldActionsSupported = supported;
    headlessConnected = Boolean(supported);
    console.log(`[CONNECTED] ${username} joined using Minecraft ${version}.`);
    if (!supported) {
      console.warn('[WARNING] This version is connection-only; live world actions require Java 1.12.2.');
      return;
    }
    runtime = makeRuntime(protocol, runtimeConfig);
    console.log(`[WORLD] Loaded ${protocol.world.chunks.getLoadedChunkCount()} chunks; waiting for nearby chunk data.`);
    if (farmRequest) {
      try {
        runtime.farming.start(farmRequest);
      } catch (error) {
        console.error(`[FARM] ${error.message}`);
      }
    }
  });

  protocol.on('warning', (message) => console.warn(`[WARNING] ${message}`));
  protocol.on('chat', (message) => console.log(`[SERVER] ${message}`));
  protocol.on('error', (error) => console.error(`[PROTOCOL] ${error.message}`));
  protocol.on('end', (reason) => {
    runtime?.farming.stop();
    runtime = null;
    headlessConnected = false;
    console.warn(`[DISCONNECTED] ${reason || 'Connection closed.'}`);
    scheduleReconnect();
  });

  function scheduleReconnect() {
    if (stopped || !runtimeConfig.connection.autoReconnect || reconnectTimer) return;
    const wait = reconnectDelay;
    reconnectDelay = Math.min(
      runtimeConfig.connection.reconnectMaxMs,
      Math.max(runtimeConfig.connection.reconnectInitialMs, reconnectDelay * 2)
    );
    console.log(`[RECONNECT] Trying again in ${Math.round(wait / 1000)} seconds.`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, wait);
  }

  function connect() {
    if (stopped || protocol.client || !runtimeConfig.connection.host) return;
    try {
      protocol.connect(runtimeConfig.connection);
    } catch (error) {
      console.error(`[CONNECT] ${error.message}`);
      scheduleReconnect();
    }
  }

  function shutdown() {
    if (stopped) return;
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    runtime?.farming.stop();
    protocol.disconnect('PeakAndClutchBot stopped');
    console.log('[STOPPED] PeakAndClutchBot stopped cleanly.');
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  if (process.env.BOT_HEADLESS === '1') {
    const duration = clamp(Number(process.env.BOT_TEST_DURATION_MINUTES ?? 5), 1, 15);
    console.log(`[CI] Headless connection test will run for ${duration} minute(s).`);
    connect();
    setTimeout(() => {
      if (!headlessConnected || !protocol.online || !worldActionsSupported) {
        console.error('[CI] Server connection was not healthy for the full test duration.');
        process.exitCode = 1;
      } else {
        console.log('[CI] Server connection remained healthy for the full test duration.');
      }
      console.log('[CI] Test duration complete; disconnecting.');
      shutdown();
    }, duration * 60_000);
    return;
  }

  if (!runtimeConfig.connection.host) {
    console.log('[SETUP] Set connection.host in config.json, then restart.');
  } else {
    connect();
  }

  const terminal = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY)
  });
  terminal.setPrompt('PeakAndClutchBot> ');
  terminal.prompt();

  terminal.on('line', (line) => {
    try {
      const command = parseCommand(line);
      switch (command.type) {
        case 'empty':
          break;
        case 'chat':
          if (protocol.online) protocol.sendChat(command.message);
          else console.log('[INFO] Chat requires a server connection.');
          break;
        case 'help':
          printHelp();
          break;
        case 'status':
          printStatus(protocol, runtime, farmRequest, runtimeConfig);
          break;
        case 'farm-stop':
          farmRequest = null;
          runtime?.farming.stop();
          console.log('[FARM] Farming stopped.');
          break;
        case 'farm-start': {
          const crop = getCrop(command.crop);
          if (!protocol.online || !runtime) {
            console.log('[FARM] Connect to a supported Java 1.12.2 server first.');
            break;
          }
          farmRequest = { ...command, cropData: crop };
          runtime.farming.start(farmRequest);
          break;
        }
        case 'quit':
          terminal.close();
          shutdown();
          break;
        case 'unknown':
          console.log(`[COMMAND] Unknown command ${command.command}. Type /help.`);
          break;
        default:
          console.log('[COMMAND] Unsupported command.');
      }
    } catch (error) {
      console.error(`[COMMAND] ${error.message}`);
    }
    if (!terminal.closed) terminal.prompt();
  });

  terminal.on('close', shutdown);
}

function printStatus(protocol, runtime, farmRequest, config) {
  console.log(`Connection: ${protocol.online ? 'online' : 'offline'}`);
  console.log(`Server: ${config.connection.host || 'not configured'}`);
  console.log(`Version: ${protocol.version ?? 'not connected'}`);
  console.log(`Position: ${protocol.position ? [protocol.position.x, protocol.position.y, protocol.position.z].map((n) => n.toFixed(2)).join(' ') : 'unknown'}`);
  console.log(`Loaded chunks: ${protocol.world?.chunks.getLoadedChunkCount() ?? 0}`);
  console.log(`Tracked item drops: ${protocol.world?.entities.getItemDrops().length ?? 0}`);
  console.log(`Farm task: ${farmRequest ? farmRequest.crop : 'none'}`);
  if (protocol.inventory && farmRequest) {
    const crop = getCrop(farmRequest.crop);
    console.log(`Farm resources: ${protocol.inventory.countItems([crop.harvestedItem, ...crop.extraDrops])}`);
  }
  console.log(`Farm loop: ${runtime?.farming.active ? 'active' : 'stopped'}`);
}

function applyEnvironment(config) {
  const result = structuredClone(config);
  if (process.env.BOT_HOST) result.connection.host = process.env.BOT_HOST;
  if (process.env.BOT_PORT) result.connection.port = Number(process.env.BOT_PORT);
  if (process.env.BOT_VERSION) result.connection.version = process.env.BOT_VERSION;
  if (process.env.BOT_USERNAME) result.connection.username = process.env.BOT_USERNAME;
  if (process.env.BOT_AUTH) result.connection.auth = process.env.BOT_AUTH;
  if (process.env.BOT_MODE) result.mode = process.env.BOT_MODE.toUpperCase();
  return result;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
