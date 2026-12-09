import { ConfigError, loadConfig, loadEnvFile } from "./config.js";
import { createServices } from "./services.js";

/** One-off run from the terminal: `npm run cli -- "Ada Sample"`. */
loadEnvFile();
const name = process.argv.slice(2).join(" ").trim();
if (!name) {
  console.error('Usage: npm run cli -- "Full Name"');
  process.exit(2);
}

try {
  const config = loadConfig();
  const { iceBreakWith } = createServices(config);
  const result = await iceBreakWith(name);
  console.log(JSON.stringify({ mode: config.mode, ...result }, null, 2));
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exit(1);
}
