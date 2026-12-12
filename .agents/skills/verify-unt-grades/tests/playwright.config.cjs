const { defineConfig } = require("@playwright/test");
const path = require("node:path");

const port = Number(process.env.VERIFY_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid VERIFY_PORT");
const baseURL = `http://127.0.0.1:${port}`;

module.exports = defineConfig({
  testMatch: ["journeys.spec.cjs", "explore.spec.mjs", "edges.spec.mjs"],
  projects: require("node:fs").existsSync("explore.spec.mjs") ? [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, colorScheme: "dark", hasTouch: true } },
  ] : undefined,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  outputDir: path.join(process.env.VERIFY_EVIDENCE, "results"),
  use: { baseURL, actionTimeout: 15000, trace: "on", screenshot: "on" },
  webServer: {
    command: `node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
