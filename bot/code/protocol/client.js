import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const minecraft = require('minecraft-protocol');
const minecraftData = require('minecraft-data');

export class ProtocolClient extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.online = false;
    this.position = null;
    this.data = null;
  }

  connect(settings) {
    if (this.client) throw new Error('A Minecraft connection already exists.');
    if (!settings.host) throw new Error('Set connection.host in config.json before connecting.');

    const options = {
      host: settings.host,
      port: settings.port,
      username: settings.username,
      auth: settings.auth
    };
    if (settings.version && settings.version !== 'auto') options.version = settings.version;

    this.client = minecraft.createClient(options);
    this.client.on('login', () => {
      this.online = true;
      this.data = minecraftData(this.client.version);
      this.emit('ready', { version: this.client.version, username: this.client.username });
    });
    this.client.on('position', (packet) => {
      if ([packet.x, packet.y, packet.z].every(Number.isFinite)) {
        this.position = { x: packet.x, y: packet.y, z: packet.z };
        this.emit('position', this.position);
      }
    });
    this.client.on('packet', (data, meta) => this.emit('packet', data, meta));
    this.client.on('error', (error) => this.emit('error', error));
    this.client.on('end', (reason) => {
      this.online = false;
      this.emit('end', reason);
    });

    return this.client;
  }

  sendChat(message) {
    if (!this.online || !this.client) throw new Error('Bot is not connected.');
    if (typeof this.client.chat !== 'function') throw new Error('Chat sending is unavailable for this protocol session.');
    this.client.chat(String(message));
  }

  disconnect() {
    this.client?.end('Client requested disconnect');
    this.online = false;
    this.client = null;
  }
}
