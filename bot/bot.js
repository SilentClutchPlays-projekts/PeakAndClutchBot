import { startBot } from './code/app.js';

startBot().catch((error) => {
  console.error(`[FATAL] ${error.message}`);
  process.exitCode = 1;
});
