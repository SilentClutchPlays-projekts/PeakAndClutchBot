import readline from 'node:readline';
import { loadConfig } from './core/config.js';
import { parseCommand } from './core/command-parser.js';
import { ProtocolClient } from './protocol/client.js';
import { getCrop } from './farming/crops.js';

function printHelp() {
  console.log('\nCommands:');
  console.log('  /farm wheat                         Detect a connected farm within 3 blocks');
  console.log('  /farm wheat yes                     Enable automatic chest storage');
  console.log('  /farm wheat 100 64 200|110 64 210   Use an exact farm-area cuboid');
  console.log('  /farm stop                          Stop farming');
  console.log('  /status                             Show connection status');
  console.log('  /quit                               Exit the bot');
  console.log('\nSupported crops: wheat, potato, carrot, beetroot.\n');
}

export async function startBot() {
  const config = await loadConfig();
  const protocol = new ProtocolClient();
  let farmRequest = null;

  console.log('====================================');
  console.log('       PeakAndClutchBot 0.0.2');
  console.log(`       Mode: ${config.mode}`);
  console.log('====================================');
  console.log('Custom bot engine + minecraft-protocol + minecraft-data.');
  console.log('No Mineflayer and no compile/build step.');

  protocol.on('ready', ({ version, username }) => {
    console.log(`[CONNECTED] ${username} joined using Minecraft ${version}.`);
    console.log('[INFO] Network connection is ready. World, movement and inventory adapters are still being built.');
  });
  protocol.on('position', (position) => {
    protocol.position = position;
  });
  protocol.on('error', (error) => console.error(`[PROTOCOL] ${error.message}`));
  protocol.on('end', (reason) => console.log(`[DISCONNECTED] ${reason || 'Connection closed.'}`));

  if (config.connection.host) {
    console.log(`[CONNECTING] ${config.connection.host}:${config.connection.port}`);
    protocol.connect(config.connection);
  } else {
    console.log('[SETUP] Add your server address to connection.host in config.json.');
  }

  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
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
          else console.log('[INFO] Chat is only available after connecting.');
          break;
        case 'help':
          printHelp();
          break;
        case 'status':
          console.log(`Connection: ${protocol.online ? 'online' : 'offline'}`);
          console.log(`Version: ${protocol.client?.version ?? 'not connected'}`);
          console.log(`Position: ${protocol.position ? `${protocol.position.x.toFixed(1)} ${protocol.position.y.toFixed(1)} ${protocol.position.z.toFixed(1)}` : 'unknown'}`);
          console.log(`Farm request: ${farmRequest ? `${farmRequest.crop} (${farmRequest.autoStore ? 'chest storage' : 'inventory only'})` : 'none'}`);
          break;
        case 'farm-stop':
          farmRequest = null;
          console.log('[FARM] Farming request cleared.');
          break;
        case 'farm-start': {
          const crop = getCrop(command.crop);
          if (!protocol.online) {
            console.log('[FARM] Connect to a server before starting a farm task.');
            break;
          }
          if (command.autoStore && !config.farming.storageChest) {
            console.log('[FARM] Set farming.storageChest {"x":...,"y":...,"z":...} in config.json before using the "yes" option.');
            break;
          }
          farmRequest = { ...command, cropData: crop };
          console.log(`[FARM] Request parsed: ${command.crop}.`);
          console.log(`[FARM] Area: ${command.corners ? 'manual coordinates' : `connected farmland auto-detection (${config.farming.autoDetectRadius} block radius)`}.`);
          console.log(`[FARM] Storage: ${command.autoStore ? `enabled; deposit after ${config.farming.depositThreshold} combined crop items` : 'disabled'}.`);
          console.log('[FARM] Command is stored, but harvesting is not active yet: chunk/world reading, movement and inventory interaction are the next engine modules.');
          break;
        }
        case 'unknown':
          console.log(`[COMMAND] Unknown command ${command.command}. Type /help.`);
          break;
        case 'quit':
          terminal.close();
          protocol.disconnect();
          break;
        default:
          console.log('[COMMAND] Unsupported command.');
      }
    } catch (error) {
      console.log(`[COMMAND] ${error.message}`);
    }
    if (terminal.closed === false) terminal.prompt();
  });

  terminal.on('close', () => {
    protocol.disconnect();
    console.log('PeakAndClutchBot stopped.');
  });
}
