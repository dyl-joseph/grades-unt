import { defineConfig, devices } from "@playwright/test";

const chromiumLaunchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
  : {};
const installBrowser = Boolean(process.env.SCROLL_INSTALL_BROWSER);
const buildApi = process.env.SCROLL_PREBUILT_API === "1" ? "" : "npm run build:api && ";
const buildFixture = installBrowser ? "bash ../scripts/prepare-scroll-ci.sh" : "next build";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: chromiumLaunchOptions } },
    {
      name: "chromium-retina",
      use: {
        ...devices["Desktop Chrome"], deviceScaleFactor: 2,
        launchOptions: {
          ...chromiumLaunchOptions,
          args: ["--enable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        },
      },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `${buildApi}${buildFixture} && npm run start -- --hostname 127.0.0.1 --port 3100`,
    url: "http://127.0.0.1:3100",
    env: { NEXT_PUBLIC_DATA_KEY: "scroll-regression-fixture" },
    stdout: installBrowser ? "pipe" : "ignore",
    timeout: 180_000,
  },
});
