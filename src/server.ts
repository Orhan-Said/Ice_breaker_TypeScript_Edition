import { createApp } from "./app.js";
import { ConfigError, loadConfig, loadEnvFile } from "./config.js";
import { createServices } from "./services.js";

loadEnvFile();

let config;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const { iceBreakWith } = createServices(config);
const app = createApp({ mode: config.mode, iceBreakWith, modelName: config.model.model });

const server = app.listen(config.port, config.host, () => {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  console.log(
    `Ice Breaker listening on http://${config.host}:${port} (mode: ${config.mode}, model: ${config.model.model}${
      config.model.baseURL ? ` at ${config.model.baseURL}` : ""
    })`
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
