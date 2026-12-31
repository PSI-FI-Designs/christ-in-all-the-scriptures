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
  await page.waitForFunction(() => window.DETAIL_READY === true, { timeout: 20000 });
}

async function waitCardsForSelectedBook(page) {
  await page.waitForFunction(() => {
    const sel = window.TYPEWHEEL?.getState?.().sel;
    const name = window.MAP?.radial?.books?.[sel]?.name;
    const summary = document.querySelector("#ring-list .ring-all summary")?.textContent || "";
    return Number.isInteger(sel) && !!name && summary.includes(name) && !!document.querySelector("#ring-list .ring-item");
  }, { timeout: 15000 });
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
    const figCol = document.querySelector(".pair-figure8");
    const twCol = document.querySelector(".pair-typewheel");
    const cards = document.getElementById("book-panel");
    const figTop = figCol ? figCol.getBoundingClientRect().top + window.scrollY : 0;
    const twTop = twCol ? twCol.getBoundingClientRect().top + window.scrollY : 0;
    const cardTop = cards && !cards.hidden ? cards.getBoundingClientRect().top + window.scrollY : 0;
    const figLeft = figCol ? figCol.getBoundingClientRect().left : 0;
    const twLeft = twCol ? twCol.getBoundingClientRect().left : 0;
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
      figTop,
      twTop,
      cardTop,
      figLeft,
      twLeft,
      cardsVisible: !!(cards && !cards.hidden && cards.classList.contains("open")),
      cardCount: document.querySelectorAll("#ring-list .ring-item").length,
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
    await testNoAutoScroll(browser);
    await testChristAll(browser);
    await testOrderAndPalette(browser);
    await testI18nAndRationale(browser);
    await testAboutAndFooter(browser);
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
    { w: 360, h: 740, dpr: 3, orient: "stack", shot: null },
    { w: 390, h: 844, dpr: 3, orient: "stack", shot: "unified-390x844.png" },
    { w: 712, h: 1000, dpr: 2, orient: "stack", shot: "unified-712x1000.png" },
    { w: 1280, h: 800, dpr: 2, orient: "side", shot: null },
    { w: 1440, h: 900, dpr: 2, orient: "side", shot: "unified-1440x900.png" },
    { w: 844, h: 390, dpr: 3, orient: "side", shot: null },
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
    check(m.cardsVisible && m.cardCount > 0, `${c.w}x${c.h}: filtered connection cards are present`);
    if (c.orient === "stack") {
      check(m.figTop < m.twTop, `${c.w}x${c.h}: Figure-8 sits above the Typewheel`);
      check(m.twTop < m.cardTop, `${c.w}x${c.h}: connection cards sit below the Typewheel`);
    } else {
      check(m.figLeft < m.twLeft, `${c.w}x${c.h}: Figure-8 sits left of the Typewheel`);
      check(Math.max(m.figTop, m.twTop) < m.cardTop, `${c.w}x${c.h}: connection cards sit below the pair`);
    }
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
      await page.selectOption("#ring-sel", "1");
      await page.waitForFunction(() => window.TYPEWHEEL.getState().sel === 1);
      await waitCardsForSelectedBook(page);
      const pinId = await page.locator("#ring-list .ring-item").first().getAttribute("data-p");
      if (pinId) {
        await page.locator(`#ring-list .ring-item[data-p="${pinId}"] .ring-pick`).click();
        await page.waitForSelector(`.ring-study[data-pattern="${pinId}"]`, { state: "attached", timeout: 15000 });
      }
      await page.locator("#book-ring").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/${c.shot}`, fullPage: false });
      if (c.w === 390 && c.h === 844) {
        await page.locator("#fig8-wrap").scrollIntoViewIfNeeded();
        await page.locator("#fig8-wrap").screenshot({ path: `${SHOTS}/figure8-390x844.png` });
        await page.locator("#ring").scrollIntoViewIfNeeded();
        await page.locator(".pair-typewheel").screenshot({ path: `${SHOTS}/typewheel-390x844.png` });
        await page.locator(".ring-study").scrollIntoViewIfNeeded();
        await page.locator(".ring-study").screenshot({ path: `${SHOTS}/connection-detail-390x844.png` });
      }
      if (c.w === 1440 && c.h === 900) {
        await page.locator("#pair-layout").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SHOTS}/pair-1440x900.png`, fullPage: false });
      }
      await page.locator("#book-panel").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/${c.shot.replace(".png", "-cards.png")}`, fullPage: false });
    }
    await page.close();
  }
}

async function testOscillation(browser) {
  for (const width of [360, 712, 1440]) {
    const height = width === 360 ? 740 : width === 712 ? 1000 : 900;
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

async function instantScroll(page, y) {
  await page.evaluate((top) => {
    window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "instant" });
  }, y);
}

async function bothWheelsVisible(page) {
  return page.evaluate(() => {
    const ring = document.getElementById("ring").getBoundingClientRect();
    const fig = document.getElementById("fig8-canvas").getBoundingClientRect();
    const seen = (r) => r.bottom > 8 && r.top < window.innerHeight - 8 && r.height > 20;
    return seen(ring) && seen(fig);
  });
}

async function scrollTargetIntoView(page, target) {
  const y = await page.evaluate((want) => {
    const el = want === "figure8" ? document.getElementById("fig8-canvas") : document.getElementById("ring");
    return el.getBoundingClientRect().top + window.scrollY - 88;
  }, target);
  await instantScroll(page, y);
}

async function scrollMidPair(page) {
  const y = await page.evaluate(() => {
    const ring = document.getElementById("ring").getBoundingClientRect();
    const fig = document.getElementById("fig8-canvas").getBoundingClientRect();
    const top = ring.top + window.scrollY;
    const bot = fig.bottom + window.scrollY;
    return (top + bot) / 2 - window.innerHeight / 2;
  });
  await instantScroll(page, y);
}

async function visibleTypewheelPoint(page, kind) {
  return page.evaluate((want) => {
    const header = document.querySelector(".site-header");
    const hh = header ? header.getBoundingClientRect().bottom : 0;
    const inView = (x, y) => y >= hh + 6 && y <= window.innerHeight - 10 && x >= 6 && x <= window.innerWidth - 6;
    const hitOk = (el, sel) => el && el.closest && el.closest(sel);
    if (want === "arc") {
      for (const g of document.querySelectorAll("#ring .ln:not(.ghost) .ln-hit")) {
        const r = g.getBoundingClientRect();
        const samples = [
          [r.left + r.width / 2, r.top + r.height / 2],
          [r.left + r.width * 0.4, r.top + r.height * 0.6],
          [r.left + r.width * 0.6, r.top + r.height * 0.4],
        ];
        for (const [x, y] of samples) {
          if (!inView(x, y)) continue;
          const el = document.elementFromPoint(x, y);
          const ln = hitOk(el, "#ring .ln:not(.ghost)");
          if (ln) return { x, y, id: ln.dataset.p };
        }
      }
    } else {
      for (const g of document.querySelectorAll("#ring .slice-g")) {
        const r = g.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        if (!inView(x, y)) continue;
        const el = document.elementFromPoint(x, y);
        const slice = hitOk(el, "#ring .slice-g");
        if (slice) return { x, y, book: slice.dataset.b };
      }
    }
    return null;
  }, kind);
}

async function visibleFigure8Point(page, kind) {
  return page.evaluate((want) => {
    const header = document.querySelector(".site-header");
    const hh = header ? header.getBoundingClientRect().bottom : 0;
    const inView = (p) => p && p.y >= hh + 6 && p.y <= window.innerHeight - 10 && p.x >= 6 && p.x <= window.innerWidth - 6;
    if (want === "apex") {
      const p = window.FIGURE8.apexPoint();
      return inView(p) ? p : null;
    }
    if (want === "book") {
      for (let b = 0; b < 66; b++) {
        const p = window.FIGURE8.nodePoint(b);
        if (inView(p)) return { ...p, book: b };
      }
    }
    const apex = window.FIGURE8.apexPoint();
    for (let b = 0; b < 66; b++) {
      const n = window.FIGURE8.nodePoint(b);
      if (!n || !apex) continue;
      const p = { x: n.x + (apex.x - n.x) * 0.45, y: n.y + (apex.y - n.y) * 0.45 };
      if (inView(p)) return p;
    }
    return null;
  }, kind);
}

async function tapOrClick(page, pt, touch) {
  if (touch) await page.touchscreen.tap(pt.x, pt.y);
  else await page.mouse.click(pt.x, pt.y);
}

async function assertScrollUntouched(page, label, before) {
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => window.scrollY);
  check(Math.abs(after - before) <= 1, `${label}: window.scrollY stayed put (${before} -> ${after})`);
}

async function testNoAutoScroll(browser) {
  const cases = [
    { w: 390, h: 844, dpr: 3, touch: true },
    { w: 1440, h: 900, dpr: 2, touch: false },
  ];
  for (const c of cases) {
    const page = await browser.newPage({
      viewport: { width: c.w, height: c.h },
      deviceScaleFactor: c.dpr,
      hasTouch: c.touch,
    });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await ready(page);

    for (const pos of ["pair", "mid"]) {
      const prefix = `${c.w}x${c.h} ${pos}`;
      const place = async (target) => {
        if (pos === "pair") await scrollTargetIntoView(page, target);
        else await scrollMidPair(page);
        await page.waitForTimeout(40);
        if (pos === "mid") check(await bothWheelsVisible(page), `${prefix}: both wheels visible`);
      };

      await place("typewheel");
      let before = await page.evaluate(() => window.scrollY);
      const arc = await visibleTypewheelPoint(page, "arc");
      check(!!arc, `${prefix}: Typewheel arc is tappable`);
      if (arc) {
        await tapOrClick(page, arc, c.touch);
        await page.waitForSelector(`.ring-study[data-pattern="${arc.id}"]`, { state: "attached", timeout: 15000 });
        const pin = await page.evaluate(() => window.TYPEWHEEL.getState().pin);
        check(pin === arc.id, `${prefix}: Typewheel arc updates the detail card`);
        await assertScrollUntouched(page, `${prefix} Typewheel arc`, before);
      }

      await place("typewheel");
      before = await page.evaluate(() => window.scrollY);
      const book = await visibleTypewheelPoint(page, "book");
      check(!!book, `${prefix}: Typewheel book is tappable`);
      if (book) {
        const selBefore = await page.evaluate(() => window.TYPEWHEEL.getState().sel);
        await tapOrClick(page, book, c.touch);
        await page.waitForFunction((prev) => window.TYPEWHEEL.getState().sel !== prev, selBefore);
        await assertScrollUntouched(page, `${prefix} Typewheel book`, before);
      }

      await place("figure8");
      if (pos === "mid" && !(await visibleFigure8Point(page, "arc"))) await scrollTargetIntoView(page, "figure8");
      before = await page.evaluate(() => window.scrollY);
      const figArc = await visibleFigure8Point(page, "arc");
      check(!!figArc, `${prefix}: Figure-8 arc is tappable`);
      if (figArc) {
        await tapOrClick(page, figArc, c.touch);
        await assertScrollUntouched(page, `${prefix} Figure-8 arc`, before);
      }

      await place("figure8");
      if (pos === "mid" && !(await visibleFigure8Point(page, "book"))) await scrollTargetIntoView(page, "figure8");
      before = await page.evaluate(() => window.scrollY);
      const figBook = await visibleFigure8Point(page, "book");
      check(!!figBook, `${prefix}: Figure-8 book is tappable`);
      if (figBook) {
        await tapOrClick(page, figBook, c.touch);
        await page.waitForFunction((b) => window.TYPEWHEEL.getState().sel === b, figBook.book);
        await assertScrollUntouched(page, `${prefix} Figure-8 book`, before);
      }

      await place("figure8");
      if (pos === "mid" && !(await visibleFigure8Point(page, "apex"))) await scrollTargetIntoView(page, "figure8");
      before = await page.evaluate(() => window.scrollY);
      const apex = await visibleFigure8Point(page, "apex");
      check(!!apex, `${prefix}: Figure-8 Christ hinge is tappable`);
      if (apex) {
        await tapOrClick(page, apex, c.touch);
        await page.waitForFunction(() => window.TYPEWHEEL.getState().apex === true);
        const study = await page.locator(".ring-study h3").first().textContent();
        check(!!study, `${prefix}: Christ hinge updates the detail card`);
        await assertScrollUntouched(page, `${prefix} Figure-8 Christ hinge`, before);
      }
    }

    const m = await metrics(page);
    check(m.overflowX <= 0, `${c.w}x${c.h}: no-autoscroll zero horizontal overflow (${m.overflowX})`);
    check(errors.length === 0, `${c.w}x${c.h}: no-autoscroll 0 console/page errors ${errors.join(" | ")}`);
    await page.close();
  }
}

async function waitPaint(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function highlight(page) {
  return page.evaluate(() => window.FIGURE8.getHighlight());
}

async function nodeLuma(page, book) {
  return page.evaluate((b) => {
    const canvas = document.getElementById("fig8-canvas");
    const ctx = canvas.getContext("2d");
    const pt = window.FIGURE8.nodePoint(b);
    const box = canvas.getBoundingClientRect();
    const x = Math.round((pt.x - box.left) * (canvas.width / box.width));
    const y = Math.round((pt.y - box.top) * (canvas.height / box.height));
    const d = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data;
    return d[0] + d[1] + d[2];
  }, book);
}

async function christRingLuma(page) {
  return page.evaluate(() => {
    const canvas = document.getElementById("fig8-canvas");
    const ctx = canvas.getContext("2d");
    const apex = window.FIGURE8.apexPoint();
    const box = canvas.getBoundingClientRect();
    const sx = canvas.width / box.width;
    const sy = canvas.height / box.height;
    let best = 0;
    for (const ang of [0, 0.7, 1.4, 2.1, 2.8, 3.5, 4.2, 4.9, 5.6]) {
      const x = Math.round((apex.x - box.left + Math.cos(ang) * 21.7) * sx);
      const y = Math.round((apex.y - box.top + Math.sin(ang) * 21.7) * sy);
      const d = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data;
      best = Math.max(best, d[0] + d[1] + d[2]);
    }
    return best;
  });
}

async function dimBookAwayFrom(page, focus) {
  return page.evaluate((sel) => {
    const books = [65, 43, 39, 22, 18, 3, 1, 40, 58, 12, 30];
    for (const b of books) {
      if (b === sel) continue;
      if (window.FIGURE8.nodePoint(b)) return b;
    }
    return 65;
  }, focus);
}

async function testChristAll(browser) {
  const cases = [
    { w: 390, h: 844, dpr: 3, touch: true, shot: "figure8-christ-all-390.png" },
    { w: 1440, h: 900, dpr: 2, touch: false, shot: "figure8-christ-all-1440.png" },
  ];
  for (const c of cases) {
    const page = await browser.newPage({
      viewport: { width: c.w, height: c.h },
      deviceScaleFactor: c.dpr,
      hasTouch: c.touch,
    });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await ready(page);
    await page.locator("#fig8-canvas").scrollIntoViewIfNeeded();
    await waitPaint(page);

    const prefix = `${c.w}x${c.h} Christ-all`;
    const before = await highlight(page);
    check(before.apex === false, `${prefix}: starts in single-book focus`);
    check(before.christAll === false, `${prefix}: Christ-all is off before the medallion tap`);
    check(before.litBooks < before.visibleBooks || before.litEdges < before.visibleEdges,
      `${prefix}: single-book focus does not light the whole web (${before.litBooks}/${before.visibleBooks} books, ${before.litEdges}/${before.visibleEdges} edges)`);

    const dimBook = await dimBookAwayFrom(page, before.selectedBook);
    const dimBefore = await nodeLuma(page, dimBook);
    const ringBefore = await christRingLuma(page);

    await scrollTargetIntoView(page, "figure8");
    let scrollBefore = await page.evaluate(() => window.scrollY);
    const apex = await visibleFigure8Point(page, "apex");
    check(!!apex, `${prefix}: Christ medallion is tappable`);
    if (apex) {
      await tapOrClick(page, apex, c.touch);
      await page.waitForFunction(() => window.TYPEWHEEL.getState().apex === true);
      await waitPaint(page);
      await assertScrollUntouched(page, `${prefix} Christ medallion`, scrollBefore);
    }

    const all = await highlight(page);
    check(all.apex === true && all.christAll === true, `${prefix}: Christ medallion activates Christ-all`);
    check(all.christRing === true, `${prefix}: Christ medallion reports the active highlight ring`);
    check(all.focusBook === null, `${prefix}: Christ-all clears single-book focus (got ${all.focusBook})`);
    check(all.visibleBooks > 0 && all.litBooks === all.visibleBooks,
      `${prefix}: every visible book is lit (${all.litBooks}/${all.visibleBooks})`);
    check(all.visibleEdges > 0 && all.litEdges === all.visibleEdges,
      `${prefix}: every visible connection is lit (${all.litEdges}/${all.visibleEdges})`);
    check(all.visibleSpokes > 0 && all.litSpokes === all.visibleSpokes,
      `${prefix}: every visible Christ spoke is lit (${all.litSpokes}/${all.visibleSpokes})`);

    const dimAfter = await nodeLuma(page, dimBook);
    check(dimAfter > dimBefore + 40, `${prefix}: previously dim book ${dimBook} brightens (${dimBefore} -> ${dimAfter})`);
    const ringAfter = await christRingLuma(page);
    check(ringAfter > ringBefore + 30, `${prefix}: Christ highlight ring is brighter (${ringBefore} -> ${ringAfter})`);

    await page.locator("#fig8-wrap").screenshot({ path: `${SHOTS}/${c.shot}` });

    await openFiltersIfNeeded(page);
    await page.click('[data-str="suggestive"]');
    await page.waitForTimeout(80);
    await waitPaint(page);
    const filtered = await highlight(page);
    check(filtered.christAll === true, `${prefix}: Christ-all stays on after a confidence filter`);
    check(filtered.litBooks === filtered.visibleBooks && filtered.litEdges === filtered.visibleEdges,
      `${prefix}: filtered visible web stays fully lit (${filtered.litBooks}/${filtered.visibleBooks} books, ${filtered.litEdges}/${filtered.visibleEdges} edges)`);
    await page.click('[data-str="suggestive"]');
    await page.waitForTimeout(80);
    await waitPaint(page);

    await scrollTargetIntoView(page, "figure8");
    scrollBefore = await page.evaluate(() => window.scrollY);
    const figBook = await visibleFigure8Point(page, "book");
    check(!!figBook, `${prefix}: Figure-8 book is tappable after Christ-all`);
    if (figBook) {
      await tapOrClick(page, figBook, c.touch);
      await page.waitForFunction((b) => {
        const st = window.TYPEWHEEL.getState();
        return st.apex === false && st.sel === b;
      }, figBook.book);
      await waitPaint(page);
      const back = await highlight(page);
      check(back.apex === false && back.christAll === false, `${prefix}: Figure-8 book tap exits Christ-all`);
      check(back.focusBook === figBook.book, `${prefix}: Figure-8 book tap restores single-book focus on ${figBook.book}`);
      check(back.litBooks < back.visibleBooks || back.litEdges < back.visibleEdges,
        `${prefix}: Figure-8 book tap no longer lights the whole web`);
      await assertScrollUntouched(page, `${prefix} Figure-8 book exit`, scrollBefore);
    }

    await scrollTargetIntoView(page, "figure8");
    const apexAgain = await visibleFigure8Point(page, "apex");
    if (apexAgain) {
      await tapOrClick(page, apexAgain, c.touch);
      await page.waitForFunction(() => window.TYPEWHEEL.getState().apex === true);
      await waitPaint(page);
    }

    if (!(await bothWheelsVisible(page))) await scrollMidPair(page);
    scrollBefore = await page.evaluate(() => window.scrollY);
    const twBook = await visibleTypewheelPoint(page, "book");
    check(!!twBook, `${prefix}: Typewheel book is tappable after Christ-all`);
    if (twBook) {
      await tapOrClick(page, twBook, c.touch);
      await page.waitForFunction((b) => {
        const st = window.TYPEWHEEL.getState();
        return st.apex === false && st.sel === Number(b);
      }, twBook.book);
      await waitPaint(page);
      const back = await highlight(page);
      check(back.apex === false && back.christAll === false, `${prefix}: Typewheel book tap exits Christ-all`);
      check(back.focusBook === Number(twBook.book), `${prefix}: Typewheel book tap restores single-book focus on ${twBook.book}`);
      await assertScrollUntouched(page, `${prefix} Typewheel book exit`, scrollBefore);
    }

    const apexThird = await visibleFigure8Point(page, "apex");
    if (!apexThird) await scrollTargetIntoView(page, "figure8");
    const apexDrop = await visibleFigure8Point(page, "apex");
    if (apexDrop) {
      await tapOrClick(page, apexDrop, c.touch);
      await page.waitForFunction(() => window.TYPEWHEEL.getState().apex === true);
      await waitPaint(page);
    }
    scrollBefore = await page.evaluate(() => window.scrollY);
    const current = await page.evaluate(() => String(window.TYPEWHEEL.getState().sel));
    const nextBook = current === "3" ? "18" : "3";
    await page.selectOption("#ring-sel", nextBook);
    await page.waitForFunction((b) => {
      const st = window.TYPEWHEEL.getState();
      return st.apex === false && st.sel === Number(b);
    }, nextBook);
    await waitPaint(page);
    const dropped = await highlight(page);
    check(dropped.apex === false && dropped.focusBook === Number(nextBook),
      `${prefix}: book dropdown exits Christ-all to book ${nextBook}`);
    await assertScrollUntouched(page, `${prefix} book dropdown exit`, scrollBefore);

    const m = await metrics(page);
    check(m.overflowX <= 0, `${c.w}x${c.h}: Christ-all zero horizontal overflow (${m.overflowX})`);
    check(errors.length === 0, `${c.w}x${c.h}: Christ-all 0 console/page errors ${errors.join(" | ")}`);
    await page.close();
  }
}

async function testOrderAndPalette(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  track(page, errors);
  await quiet(page);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await ready(page);

  const pal = await page.evaluate(() => ({
    fig: window.FIGURE8.getPalette(),
    tw: window.TYPEWHEEL.getPalette(),
    css: {
      stage: getComputedStyle(document.documentElement).getPropertyValue("--stage").trim(),
      explicit: getComputedStyle(document.documentElement).getPropertyValue("--explicit").trim(),
      strong: getComputedStyle(document.documentElement).getPropertyValue("--strong").trim(),
      suggestive: getComputedStyle(document.documentElement).getPropertyValue("--suggestive").trim(),
    },
    figStage: getComputedStyle(document.querySelector(".fig8-stage")).backgroundColor,
    twStage: getComputedStyle(document.querySelector(".ring-stage")).backgroundColor,
  }));
  check(pal.fig.stage === "#050509" && pal.tw.stage === "#050509", "both wheels share the obsidian stage");
  check(pal.fig.explicit === "#4dffa0" && pal.tw.explicit === "#4dffa0", "Explicit uses the original Typewheel emerald");
  check(pal.fig.strong === "#ffd23f" && pal.tw.strong === "#ffd23f", "Strong uses the original Typewheel gold");
  check(pal.fig.suggestive === "#c9d8ff" && pal.tw.suggestive === "#c9d8ff", "Suggestive uses the original Typewheel ice blue");
  check(pal.fig.explicit === pal.tw.explicit && pal.fig.strong === pal.tw.strong && pal.fig.suggestive === pal.tw.suggestive,
    "both wheels share Explicit / Strong / Suggestive colors");
  const expectedDiv = {
    pent: "#2a6cff", hist: "#a03cf0", wis: "#f3e4be", maj: "#f01e3c",
    min: "#f01e3c", gosp: "#ffb81c", paul: "#a3b4c8", gen: "#a3b4c8",
  };
  const divKeys = ["gosp", "paul", "gen", "maj", "wis", "pent", "min", "hist"];
  const figDiv = pal.fig.divisions || {};
  const twDiv = pal.tw.divisions || {};
  check(divKeys.every((k) => figDiv[k] === expectedDiv[k] && twDiv[k] === expectedDiv[k]),
    "Typewheel and Figure-8 division colors match the original Typewheel rim glass");
  const legend = await page.evaluate(() => {
    const dots = [...document.querySelectorAll("#fig8-legend .fig8-dot")].map((el) => getComputedStyle(el).backgroundColor);
    const shared = [...document.querySelectorAll(".ring-legend .line")].map((el) => getComputedStyle(el).borderTopColor);
    const confLegends = document.querySelectorAll("#fig8-legend-conf, .fig8-legend-conf").length;
    const sharedBlocks = document.querySelectorAll(".ring-legend").length;
    const credit = (document.querySelector(".ring-credit") || {}).textContent || "";
    return { dots, shared, confLegends, sharedBlocks, credit };
  });
  check(legend.dots.length === 8, `Figure-8 legend lists all 8 divisions (${legend.dots.length})`);
  check(legend.confLegends === 0, "Figure-8 card does not repeat the confidence legend");
  check(legend.sharedBlocks === 1 && legend.shared.length === 3, "one shared confidence legend sits below both wheels");
  check(/Typewheel\s·\sPSI-FI Designs/.test(legend.credit.replace(/\s+/g, " ")),
    `Typewheel watermark keeps a separator (${legend.credit})`);
  check(pal.css.explicit === pal.fig.explicit && pal.css.strong === pal.fig.strong && pal.css.suggestive === pal.fig.suggestive,
    "legend and badge tokens match the wheel palette");
  check(pal.figStage === pal.twStage, `both stages share one background (${pal.figStage} vs ${pal.twStage})`);
  check(pal.css.stage === "#050509", "CSS stage token is #050509");

  await page.selectOption("#ring-sel", "1");
  await page.waitForFunction(() => window.TYPEWHEEL.getState().sel === 1);
  await waitCardsForSelectedBook(page);
  const figBook = await page.evaluate(() => window.FIGURE8.getHighlight().selectedBook);
  check(figBook === 1, "book picker Exodus updates the Figure-8");
  const cards = await page.locator("#ring-list .ring-item").count();
  check(cards > 0, "Exodus filtered cards are listed under the Typewheel");

  await page.locator("#ring-next").scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => document.getElementById("ring-next").click());
  await page.waitForFunction(() => window.TYPEWHEEL.getState().sel === 2);
  await waitCardsForSelectedBook(page);
  const afterPicker = await page.evaluate(() => ({
    y: window.scrollY,
    sel: window.TYPEWHEEL.getState().sel,
    fig: window.FIGURE8.getHighlight().selectedBook,
    cards: document.querySelectorAll("#ring-list .ring-item").length,
  }));
  check(afterPicker.sel === 2 && afterPicker.fig === 2, "picker arrows keep Figure-8 and Typewheel in lockstep");
  check(afterPicker.cards > 0, "picker arrows refresh the filtered cards");
  check(Math.abs(afterPicker.y - before) <= 1, `picker arrows keep scrollY (${before} -> ${afterPicker.y})`);

  const pinId = await page.locator("#ring-list .ring-item").first().getAttribute("data-p");
  await page.locator(`#ring-list .ring-item[data-p="${pinId}"]`).scrollIntoViewIfNeeded();
  const beforePin = await page.evaluate(() => window.scrollY);
  await page.evaluate((id) => document.querySelector(`#ring-list .ring-item[data-p="${id}"] .ring-pick`).click(), pinId);
  await page.waitForSelector(`.ring-study[data-pattern="${pinId}"]`, { state: "attached", timeout: 15000 });
  const afterPin = await page.evaluate(() => window.scrollY);
  check(Math.abs(afterPin - beforePin) <= 1, `card selection keeps scrollY (${beforePin} -> ${afterPin})`);
  check(await page.locator(".ring-jump-map a[href='#the-map']").count() === 1, "selected card keeps a Jump to Map link");
  check(await page.locator(`#ring-list .ring-item.on[data-p="${pinId}"]`).count() === 1, "selected connection is highlighted in the cards");
  const badges = await page.evaluate(() => {
    const study = document.querySelector(".ring-study");
    if (!study) return { title: 0, confRows: 0, badges: 0 };
    const titleBadges = study.querySelectorAll(".ring-study-h .badge").length;
    const confRows = [...study.querySelectorAll(".prop-label")].filter((el) => /confidence/i.test(el.textContent || "")).length;
    return { title: titleBadges, confRows, badges: study.querySelectorAll(".badge").length };
  });
  check(badges.title === 1 && badges.badges === 1 && badges.confRows === 0,
    `connection detail shows the confidence badge once by the title (${JSON.stringify(badges)})`);

  check(errors.length === 0, "order/palette run has no console errors: " + errors.join(" | "));
  await page.close();
}

