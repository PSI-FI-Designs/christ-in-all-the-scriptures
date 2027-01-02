/**
 * Shared Playwright launch helpers for local runs and CI.
 *
 * CHROME_PATH     browser binary (default: /usr/bin/google-chrome)
 * ARTIFACTS_DIR   screenshot directory (default: /opt/cursor/artifacts)
 *
 * If the chosen Chrome path is missing, Playwright's bundled Chromium is used.
 */
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

export const SHOTS = process.env.ARTIFACTS_DIR || "/opt/cursor/artifacts";

const DEFAULT_CHROME = "/usr/bin/google-chrome";

export function chromeLaunchOptions() {
  const requested = process.env.CHROME_PATH || DEFAULT_CHROME;
  const args = ["--no-sandbox", "--disable-dev-shm-usage"];
  if (requested && existsSync(requested)) {
    return { executablePath: requested, args };
  }
  return { args };
}

export async function launchBrowser() {
  return chromium.launch(chromeLaunchOptions());
}
