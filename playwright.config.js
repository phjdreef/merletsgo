import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 3219;
const serverHome = join(tmpdir(), `merletsgo-playwright-${process.pid}`);
process.env.MERLETSGO_PLAYWRIGHT_HOME = serverHome;

export default defineConfig({
  testDir: "./e2e",
  globalTeardown: "./e2e/global-teardown.js",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: "chromium",
  },
  webServer: {
    command: "npm start",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      HOME: serverHome,
      PORT: String(port),
    },
  },
});
