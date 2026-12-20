# PeakAndClutchBot

A Java Edition Minecraft bot with a custom gameplay engine. It uses `minecraft-protocol` for packet transport and `minecraft-data` for version-specific block/item data. It does **not** use Mineflayer.

## Requirements

- Node.js 24 or newer
- npm

There is no TypeScript compilation, bundler, or build step.

## Install and start

```bash
npm install
npm start
```

The `postinstall` step automatically removes unused Bedrock version datasets from the installed `minecraft-data` package. The bot is Java Edition-only, so all Java data and shared protocol indexes are retained. The npm download may still briefly unpack the full upstream dataset before pruning, but the final `node_modules` footprint should be substantially smaller.

Or run `./start.sh` from any directory. Edit `config.json` first and set `connection.host`, port, authentication mode and username.

For Microsoft-authenticated accounts, set `connection.auth` to `microsoft`. The protocol library will run its Microsoft sign-in flow. Use `offline` only for servers that allow offline-mode accounts.

## Terminal commands

```text
/farm wheat
/farm wheat yes
/farm wheat 100 64 200|110 64 210
/farm potato
/farm carrot
/farm beetroot
/farm stop
/status
/help
/quit
```

`yes` enables automatic chest storage. Configure `farming.storageChest` in `config.json` and the bot will be designed to wait until the combined count of relevant farm drops reaches `farming.depositThreshold` before travelling to the chest. Storage operations are planned one inventory slot at a time.

When no coordinates are supplied, the planned detector searches within a 3-block radius for the nearest farmland block and expands to edge-connected farmland on the same Y level. Diagonal-only contact does not join plots.

## Development status

The first foundation includes configuration validation, the raw protocol connection adapter, terminal command parsing, crop definitions, connected-farmland detection, farm planning primitives, inventory counting/deposit planning and automated unit tests. Live farming is not implemented yet: chunk decoding, entity/drop tracking, movement/pathfinding, block interaction, inventory-window handling and chest transfer still need to be added and tested against a server.

Run the built-in tests with `npm test`.
