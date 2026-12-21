/**
 * Stress tests for the Typewheel: clicks, filters, deep links, history, languages, viewports.
 * Run: node tests/typewheel.test.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = process.env.PORT || "8765";
const PREFIX = "/christ-in-all-the-scriptures";
const BASE = `http://127.0.0.1:${PORT}${PREFIX}`;
const SHOTS = "/opt/cursor/artifacts";
const PATTERN = "josephs-bones-buried-at-shechem";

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

async function waitWheel(page) {
  await page.waitForSelector("#ring svg .ln", { timeout: 20000 });
  await page.waitForSelector("#ring-list .ring-item", { timeout: 20000 });
}

function patternOf(url) {
  return new URL(url).searchParams.get("pattern");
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
    await testDesktop(browser);
    await testHistory(browser);
    await testFilters(browser);
    await testDeepLinks(browser);
    await testLanguages(browser);
    await testMobile(browser);
    await testRootAndSubpath(browser);
  } finally {
    await browser.close();
    server.kill();
  }
  if (failures.length) {
    console.error(`\n${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log("\nAll Typewheel stress checks passed.");
}

async function testDesktop(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  track(page, errors);
  await quiet(page);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await waitWheel(page);
  check(await page.locator("#conf-sel").count() === 0, "confidence dropdown is gone");
  check(await page.locator("#ring-mode-match").count() === 0, "match-the-map toggle is gone");
  check(await page.locator("#ring-line-filters [data-str='explicit']").count() === 1, "strength pills remain");
  check(await page.locator("#view-wheel").count() === 1, "wheel/list toggle remains");

  const arcId = await page.locator("#ring .ln").nth(4).getAttribute("data-p");
  await page.locator(`#ring .ln[data-p="${arcId}"]`).first().dispatchEvent("click");
  await page.waitForSelector(`.ring-study[data-pattern="${arcId}"] blockquote`, { state: "attached", timeout: 15000 });
  const url = new URL(page.url());
  check(url.searchParams.get("pattern") === arcId, "arc click puts the pattern in the query");
  check(!url.pathname.includes("/pattern/"), "arc click stays on the map document");
  check(await page.locator("#ring svg").count() === 1, "wheel stays on screen after the click");
  const ot = await page.locator(".ring-study .prop-label").allTextContents();
  check(ot.some((t) => /old testament/i.test(t)), "study shows the Old Testament label");
  check(ot.some((t) => /new testament/i.test(t)), "study shows the New Testament label");
  check(ot.some((t) => /theme thread/i.test(t)), "study shows theme threads");
  check(ot.some((t) => /era map/i.test(t)), "study shows the era map");
  await page.screenshot({ path: `${SHOTS}/typewheel-desktop-study.png` });

  const second = await page.locator("#ring-list .ring-item").nth(3).getAttribute("data-p");
  await page.locator(`#ring-list .ring-item[data-p="${second}"] .ring-pick`).click();
  await page.waitForSelector(`.ring-study[data-pattern="${second}"]`, { state: "attached", timeout: 10000 });
  check(patternOf(page.url()) === second, "list click replaces the open study");
  check(await page.locator("#ring svg").count() === 1, "wheel remains after a second click");

  await page.locator("#book-panel-close").click();
  check(await page.locator(".ring-study").count() === 0, "close clears the study");
  check(!patternOf(page.url()), "close drops the pattern from the URL");
  check(await page.locator("#ring-list .ring-item").count() > 0, "the connection list stays open");

  // Rapid clicks across arcs and list rows.
  const ids = [];
  const arcs = page.locator("#ring .ln");
  const arcCount = Math.min(await arcs.count(), 8);
  for (let i = 0; i < arcCount; i++) {
    const id = await arcs.nth(i).getAttribute("data-p");
    if (!id || ids.includes(id)) continue;
    await arcs.nth(i).dispatchEvent("click");
    ids.push(id);
  }
  const rows = page.locator("#ring-list .ring-item");
  const rowCount = Math.min(await rows.count(), 10);
  for (let i = 0; i < rowCount; i++) {
    const id = await rows.nth(i).getAttribute("data-p");
    if (!id || ids[ids.length - 1] === id) continue;
    await rows.nth(i).locator(".ring-pick").click();
    ids.push(id);
  }
  const last = ids[ids.length - 1];
  await page.waitForSelector(`.ring-study[data-pattern="${last}"]`, { state: "attached", timeout: 10000 });
  check(patternOf(page.url()) === last, "rapid clicks leave the last connection selected");
  check(errors.length === 0, "desktop run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testHistory(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  track(page, errors);
  await quiet(page);
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await waitWheel(page);
  const ids = [];
  const rows = page.locator("#ring-list .ring-item");
  const n = Math.min(await rows.count(), 12);
  for (let i = 0; i < n; i++) {
    const id = await rows.nth(i).getAttribute("data-p");
    await rows.nth(i).locator(".ring-pick").click();
    await page.waitForFunction((want) => new URL(location.href).searchParams.get("pattern") === want, id);
    ids.push(id);
  }
  check(ids.length >= 10, "recorded at least 10 history transitions (" + ids.length + ")");
  for (let i = ids.length - 1; i > 0; i--) {
    await page.goBack();
    await page.waitForFunction((want) => new URL(location.href).searchParams.get("pattern") === want, ids[i - 1]);
    const shown = await page.locator(".ring-study").getAttribute("data-pattern");
    check(shown === ids[i - 1], "back shows " + ids[i - 1]);
  }
  for (let i = 1; i < ids.length; i++) {
    await page.goForward();
    await page.waitForFunction((want) => new URL(location.href).searchParams.get("pattern") === want, ids[i]);
    const shown = await page.locator(".ring-study").getAttribute("data-pattern");
    check(shown === ids[i], "forward shows " + ids[i]);
  }
  check(errors.length === 0, "history run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testFilters(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  track(page, errors);
  await quiet(page);
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await waitWheel(page);

  await page.locator("[data-str='suggestive']").click();
  await page.waitForFunction(() => new URL(location.href).searchParams.get("str") === "explicit,strong");
  const suggestiveLeft = await page.locator("#ring .ln.suggestive:not(.ghost)").count();
  check(suggestiveLeft === 0, "turning suggestive off hides those lines");

  await page.locator("[data-str='explicit']").click();
  await page.locator("[data-str='strong']").click();
  await page.waitForSelector("#ring-list .ring-empty, #ring .ring-none-t");
  check((await page.locator("#ring-list .ring-item").count()) === 0, "all strengths off shows an empty list");

  await page.locator("#reset-view").click();
  await page.waitForFunction(() => !new URL(location.href).searchParams.get("str"));
  check(await page.locator("[data-str='suggestive']").getAttribute("aria-pressed") === "true", "reset turns strength back on");
  check((await page.locator("#ring-list .ring-item").count()) > 0, "reset restores the list");

  await page.locator("#ring-line-filters [data-kind='l']").click();
  await page.waitForFunction(() => new URL(location.href).searchParams.get("kind") === "t");
  await page.locator("#reset-view").click();

  await page.locator("#q").fill("zzzznotapattern");
  await page.waitForSelector("#ring-list .ring-empty");
  check((await page.locator("#catalog-empty").isVisible()) || (await page.locator("#ring-list .ring-empty").count()) === 1, "unknown search has an empty state");
  await page.locator("#reset-view").click();
  await page.waitForFunction(() => !new URL(location.href).searchParams.get("q"));

  await page.locator("#q").fill("Joseph");
  await page.waitForFunction(() => document.querySelectorAll("#ring-list .ring-item").length > 0);
  await page.locator("#ring-sel").selectOption("1");
  await page.waitForFunction(() => new URL(location.href).searchParams.get("ring") === "Exo");
  check((await page.locator("#ring-meta").innerText()).length > 0, "book change updates the count line");

  const thread = await page.locator("#thread-sel option").nth(1).getAttribute("value");
  await page.locator("#thread-sel").selectOption(thread);
  await page.waitForFunction((id) => new URL(location.href).searchParams.get("thread") === id, thread);
  await page.locator("#map-sel").selectOption({ index: 1 });
  await page.waitForFunction(() => !!new URL(location.href).searchParams.get("era"));
  await page.screenshot({ path: `${SHOTS}/typewheel-filters.png` });
  await page.locator("#reset-view").click();
  await page.waitForFunction(() => {
    const u = new URL(location.href);
    return !u.searchParams.get("q") && !u.searchParams.get("thread") && !u.searchParams.get("era") && !u.searchParams.get("str");
  });
  check((await page.locator("#ring .ln:not(.ghost)").count()) > 0, "reset after combined filters restores lines");
  check(errors.length === 0, "filter run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testDeepLinks(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  track(page, errors);
  await quiet(page);
  await page.goto(`${BASE}/?pattern=${PATTERN}#book-ring`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"] blockquote`, { state: "attached", timeout: 15000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"] blockquote`, { state: "attached", timeout: 15000 });
  check(await page.locator("#ring svg").count() === 1, "refresh on the wheel URL keeps the wheel and the study");
  await page.screenshot({ path: `${SHOTS}/typewheel-deeplink-refresh.png` });

  await page.goto(`${BASE}/pattern/${PATTERN}/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("h1.pp-title");
  check((await page.locator("blockquote.quote").count()) > 0, "pattern page shows Scripture quotes");
  check(await page.locator(".prop-label", { hasText: "Old Testament" }).count() === 1, "pattern page shows the Old Testament");
  check(await page.locator(".nav a", { hasText: "About" }).count() === 1, "pattern page keeps the top navigation");
  await page.reload({ waitUntil: "domcontentloaded" });
  check((await page.locator("h1.pp-title").innerText()).length > 0, "refresh on /pattern/<slug>/ keeps the study");
  await page.screenshot({ path: `${SHOTS}/typewheel-pattern-page.png` });
  await page.locator(".pp-open a").click();
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"] blockquote`, { state: "attached", timeout: 15000 });
  check(patternOf(page.url()) === PATTERN, "Open in the map returns to the wheel with the connection open");
  check(errors.length === 0, "deep-link run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testLanguages(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  track(page, errors);
  await quiet(page);
  await page.goto(`${BASE}/?pattern=${PATTERN}#book-ring`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"] blockquote`, { state: "attached", timeout: 15000 });
  await page.locator('.lang a[data-lang="es"]').click();
  await page.waitForSelector("html[lang='es']");
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"]`, { timeout: 15000 });
  const esUrl = new URL(page.url());
  check(esUrl.pathname.includes("/es/"), "Español keeps the language path");
  check(esUrl.searchParams.get("pattern") === PATTERN, "Español keeps the open connection");
  await page.waitForSelector(".ring-study .prop-label", { timeout: 15000 });
  const esLabels = (await page.locator(".ring-study .prop-label").allTextContents()).join(" ");
  check(/antiguo testamento/i.test(esLabels), "Spanish study uses Spanish labels");
  await page.screenshot({ path: `${SHOTS}/typewheel-espanol.png` });

  await page.locator('.lang a[data-lang="da"]').click();
  await page.waitForSelector("html[lang='da']");
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"]`, { timeout: 15000 });
  check(new URL(page.url()).pathname.includes("/da/"), "Dansk keeps the language path");
  check(new URL(page.url()).searchParams.get("pattern") === PATTERN, "Dansk keeps the open connection");
  const daLabels = (await page.locator(".ring-study .prop-label").allTextContents()).join(" ");
  check(/gamle testamente/i.test(daLabels), "Danish study uses Danish labels");

  await page.locator('.lang a[data-lang="en"]').click();
  await page.waitForSelector("html[lang='en']");
  await page.waitForSelector(`.ring-study[data-pattern="${PATTERN}"] blockquote`, { state: "attached", timeout: 15000 });
  check(!new URL(page.url()).pathname.includes("/es/") && !new URL(page.url()).pathname.includes("/da/"), "English returns to the English map");
  check(errors.length === 0, "language run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testMobile(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  track(page, errors);
  await quiet(page);
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#ring svg .ln", { timeout: 20000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 1, "mobile layout does not overflow sideways (" + overflow + "px)");
  await page.locator("#ring-filters-toggle").click();
  check(await page.locator("#q").isVisible(), "mobile filters open the search field");
  await page.locator("[data-str='suggestive']").click();
  await page.locator("#ring-filters-toggle").click();
  const id = await page.locator("#ring .ln:not(.ghost)").nth(2).getAttribute("data-p");
  await page.locator(`#ring .ln:not(.ghost)[data-p="${id}"]`).first().dispatchEvent("click");
  await page.waitForSelector(`.ring-study[data-pattern="${id}"]`, { state: "attached", timeout: 15000 });
  const studyBox = await page.locator(".ring-study").boundingBox();
  check(!!studyBox && studyBox.width > 40, "mobile study is on screen");
  await page.screenshot({ path: `${SHOTS}/typewheel-mobile.png`, fullPage: false });
  const overflowAfter = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflowAfter <= 1, "mobile layout stays within the screen after a click (" + overflowAfter + "px)");
  check(errors.length === 0, "mobile run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testRootAndSubpath(browser) {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  track(page, errors);
  await quiet(page);
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "domcontentloaded" });
  await waitWheel(page);
  const id = await page.locator("#ring-list .ring-item").first().getAttribute("data-p");
  await page.locator("#ring-list .ring-item").first().locator(".ring-pick").click();
  await page.waitForSelector(`.ring-study[data-pattern="${id}"]`, { state: "attached", timeout: 15000 });
  const url = new URL(page.url());
  check(url.pathname === "/", "local dev root stays on /");
  check(url.searchParams.get("pattern") === id, "local dev root records the pattern in the query");
  check(errors.length === 0, "local-root run has no console errors: " + errors.join(" | "));
  await page.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
