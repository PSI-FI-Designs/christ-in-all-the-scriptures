/**
 * Stress tests for the Typewheel + Figure-8 pair.
 * Run: node tests/figure8.test.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = process.env.PORT || "8770";
const PREFIX = "/christ-in-all-the-scriptures";
const BASE = `http://127.0.0.1:${PORT}${PREFIX}`;
const SHOTS = "/opt/cursor/artifacts";

const failures = [];
function check(cond, message) {
  if (!cond) {
    failures.push(message);
    console.error("FAIL:", message);
  } else {
    console.log("ok:", message);
  }
}

function track(page, bag) {
  page.on("pageerror", (err) => bag.push("pageerror: " + err.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const t = msg.text();
    if (/goatcounter|gc\.zgo\.at|favicon|net::ERR/i.test(t)) return;
    bag.push("console: " + t);
  });
}

async function quiet(page) {
  await page.route("**/*goatcounter*", (r) => r.abort());
  await page.route("**/*gc.zgo.at*", (r) => r.abort());
  await page.route("**/*zgo.at*", (r) => r.abort());
}

async function ready(page) {
  await page.waitForSelector("#ring svg", { timeout: 20000 });
  await page.waitForSelector("#fig8-canvas", { timeout: 20000 });
}

async function metrics(page) {
  return page.evaluate(() => {
    const html = document.documentElement;
    const pills = document.getElementById("ring-line-filters");
    const canvas = document.getElementById("fig8-canvas");
    const wrap = document.getElementById("fig8-wrap");
    const pair = document.getElementById("pair-layout");
    const cr = canvas ? canvas.getBoundingClientRect() : { height: 0, top: 0 };
    const wr = wrap ? wrap.getBoundingClientRect() : { top: 0 };
    const pillOverflow = pills ? pills.scrollWidth - pills.clientWidth : 0;
    const pillBar = pills ? getComputedStyle(pills).overflowX : "";
    return {
      overflowX: html.scrollWidth - html.clientWidth,
      pillOverflow,
      pillBar,
      orient: pair ? pair.dataset.orient : "",
      canvasH: cr.height,
      canvasY: cr.top - wr.top,
      typewheel: !!document.querySelector("#ring svg"),
      figure8: !!canvas,
      book: window.TYPEWHEEL ? window.TYPEWHEEL.getState().sel : null,
      pin: window.TYPEWHEEL ? window.TYPEWHEEL.getState().pin : null,
    };
  });
}