async function testI18nAndRationale(browser) {
  for (const path of ["/", "/es/", "/da/"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    track(page, errors);
    await quiet(page);
    await page.goto(BASE + path, { waitUntil: "networkidle" });
    await ready(page);
    await page.waitForFunction(() => (document.getElementById("ring-meta")?.textContent || "").trim().length > 0);
    await page.waitForSelector("#fig8-legend .fig8-key", { timeout: 15000 });
    const info = await page.evaluate(() => {
      const figCol = document.querySelector(".pair-figure8");
      const stats = document.getElementById("ring-meta");
      const legend = document.getElementById("fig8-legend");
      return {
        figHeading: figCol ? figCol.querySelector(".pair-label") : null,
        figAria: figCol?.getAttribute("aria-label") || "",
        tw: document.querySelector(".pair-typewheel .pair-label")?.textContent || "",
        ringH: document.getElementById("ring-h")?.textContent || "",
        stats: (stats?.textContent || "").trim(),
        legendKeys: legend ? legend.querySelectorAll(".fig8-key").length : 0,
        html: document.documentElement.outerHTML,
      };
    });
    check(!info.figHeading, `${path}: FIGURE-8 heading is absent`);
    check(info.ringH === "Typewheel", `${path}: visible section heading is exactly "Typewheel" (got ${JSON.stringify(info.ringH)})`);
    check(info.figAria.length > 0, `${path}: Figure-8 section keeps a localized aria-label (${info.figAria})`);
    check(info.stats.length > 0, `${path}: stats line remains present (${info.stats})`);
    check(info.legendKeys === 8, `${path}: Figure-8 legend remains present (${info.legendKeys} keys)`);
    check(info.tw.length > 0, `${path}: Typewheel pair label is present`);
    check(!/rationale/i.test(info.html), `${path}: no rationale leak in the document`);
    check(errors.length === 0, `${path}: i18n run has no console errors ${errors.join(" | ")}`);
    await page.close();
  }
}

async function testAboutAndFooter(browser) {
  const cases = [
    {
      home: "/",
      about: "/about/",
      gone: ["one day at a time", "Each day's study", "I review every connection myself"],
      footer: "Posts and updates are on X at",
      kept: "I'm building it as I read through Scripture. Each study adds new connections",
    },
    {
      home: "/es/",
      about: "/es/about/",
      gone: ["día a día", "El estudio de cada día", "reviso personalmente cada conexión"],
      footer: "Las publicaciones y las novedades están en X, en",
      kept: "Lo estoy construyendo mientras leo las Escrituras. Cada estudio añade nuevas conexiones",
    },
    {
      home: "/da/",
      about: "/da/about/",
      gone: ["én dag ad gangen", "Hver dags studium", "jeg gennemgår selv hver forbindelse"],
      footer: "Opslag og opdateringer findes på X hos",
      kept: "Jeg bygger det, mens jeg læser gennem Skriften. Hvert studium tilføjer nye forbindelser",
    },
  ];
  for (const c of cases) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    track(page, errors);
    await quiet(page);

    await page.goto(BASE + c.home, { waitUntil: "networkidle" });
    await ready(page);
    const home = await page.evaluate(() => ({
      about: document.getElementById("about")?.innerText || "",
      footer: document.querySelector(".site-footer")?.innerText || "",
      html: document.documentElement.outerHTML,
    }));
    for (const phrase of c.gone) {
      check(!home.about.includes(phrase), `${c.home}: About section no longer contains ${JSON.stringify(phrase)}`);
    }
    check(home.about.includes(c.kept), `${c.home}: About section keeps the updated building sentence`);
    check(home.footer.includes(c.footer), `${c.home}: footer shows ${JSON.stringify(c.footer)}`);
    check(!/rationale/i.test(home.html), `${c.home}: no rationale leak in the document`);

    await page.goto(BASE + c.about, { waitUntil: "networkidle" });
    const aboutPage = await page.evaluate(() => ({
      text: document.body?.innerText || "",
      footer: document.querySelector(".site-footer")?.innerText || "",
      html: document.documentElement.outerHTML,
    }));
    for (const phrase of c.gone) {
      check(!aboutPage.text.includes(phrase), `${c.about}: About page no longer contains ${JSON.stringify(phrase)}`);
    }
    check(aboutPage.footer.includes(c.footer), `${c.about}: footer shows ${JSON.stringify(c.footer)}`);
    check(!/rationale/i.test(aboutPage.html), `${c.about}: no rationale leak in the document`);
    check(errors.length === 0, `${c.home} about/footer run has no console errors ${errors.join(" | ")}`);
    await page.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
