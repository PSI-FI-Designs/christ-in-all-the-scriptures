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
    await testNoAutoScroll(browser);
    await testChristAll(browser);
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
      for (const b of [3, 0, 18, 22, 39, 43, 65, 1, 40]) {
        const p = window.FIGURE8.nodePoint(b);
        if (inView(p)) return { ...p, book: b };
      }
    }
    const apex = window.FIGURE8.apexPoint();
    for (const b of [0, 3, 39, 43, 22]) {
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
      before = await page.evaluate(() => window.scrollY);
      const figArc = await visibleFigure8Point(page, "arc");
      check(!!figArc, `${prefix}: Figure-8 arc is tappable`);
      if (figArc) {
        await tapOrClick(page, figArc, c.touch);
        await assertScrollUntouched(page, `${prefix} Figure-8 arc`, before);
      }

      await place("figure8");
      before = await page.evaluate(() => window.scrollY);
      const figBook = await visibleFigure8Point(page, "book");
      check(!!figBook, `${prefix}: Figure-8 book is tappable`);
      if (figBook) {
        await tapOrClick(page, figBook, c.touch);
        await page.waitForFunction((b) => window.TYPEWHEEL.getState().sel === b, figBook.book);
        await assertScrollUntouched(page, `${prefix} Figure-8 book`, before);
      }

      await place("figure8");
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

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
