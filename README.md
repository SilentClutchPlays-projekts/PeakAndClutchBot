# PeakAndClutchBot

A modular Minecraft Java Edition bot built around a custom gameplay engine.

- No Mineflayer dependency.
- Plain JavaScript ES modules; no TypeScript compilation or bundler.
- Uses `minecraft-protocol` for the network protocol and `minecraft-data` for version data.
- The initial world decoder and farming interaction adapter target Java Edition 1.12.2.
- Supports LEGIT and ANARCHY movement profiles, automatic/manual farm-area selection, crop replanting, item-drop pickup, inventory counting and optional chest storage.

See [bot/README.md](bot/README.md) for setup, commands, configuration, CI checks and known limits.

```bash
cd bot
npm install
npm test
npm run smoke
npm start
```

GitHub Actions:
- **Test and syntax audit** runs on pushes, pull requests and manual dispatch.
- **8b9t.xyz connection test** is manual-only and is never started automatically.
