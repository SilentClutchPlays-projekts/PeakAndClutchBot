# PeakAndClutchBot 0.1.0

A Java Edition Minecraft bot with a custom gameplay engine. It does **not** use Mineflayer. It uses `minecraft-protocol` for packet transport and `minecraft-data` for the block/item registry.

## Runtime and supported protocol

- Node.js 24+
- Java Edition 1.12.2 for world decoding, movement, inventory and farming
- JavaScript ES modules
- No compilation, bundler or build step
- `npm install` is the only dependency installation step

The server connection adapter can identify another protocol version, but live farming/world actions are deliberately limited to 1.12.2 until that version has its own tested chunk adapter. The 8b9t.xyz test workflow uses 1.12.2.

## Install

```bash
npm install
npm test
npm run smoke
npm start
```

The `postinstall` script prunes unused Bedrock version folders from the installed `minecraft-data` package. Java data and shared version metadata are retained. The current measured installation in the developer environment is about 122.1 MB; CI fails if `node_modules` exceeds 200 MB.

## Connection

Edit `config.json`:

```json
{
  "connection": {
    "host": "8b9t.xyz",
    "port": 25565,
    "version": "1.12.2",
    "auth": "offline",
    "username": "YourBotName",
    "autoReconnect": true,
    "reconnectInitialMs": 3000,
    "reconnectMaxMs": 30000
  },
  "mode": "LEGIT"
}
```

Use `auth: "offline"` only on servers that permit offline/cracked accounts. Use `auth: "microsoft"` for Microsoft-authenticated servers.

The bot reconnects after an unexpected disconnect, with a capped backoff. `/quit` disables reconnect and exits cleanly.

## Modes

- `LEGIT`: slower, smoother movement profile for ordinary SMP-style play.
- `ANARCHY`: slightly faster movement profile for anarchy environments.

Both modes use ordinary Minecraft movement and interaction packets. There is no anticheat bypass, packet spoofing or server exploit logic.

## Farming

### Automatic farm discovery

```text
/farm wheat
```

The bot searches a **3-block radius** around its current position for the nearest farmland block. It then expands the area through farmland blocks that share an edge with the first block, on the same Y level. Diagonal-only contact does not connect two plots.

For that connected area, it:
1. Identifies only the crop requested by the command.
2. Harvests it only when its growth age is mature.
3. Tracks the resulting dropped items and collects only resources belonging to that crop.
4. Replants empty farmland using seeds or the crop item.
5. Repeats continuously while the task is active.

Supported crops: `wheat`, `potato`, `carrot`, and `beetroot`.

### Manual farm area

Pass two opposite corners as `X Y Z|X Y Z`:

```text
/farm wheat 100 64 200|110 64 210
/farm carrot 100 64 200|110 64 210
```

Both corners are inclusive. Their order does not matter. If both Y values are the same, this defines a flat X/Z farm area. The scanner accepts a bounded cuboid and only treats farmland blocks inside it as farm plots.

### Stop

```text
/farm stop
```

### Chest storage

Add the chest block coordinates to `config.json`:

```json
"farming": {
  "depositThreshold": 64,
  "storageChest": { "x": 120, "y": 64, "z": 210 }
}
```

Then start farming with:

```text
/farm wheat yes
```

The bot counts all matching farm resources together (for wheat, wheat plus wheat seeds). It does not travel to the chest until the combined inventory count reaches `depositThreshold`. It walks to the chest, opens its inventory, shift-clicks matching stacks **one inventory slot at a time**, confirms each update, and returns to the farm area.

If the chest is full or cannot be reached, the bot reports the problem and keeps the task active so it can retry.

## Other terminal commands

```text
/status
/help
/quit
```

Anything entered without a leading slash is sent as chat when connected.

## Configuration reference

- `connection.host`, `port`, `version`, `auth`, `username`: server connection.
- `connection.autoReconnect`: reconnect after unexpected disconnects.
- `connection.reconnectInitialMs` / `reconnectMaxMs`: reconnect backoff.
- `mode`: `LEGIT` or `ANARCHY`.
- `movement.legit` / `movement.anarchy`: per-mode movement pacing.
- `movement.maxVisited` / `maxRadius`: pathfinding bounds.
- `farming.autoDetectRadius`: fixed at 3 blocks.
- `farming.maxConnectedBlocks`: maximum connected farmland scan size.
- `farming.depositThreshold`: combined resource count required before a chest trip.
- `farming.storageChest`: chest block coordinates or `null`.
- `farming.replant`: automatically replant harvested crops.
- `farming.scanIntervalMs`: idle scan interval.

## GitHub Actions

### Test and syntax audit

`.github/workflows/test.yml` runs on every push to `main`, pull request and manual dispatch. It installs dependencies, checks the 200 MB `node_modules` budget, syntax-checks every JavaScript file, runs the test suite and loads the production protocol/data modules.

### 8b9t.xyz connection test

`.github/workflows/8b9t-connection-test.yml` is **manual-only**. Open Actions → 8b9t.xyz connection test → Run workflow, choose a bot username and duration, and start it yourself. It installs dependencies, runs the code checks, then connects to `8b9t.xyz:25565` using Java 1.12.2 and remains connected for the selected duration. It does not run farming or send server chat commands.

## Current implementation boundary

Implemented in this build: Java 1.12.2 chunk decoding, block changes, item-entity tracking, player inventory state, local A* pathfinding, packet movement, crop maturity checks, harvesting/replanting actions, farm-drop collection, reconnect logic and one-slot-at-a-time chest transfers.

A successful CI run verifies syntax, unit-level packet/world logic, data lookups and dependency size. It does not prove that every action works on a live server; the manual 8b9t workflow is the required live-connection check, and actual farm/chest behavior still needs observation in-game. Server rules, latency, anti-bot protections and farm construction can affect live results.
