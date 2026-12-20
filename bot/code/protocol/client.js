import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { WorldState } from '../world/world.js';
import { InventoryState } from '../inventory/state.js';

const require = createRequire(import.meta.url);
const minecraft = require('minecraft-protocol');
const minecraftData = require('minecraft-data');

export class ProtocolClient extends EventEmitter {
  constructor() {
    super();
    this.client = null;
    this.online = false;
    this.position = null;
    this.playerEntityId = null;
    this.data = null;
    this.world = null;
    this.inventory = null;
    this.dimension = 0;
    this.version = null;
  }

  connect(settings) {
    if (this.client) throw new Error('A Minecraft connection already exists.');
    if (!settings?.host) throw new Error('Set connection.host in config.json before connecting.');

    const options = {
      host: settings.host,
      port: Number(settings.port ?? 25565),
      username: settings.username,
      auth: settings.auth ?? 'offline'
    };
    if (settings.version && settings.version !== 'auto') options.version = settings.version;

    const client = minecraft.createClient(options);
    this.client = client;

    client.on('connect', () => this.emit('connecting', {
      host: settings.host,
      port: options.port
    }));

    client.on('playerJoin', () => this.initialiseSession());
    client.on('packet', (packet, meta) => this.handlePacket(packet, meta));
    client.on('error', (error) => this.emit('error', error));
    client.on('end', (reason) => {
      this.online = false;
      this.emit('end', reason);
      this.client = null;
      this.world = null;
      this.inventory = null;
      this.data = null;
    });

    return client;
  }

  initialiseSession() {
    if (this.online || !this.client) return;
    this.version = this.client.version;
    if (this.version !== '1.12.2') {
      this.emit('warning', `Connected protocol version ${this.version}; live world actions are only enabled for 1.12.2.`);
      this.data = minecraftData(this.version);
      this.online = true;
      this.emit('ready', {
        version: this.version,
        username: this.client.username,
        worldActionsSupported: false
      });
      return;
    }

    this.data = minecraftData(this.version);
    if (!this.data) throw new Error(`minecraft-data has no data for ${this.version}.`);
    this.world = new WorldState(this.data, this.dimension);
    this.inventory = new InventoryState(this.data);
    this.online = true;
    this.playerEntityId = this.client.entityId ?? null;
    this.emit('ready', {
      version: this.version,
      username: this.client.username,
      worldActionsSupported: true
    });
  }

  handlePacket(packet, meta = {}) {
    const name = meta.name;
    if (!name) return;

    if (name === 'login' || name === 'join_game') {
      this.dimension = Number(packet.dimension ?? 0);
      if (!this.online) this.initialiseSession();
      else this.world?.setDimension(this.dimension);
    }

    if (name === 'position') {
      this.handleServerPosition(packet);
    } else if (name === 'respawn') {
      this.dimension = Number(packet.dimension ?? 0);
      this.world?.setDimension(this.dimension);
    }

    if (this.world) {
      try {
        this.world.handlePacket(name, packet);
      } catch (error) {
        this.emit('warning', `World packet ${name} could not be decoded: ${error.message}`);
      }
    }
    if (this.inventory) this.inventory.handlePacket(name, packet);

    if (name === 'chat' || name === 'system_chat') {
      this.emit('chat', flattenChat(packet.message ?? packet.content ?? packet));
    }
    this.emit('packet', packet, meta);
  }

  handleServerPosition(packet) {
    const flags = Number(packet.flags ?? 0);
    const previous = this.position ?? { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    const position = {
      x: flags & 0x01 ? previous.x + packet.x : packet.x,
      y: flags & 0x02 ? previous.y + packet.y : packet.y,
      z: flags & 0x04 ? previous.z + packet.z : packet.z,
      yaw: flags & 0x08 ? previous.yaw + packet.yaw : packet.yaw,
      pitch: flags & 0x10 ? previous.pitch + packet.pitch : packet.pitch
    };
    this.position = position;

    if (Number.isInteger(packet.teleportId)) {
      this.write('teleport_confirm', { teleportId: packet.teleportId });
    }
    this.emit('position', position);
  }

  write(packetName, fields) {
    if (!this.client) throw new Error('Bot is not connected.');
    this.client.write(packetName, fields);
  }

  sendChat(message) {
    if (!this.online || !this.client) throw new Error('Bot is not connected.');
    if (typeof this.client.chat === 'function') this.client.chat(String(message));
    else this.write('chat', { message: String(message) });
  }

  moveTo(position, onGround = true) {
    if (!this.online || !this.client) throw new Error('Bot is not connected.');
    const next = {
      x: Number(position.x),
      y: Number(position.y),
      z: Number(position.z)
    };
    if (!Object.values(next).every(Number.isFinite)) {
      throw new TypeError('Movement coordinates must be finite numbers.');
    }
    this.write('position', { ...next, onGround: Boolean(onGround) });
    this.position = { ...this.position, ...next };
    this.emit('position', this.position);
  }

  disconnect(reason = 'Client requested disconnect') {
    const client = this.client;
    if (!client) return;
    this.client = null;
    this.online = false;
    client.end(reason);
  }
}

function flattenChat(value) {
  if (typeof value === 'string') {
    try {
      return flattenChat(JSON.parse(value));
    } catch {
      return value;
    }
  }
  if (!value || typeof value !== 'object') return String(value ?? '');
  let result = typeof value.text === 'string' ? value.text : '';
  if (Array.isArray(value.extra)) result += value.extra.map(flattenChat).join('');
  if (Array.isArray(value.with)) result += value.with.map(flattenChat).join(' ');
  return result || JSON.stringify(value);
}
