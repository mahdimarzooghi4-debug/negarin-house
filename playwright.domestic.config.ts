import { defineConfig } from "@playwright/test";

if (process.env.GITHUB_ACTIONS !== "true" || process.env.NODE_ENV !== "test" ||
    process.env.DATABASE_URL !== "postgresql://negarin:negarin@localhost:5432/negarin_test?schema=public" ||
    process.env.REDIS_URL !== "redis://localhost:6379") {
  throw new Error("Domestic smoke requires the disposable GitHub CI database and Redis");
}

const web = "http://localhost:3100";
const upstream = "http://127.0.0.1:4000";

export default defineConfig({
  testDir: "./tests/domestic-smoke",
  workers: 1,
  retries: 0,
  reporter: "github",
  use: { baseURL: web, trace: "off", screenshot: "off", video: "off" },
  webServer: [
    { command: "pnpm --filter @negarin/api start", url: upstream + "/api/v1/ready", timeout: 120000, reuseExistingServer: false },
    {
      command: "pnpm --filter @negarin/web start --hostname 127.0.0.1 --port 3100",
      url: web,
      timeout: 120000,
      reuseExistingServer: false,
      env: { NODE_ENV: "production", NEGARIN_UI_PREVIEW: "0", NEGARIN_DEV_SESSION_ATTACH: "0", NEGARIN_API_URL: upstream }
    }
  ]
});