async function openFiltersIfNeeded(page) {
  const toggle = page.locator("#ring-filters-toggle");
  if (await toggle.isVisible()) {
    const expanded = await toggle.getAttribute("aria-expanded");
    if (expanded !== "true") await toggle.click();
  }
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  const server = spawn("python3", ["tests/serve.py"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 400));
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    await testViewports(browser);
    await testOscillation(browser);
    await testLockstep(browser);
  } finally {
    await browser.close();
    server.kill();
  }
  if (failures.length) {
    console.error(`\n${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll Figure-8 pair stress checks passed.");
}

async function testViewports(browser) {
  const cases = [
    { w: 360, h: 800, dpr: 3, orient: "stack", shot: null },
    { w: 390, h: 844, dpr: 3, orient: "stack", shot: "figure8-390.png" },
    { w: 712, h: 768, dpr: 2, orient: "stack", shot: null },
    { w: 1280, h: 800, dpr: 2, orient: "side", shot: null },
    { w: 1440, h: 900, dpr: 2, orient: "side", shot: "figure8-1440.png" },
  ];
  for (const c of cases) {
    const page = await browser.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: c.dpr });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + "/#book-ring", { waitUntil: "networkidle" });
    await ready(page);
    await openFiltersIfNeeded(page);
    const m = await metrics(page);
    check(m.typewheel && m.figure8, `${c.w}x${c.h}: both wheels present`);
    check(m.orient === c.orient, `${c.w}x${c.h}: Auto orient ${c.orient} (got ${m.orient})`);
    check(m.overflowX <= 0, `${c.w}x${c.h}: zero horizontal overflow (${m.overflowX})`);
    check(m.pillOverflow <= 1, `${c.w}x${c.h}: filter pills do not overflow (${m.pillOverflow})`);
    check(errors.length === 0, `${c.w}x${c.h}: no console/page errors ${errors.join(" | ")}`);
    if (c.w === 712) {
      await page.click('[data-orient-pick="side"]');
      check((await metrics(page)).orient === "side", "712: manual Side-by-side");
      await page.click('[data-orient-pick="stack"]');
      check((await metrics(page)).orient === "stack", "712: manual Stacked");
      await page.click('[data-orient-pick="auto"]');
      check((await metrics(page)).orient === "stack", "712: Auto returns to stacked");
    }
    if (c.shot) {
      await page.locator("#book-ring").scrollIntoViewIfNeeded();
      await page.locator("#book-ring").screenshot({ path: `${SHOTS}/${c.shot}` });
    }
    await page.close();
  }
}

async function testOscillation(browser) {
  for (const width of [360, 712, 1440]) {
    const height = width === 360 ? 800 : width === 712 ? 768 : 900;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + "/#book-ring", { waitUntil: "networkidle" });
    await ready(page);
    const before = await metrics(page);
    for (let i = 0; i < 6; i++) {
      const next = width + (i % 2 === 0 ? 15 : -15);
      await page.setViewportSize({ width: next, height });
      await page.waitForTimeout(40);
    }
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    const after = await metrics(page);
    check(Math.abs(after.canvasH - before.canvasH) < 0.5, `${width}: 15px oscillation canvas height drift ${after.canvasH - before.canvasH}`);
    check(Math.abs(after.canvasY - before.canvasY) < 0.5, `${width}: 15px oscillation content-relative Y drift ${after.canvasY - before.canvasY}`);
    check(after.orient === before.orient, `${width}: 15px oscillation does not flip layout (${before.orient} -> ${after.orient})`);
    check(errors.length === 0, `${width}: oscillation console clean ${errors.join(" | ")}`);
    await page.close();
  }
}

async function testLockstep(browser) {
  for (const path of ["/", "/es/", "/da/"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await ready(page);

    await page.selectOption("#ring-sel", "3");
    let st = await page.evaluate(() => window.TYPEWHEEL.getState());
    check(st.sel === 3, `${path}: Typewheel Numbers selection`);

    await page.locator("#fig8-canvas").scrollIntoViewIfNeeded();
    const num = await page.evaluate(() => window.FIGURE8.nodePoint(0));
    await page.mouse.click(num.x, num.y);
    st = await page.evaluate(() => window.TYPEWHEEL.getState());
    check(st.sel === 0, `${path}: Figure-8 Genesis click updates Typewheel`);

    await page.locator("#fig8-canvas").scrollIntoViewIfNeeded();
    const apex = await page.evaluate(() => window.FIGURE8.apexPoint());
    await page.mouse.click(apex.x, apex.y);
    st = await page.evaluate(() => window.TYPEWHEEL.getState());
    check(st.apex === true, `${path}: Christ hinge selects apex`);

    await page.click("#ring-list .ring-item .ring-pick");
    st = await page.evaluate(() => window.TYPEWHEEL.getState());
    check(!!st.pin, `${path}: pattern pin from detail list`);

    await openFiltersIfNeeded(page);
    await page.fill("#q", "Passover");
    await page.waitForTimeout(80);
    await page.selectOption("#thread-sel", { index: 1 });
    await page.click('[data-str="suggestive"]');
    await page.click('[data-kind="l"]');
    await page.click('[data-edges="story"]');
    await page.click('[data-edges="both"]');
    await page.click('[data-edges="shared"]');
    await page.click('[data-orient-pick="stack"]');
    await page.click('[data-orient-pick="side"]');
    await page.click('[data-orient-pick="auto"]');
    await page.click("#reset-view");
    await page.waitForTimeout(80);

    const books = [0, 3, 18, 22, 39, 43, 65];
    for (const b of books) {
      await page.selectOption("#ring-sel", String(b));
      await page.locator("#fig8-canvas").scrollIntoViewIfNeeded();
      const pt = await page.evaluate((i) => window.FIGURE8.nodePoint(i), b);
      if (pt) await page.mouse.click(pt.x, pt.y);
    }
    await page.click("#reset-view");

    const m = await metrics(page);
    check(m.overflowX <= 0, `${path}: torture zero horizontal overflow`);
    check(errors.length === 0, `${path}: torture 0 console/page errors ${errors.join(" | ")}`);
    await page.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
