import { defineConfig } from "@playwright/test";

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

// chromium and firefox by default. SIKE_E2E_BROWSERS=chromium narrows the run
// (for a host where firefox cannot launch).
const KNOWN = ["chromium", "firefox"];
const wanted = (process.env.SIKE_E2E_BROWSERS ?? "chromium,firefox").split(",").map(b => b.trim()).filter(Boolean);
const unknown = wanted.filter(b => !KNOWN.includes(b));
if (unknown.length > 0 || wanted.length === 0) {
  throw new Error(`SIKE_E2E_BROWSERS: unknown browser ${JSON.stringify(unknown.length ? unknown : wanted)} (use ${KNOWN.join(", ")})`);
}

const projects = [
  { name: "chromium-desktop", use: { browserName: "chromium" as const, viewport: DESKTOP } },
  { name: "chromium-phone", use: { browserName: "chromium" as const, viewport: PHONE, hasTouch: true } },
  { name: "firefox-desktop", use: { browserName: "firefox" as const, viewport: DESKTOP } },
  { name: "firefox-phone", use: { browserName: "firefox" as const, viewport: PHONE } },
];

// every test starts its own seeded server (e2e/fixtures.ts); the build runs once.
export default defineConfig({
  testDir: "e2e",
  outputDir: ".playwright/results",
  globalSetup: "./e2e/build.ts",
  timeout: 45_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [["list"]],
  projects: projects.filter(p => wanted.includes(p.use.browserName)),
});
