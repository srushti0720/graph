import { defineConfig, devices } from "@playwright/test";

// Overridable so the suite can run on its own server while a normal `npm run dev`
// keeps port 3000. That matters because a reused dev server would not carry the
// provider pin below, and would answer from whatever model is running locally.
const PORT = process.env.PLAYWRIGHT_PORT ?? "3000";
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME_PATH ??
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 960 },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 960 },
      },
    },
  ],
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${PORT}`,
    env: {
      // Deterministic answers: never probe for Ollama or a cloud key from tests.
      NEXT_PUBLIC_ANSWER_PROVIDER: "hardcoded",
      // Run the demo replay without its stage pacing.
      NEXT_PUBLIC_REPLAY_SPEED: "0",
    },
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
