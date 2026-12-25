import { readConfig } from "./config.js";
import { createApp } from "./app.js";
const config = readConfig();
const { app, engine } = await createApp(config);
await app.listen({ port: config.port, host: "0.0.0.0" });
console.info(
  `НейроГартик: http://localhost:${config.port} (${engine.config.demo ? "демонстрационный режим" : "реальный режим"})`,
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => void app.close().then(() => process.exit(0)));
