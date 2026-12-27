/* Book ring: all 66 books on one wheel. The selected book sits in the bottom
   third with a tick per chapter; the other 65 share the top two thirds as plain
   labeled slices. Connection lines are drawn on a devicePixelRatio-scaled canvas
   (SVG stays the hit target and the labels, so the wheel stays sharp on HiDPI
   screens). Dense books bundle lines that share a destination.
   Data: window.MAP.radial (derived at build time from the map's own references). */
(function () {
  "use strict";
  const MAP = window.MAP;
  const RING = MAP && MAP.radial;
  const host = document.getElementById("ring");
  if (!RING || !host) return;

  const BOOKS = RING.books;
  const N = BOOKS.length; // 66
  const PATTERNS = {};
  MAP.patterns.forEach((p) => { PATTERNS[p.id] = p; });
  const CONF = MAP.confidence;
  const UI = MAP.ui || {};
  const fmt = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : "{" + k + "}"));
  const plural = (n, one, other) => fmt(n === 1 ? one : other, { n: n });
  const COL = { explicit: "#4dffa0", strong: "#ffd23f", suggestive: "#c9d8ff" };
  const PALETTE = {
    stage: "#050509",
    center: "#0c0a16",
    gold: "#ffb81c",
    goldSoft: "#ffd36b",
    arcGold: "#ffd23f",
    ivory: "#fff6e6",
    crimson: "#f01e3c",
    slate: "#a3b4c8",
    explicit: COL.explicit,
    strong: COL.strong,
    suggestive: COL.suggestive,
  };
  const DIV_COLOR = {
    gosp: "#ffb81c", paul: "#a3b4c8", gen: "#a3b4c8", maj: "#f01e3c",
    wis: "#f3e4be", pent: "#2a6cff", min: "#f01e3c", hist: "#a03cf0",
  };
  PALETTE.divisions = Object.assign({}, DIV_COLOR);
  const SECTIONS = [
    ["pent", 0, 5, "fig8_pent"],
    ["hist", 5, 17, "fig8_hist"],
    ["wis", 17, 22, "fig8_wis"],
    ["maj", 22, 27, "fig8_maj"],
    ["min", 27, 39, "fig8_min"],
    ["gosp", 39, 44, "fig8_gosp"],
    ["paul", 44, 57, "fig8_paul"],
    ["gen", 57, 66, "fig8_gen"],
  ];

  const SEL_START = 120, SEL_SPAN = 120;
  const REST_START = 240, REST_SPAN = 240;
  const REST_EACH = REST_SPAN / (N - 1);
  const LANDMARKS = new Set([0, 18, 22, 39, 42, 44, 65]);

  const els = {
    prev: document.getElementById("ring-prev"),
    next: document.getElementById("ring-next"),
    sel: document.getElementById("ring-sel"),
    meta: document.getElementById("ring-meta"),
    detail: document.getElementById("ring-detail"),
    list: document.getElementById("ring-list"),
  };

  const state = {
    sel: 0, pin: null, hover: null, apex: false,
    view: "wheel", viewLocked: false, panel: false,
    str: { explicit: true, strong: true, suggestive: true },
    kind: { t: true, l: true },
    edgeMode: "shared",
    noMatch: false, lineFilterEmpty: false,
  };
  let FILTER = window.MAP_FILTER || null;
  let curLines = [];
  let navLock = false;
  let lastUrl = location.pathname + location.search + location.hash;
  let viewSize = 320;

  function secOf(b) {
    if (b <= 4) return "pent";
    if (b <= 16) return "hist";
    if (b <= 21) return "wis";
    if (b <= 26) return "maj";
    if (b <= 38) return "min";
    if (b <= 43) return "gosp";
    if (b <= 56) return "paul";
    return "gen";
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const rad = (deg) => (deg * Math.PI) / 180;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  function bookNames(b) { return [b.key, b.abbr, b.name, b.en].filter(Boolean).map(norm); }
  function bookFromParam(v) {
    const q = norm(v);
    if (!q) return null;
    const i = BOOKS.findIndex((b) => bookNames(b).includes(q));
    if (i >= 0) return i;
    if (q.length >= 3) {
      const hits = [];
      BOOKS.forEach((b, k) => { if (bookNames(b).some((n) => n.startsWith(q))) hits.push(k); });
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  function patternFromLocation() {
    const sp = new URLSearchParams(location.search);
    let id = sp.get("pattern");
    const m = location.pathname.match(/\/pattern\/([^/]+)\/?$/);
    if (m) { try { id = decodeURIComponent(m[1]); } catch (e) { id = m[1]; } }
    return id && PATTERNS[id] ? id : null;
  }

  function patternBooks(id) {
    const p = PATTERNS[id];
    const set = new Set();
    if (p && p.book != null) set.add(p.book);
    if (p && p.ntBooks) p.ntBooks.forEach((b) => set.add(b));
    RING.edges.forEach((e) => {
      if (e.p !== id) return;
      set.add(e.a.b);
      set.add(e.z.b);
    });
    return set;
  }
  function sharedLinesFor(bi) {
    const out = [];
    RING.edges.forEach((e, k) => {
      const row = { k: k, p: e.p, c: e.c, kind: e.k || "t" };
      if (e.a.b === bi) out.push(Object.assign({ self: e.a, other: e.z }, row));
      else if (e.z.b === bi) out.push(Object.assign({ self: e.z, other: e.a }, row));
    });
    return out;
  }
  function storyLinesFor(bi) {
    const out = [];
    const seen = new Set();
    (MAP.storyEdges || []).forEach((se, k) => {
      const aBooks = patternBooks(se.from);
      const zBooks = patternBooks(se.to);
      const aHere = aBooks.has(bi);
      const zHere = zBooks.has(bi);
      if (!aHere && !zHere) return;
      const src = PATTERNS[aHere ? se.from : se.to];
      if (!src) return;
      const others = aHere ? zBooks : aBooks;
      others.forEach((ob) => {
        if (ob === bi) return;
        const key = src.id + ":" + ob;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          k: 100000 + k,
          p: src.id,
          c: src.confidence || "strong",
          kind: src.kind || "t",
          self: { b: bi, f: 1, t: 1 },
          other: { b: ob, f: 1, t: 1 },
        });
      });
    });
    return out;
  }
  function linesFor(bi) {
    const mode = state.edgeMode || "shared";
    if (mode === "story") return storyLinesFor(bi);
    if (mode === "both") return sharedLinesFor(bi).concat(storyLinesFor(bi));
    return sharedLinesFor(bi);
  }
  function mid(r) { return (r.f + r.t) / 2; }
  function mapActive() { return !!(FILTER && FILTER.active); }
  function strengthOff() { return Object.keys(state.str).some((k) => !state.str[k]); }
  function kindOff() { return Object.keys(state.kind).some((k) => !state.kind[k]); }
  function lineHidden(l, ids) {
    if (state.str[l.c] === false) return true;
    if (state.kind[l.kind || "t"] === false) return true;
    if (mapActive() && ids && !ids.has(l.p)) return true;
    return false;
  }

  function drawRing() {
    const bi = state.sel;
    const book = BOOKS[bi];
    const lines = linesFor(bi);
    curLines = lines;
    const W = host.clientWidth || 320;
    const size = Math.min(Math.max(W - 8, 260), 760);
    viewSize = size;
    const phone = window.matchMedia("(max-width: 720px)").matches;
    const compact = size < 560 || phone;
    host.classList.toggle("compact", compact);
    const pad = compact ? 28 : 38;
    const cx = size / 2, cy = size / 2;
    const rOut = size / 2 - pad;
    const band = clamp(size * 0.055, 20, 40);
    const rIn = rOut - band;
    const rEnd = rIn - 5;
    const pt = (deg, r) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
    const f = (n) => n.toFixed(2);
    const arcPath = (a0, a1, r0, r1) => {
      const [x0, y0] = pt(a0, r1), [x1, y1] = pt(a1, r1), [x2, y2] = pt(a1, r0), [x3, y3] = pt(a0, r0);
      const large = a1 - a0 > 180 ? 1 : 0;
      return `M${f(x0)},${f(y0)}A${r1},${r1} 0 ${large} 1 ${f(x1)},${f(y1)}L${f(x2)},${f(y2)}A${r0},${r0} 0 ${large} 0 ${f(x3)},${f(y3)}Z`;
    };
    const slot = {};
    for (let k = 0; k < N - 1; k++) slot[(bi + 1 + k) % N] = REST_START + k * REST_EACH;

    const connected = new Set(lines.map((l) => l.other.b));
    const parts = [];
    const sliceW = rad(REST_EACH) * (rIn + band / 2);
    const labelSize = compact ? 8.6 : clamp(sliceW * 0.54, 8.5, 12.2);
    const rMidB = (rIn + rOut) / 2;
    for (let k = 0; k < N - 1; k++) {
      const b = (bi + 1 + k) % N;
      const a0 = slot[b];
      const hot = connected.has(b);
      const sec = secOf(b);
      parts.push(
        `<g class="slice-g" data-b="${b}" data-hot="${hot ? 1 : 0}" role="button" tabindex="-1" aria-label="${esc(BOOKS[b].abbr + " " + BOOKS[b].name)}">` +
        `<path class="slice sec-${sec}${hot ? " hot" : ""}" d="${arcPath(a0, a0 + REST_EACH, rIn, rOut)}"><title>${esc(BOOKS[b].name)}</title></path>`
      );
      if (!compact || hot || LANDMARKS.has(b)) {
        const am = a0 + REST_EACH / 2;
        const left = am > 180 && am < 360;
        const [lx, ly] = pt(am, rMidB);
        const rot = left ? am + 90 : am - 90;
        parts.push(
          `<text class="slice-label sec-${sec}${hot ? " hot" : ""}" font-size="${f(labelSize)}" ` +
          `transform="translate(${f(lx)},${f(ly)}) rotate(${f(rot)})" text-anchor="middle" dominant-baseline="central">${esc(BOOKS[b].abbr)}</text>`
        );
      }
      parts.push("</g>");
    }
    parts.push(`<path class="slice sel" d="${arcPath(SEL_START, SEL_START + SEL_SPAN, rIn, rOut)}"><title>${esc(book.name)}</title></path>`);
    const nCh = book.ch;
    const chAngle = (c) => SEL_START + ((c - 0.5) / nCh) * SEL_SPAN;
    const rMid = rIn + band * 0.66;
    const arcPer = rad(SEL_SPAN) * rMid / nCh;
    const minGap = compact ? 15 : 19;
    let step = 1;
    [1, 2, 5, 10, 20, 25, 50].some((s) => { step = s; return s * arcPer >= minGap; });
    const tickLen = band * 0.36;
    const numSize = compact ? 8.8 : 11;
    for (let c = 1; c <= nCh; c++) {
      const a = chAngle(c);
      const [x0, y0] = pt(a, rIn), [x1, y1] = pt(a, rIn + tickLen);
      parts.push(`<line class="tick" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`);
      if (c % step === 0 || (c === 1 && step >= 5)) {
        const [tx, ty] = pt(a, rMid);
        parts.push(`<text class="tick-num" x="${f(tx)}" y="${f(ty)}" font-size="${numSize}" text-anchor="middle" dominant-baseline="central">${c}</text>`);
      }
    }
    parts.push(`<circle class="came" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut)}"/><circle class="came thin" cx="${f(cx)}" cy="${f(cy)}" r="${f(rIn)}"/>`);
    const [nx, ny] = pt(180, rOut + (compact ? 16 : 21));
    parts.push(`<text class="sel-name" x="${f(nx)}" y="${f(ny)}" text-anchor="middle" dominant-baseline="central" font-size="${compact ? 12.5 : 15}">${esc(book.name)}</text>`);

    const order = { suggestive: 0, strong: 1, explicit: 2 };
    const sorted = lines.slice().sort((x, y) => order[x.c] - order[y.c] || x.k - y.k);
    const geos = lineGeometries(sorted, { pt, chAngle, slot, cx, cy, rEnd, nCh, f });
    const lineSvg = geos.map((g) => {
      const l = g.l;
      let bands = "";
      [[l.self, true], [l.other, false]].forEach(([r, isSelf]) => {
        if (r.t > r.f) {
          let a0, a1;
          if (isSelf) { a0 = chAngle(r.f) - SEL_SPAN / nCh / 2; a1 = chAngle(r.t) + SEL_SPAN / nCh / 2; }
          else {
            const oSlot = slot[l.other.b];
            const oN = BOOKS[l.other.b].ch;
            const base = oSlot + 0.4, w = REST_EACH - 0.8;
            a0 = base + ((r.f - 1) / oN) * w; a1 = base + (r.t / oN) * w;
          }
          bands += `<path class="band" d="${arcPath(a0, a1, rEnd - 1, rEnd + 1.6)}"/>`;
        }
      });
      return `<g class="ln ${l.c} kind-${l.kind}" data-p="${esc(l.p)}" data-o="${l.other.b}" data-c="${l.c}" data-kind="${l.kind}" data-d="${esc(g.d)}" data-x1="${f(g.P1[0])}" data-y1="${f(g.P1[1])}" data-x2="${f(g.P2[0])}" data-y2="${f(g.P2[1])}">` +
        `<path class="ln-hit" d="${g.d}"/>` + bands + `</g>`;
    });

    const summary = fmt(plural(lines.length, UI.sum_one, UI.sum_other), { book: book.name, chapters: plural(nCh, UI.chapters_one, UI.chapters_other) });
    const svg = `<svg viewBox="0 0 ${f(size)} ${f(size)}" width="100%" role="img" aria-label="${esc(summary)}" shape-rendering="geometricPrecision">` +
      `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut + 1.2)}" stroke-width="0.7" stroke-opacity="0.55"/>` +
      `<circle class="guide" cx="${f(cx)}" cy="${f(cy)}" r="${f(rIn)}"/>` +
      `<g class="lines">${lineSvg.join("")}</g>` +
      parts.join("") + `</svg>`;
    host.innerHTML = `<div class="ring-frame" data-size="${f(size)}" style="width:${f(size)}px">${svg}<canvas class="ring-lines" aria-hidden="true"></canvas></div>`;
    const svgEl = host.querySelector("svg");
    const linesG = svgEl.querySelector(".lines");
    svgEl.appendChild(linesG);
    host.dataset.empty = lines.length ? "0" : "1";
    renderMeta(book, lines);
    renderList(lines);
    renderBookList();
    applyFilter();
    requestAnimationFrame(paintLines);
  }

  // Pull control points of lines that share a destination book toward one trunk.
  // Books with few lines keep the direct curve.
  function lineGeometries(lines, g) {
    const { pt, chAngle, slot, cx, cy, rEnd, nCh, f } = g;
    const raw = lines.map((l) => {
      const aSelf = chAngle(mid(l.self));
      const oSlot = slot[l.other.b];
      const oN = BOOKS[l.other.b].ch || 1;
      const inset = 0.4;
      const oAngle = oSlot + inset + ((mid(l.other) - 0.5) / oN) * (REST_EACH - 2 * inset);
      return { l, aSelf, oAngle, P1: pt(aSelf, rEnd), P2: pt(oAngle, rEnd) };
    });
    const direct = (item) => {
      let dlt = Math.abs(item.aSelf - item.oAngle) % 360;
      if (dlt > 180) dlt = 360 - dlt;
      const k = 0.85 - 0.68 * (dlt / 180);
      return {
        c1: [cx + (item.P1[0] - cx) * k, cy + (item.P1[1] - cy) * k],
        c2: [cx + (item.P2[0] - cx) * k, cy + (item.P2[1] - cy) * k],
      };
    };
    const groups = new Map();
    raw.forEach((item) => {
      const key = item.l.other.b;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const means = new Map();
    groups.forEach((items, key) => {
      let m1x = 0, m1y = 0, m2x = 0, m2y = 0;
      items.forEach((item) => {
        const c = direct(item);
        m1x += c.c1[0]; m1y += c.c1[1]; m2x += c.c2[0]; m2y += c.c2[1];
      });
      const n = items.length;
      means.set(key, { c1: [m1x / n, m1y / n], c2: [m2x / n, m2y / n], n: n });
    });
    const dense = lines.length >= 16;
    return raw.map((item) => {
      const c = direct(item);
      let c1 = c.c1, c2 = c.c2;
      const mean = means.get(item.l.other.b);
      if (dense && mean && mean.n > 1) {
        const beta = mean.n >= 6 ? 0.86 : mean.n >= 3 ? 0.72 : 0.4;
        c1 = [c1[0] * (1 - beta) + mean.c1[0] * beta, c1[1] * (1 - beta) + mean.c1[1] * beta];
        c2 = [c2[0] * (1 - beta) + mean.c2[0] * beta, c2[1] * (1 - beta) + mean.c2[1] * beta];
      }
      const d = `M${f(item.P1[0])},${f(item.P1[1])}C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(item.P2[0])},${f(item.P2[1])}`;
      return { l: item.l, d: d, P1: item.P1, P2: item.P2 };
    });
  }

  function paintLines() {
    const frame = host.querySelector(".ring-frame");
    const canvas = host.querySelector("canvas.ring-lines");
    if (!frame || !canvas) return;
    // Native devicePixelRatio up to 4x so hairlines stay crisp on phones and in screenshots.
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 4);
    const cssW = frame.clientWidth || viewSize;
    const cssH = frame.clientHeight || cssW;
    const vb = parseFloat(frame.dataset.size) || viewSize || cssW;
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr * (cssW / vb), 0, 0, dpr * (cssH / vb), 0, 0);
    ctx.clearRect(0, 0, vb, vb);
    // Hairline strokes with flat caps: crisp on every screen, no dark outline, no beaded dots.
    ctx.lineCap = "butt";
    ctx.lineJoin = "round";
    const nodes = Array.from(host.querySelectorAll(".ln"));
    const active = state.hover || state.pin;
    // Dense books (Exodus) carry many lines, so unselected lines are lighter there.
    const dense = nodes.length >= 40;
    const strokeOne = (g, on) => {
      const d = g.dataset.d;
      if (!d || typeof Path2D === "undefined") return;
      const c = g.dataset.c || "strong";
      const path = new Path2D(d);
      const dim = !!active && !on;
      let w = dense
        ? (c === "explicit" ? 0.45 : c === "strong" ? 0.38 : 0.32)
        : (c === "explicit" ? 0.55 : c === "strong" ? 0.48 : 0.40);
      if (on) w = dense ? (c === "suggestive" ? 0.82 : 0.90) : (c === "suggestive" ? 0.95 : 1.05);
      ctx.lineWidth = w;
      ctx.strokeStyle = COL[c] || "#fff6e6";
      // Strength alone sets the line style: Explicit and Strong are solid (Type of Christ
      // and Leads to Christ alike); only Suggestive is drawn with a clean fine dash.
      if (c === "suggestive") ctx.setLineDash([3.2, 2.6]);
      else ctx.setLineDash([]);
      ctx.globalAlpha = dim ? 0.14 : on ? 1 : dense ? 0.78 : 0.9;
      ctx.stroke(path);
      ctx.setLineDash([]);
      ctx.globalAlpha = dim ? 0.16 : on ? 1 : 0.92;
      ctx.fillStyle = COL[c] || "#fff6e6";
      const r = on ? 1.7 : 0.85;
      ctx.beginPath(); ctx.arc(+g.dataset.x1, +g.dataset.y1, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(+g.dataset.x2, +g.dataset.y2, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    };
    nodes.forEach((g) => { if (!g.classList.contains("ghost") && g.dataset.p !== active) strokeOne(g, false); });
    if (active) nodes.forEach((g) => { if (!g.classList.contains("ghost") && g.dataset.p === active) strokeOne(g, true); });
  }

  let lastGood = 0;
  function ringIntact() {
    const svg = host.querySelector("svg");
    if (!svg || !host.querySelector("canvas.ring-lines")) return false;
    const r = svg.getBoundingClientRect();
    if (host.clientWidth > 0 && (r.width < 40 || r.height < 40)) return false;
    if (svg.querySelectorAll(".slice-g").length !== N - 1) return false;
    if (!svg.querySelector(".slice.sel")) return false;
    if (svg.querySelectorAll(".ln").length !== curLines.length) return false;
    return true;
  }
  function render() {
    curLines = linesFor(state.sel);
    if (!(state.sel >= 0 && state.sel < N)) state.sel = 0;
    if (state.view === "list") {
      host.dataset.empty = curLines.length ? "0" : "1";
      renderBookList();
      renderMeta(BOOKS[state.sel], curLines);
      renderList(curLines);
      applyFilter();
      return;
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        drawRing();
        if (ringIntact()) { lastGood = Date.now(); return; }
      } catch (err) {
        if (window.console) console.error("ring render failed", err);
        state.pin = null; state.hover = null;
      }
    }
    host.innerHTML = '<p class="ring-empty">' + esc(BOOKS[state.sel].name) + "</p>";
  }
  function verify() {
    if (state.view === "list") return;
    if (document.visibilityState === "hidden" || !host.isConnected) return;
    if (!ringIntact()) render();
  }

  function applyFilter() {
    const ids = new Set((FILTER && FILTER.ids) || []);
    const on = mapActive();
    let shown = 0;
    curLines.forEach((l) => { if (!lineHidden(l, ids)) shown += 1; });
    host.classList.toggle("filtered", on || strengthOff() || kindOff());
    host.classList.toggle("few", shown > 0 && shown <= 8);
    const pinBefore = state.pin;
    if (on && state.pin && !ids.has(state.pin)) state.pin = null;
    if (on && state.hover && !ids.has(state.hover)) state.hover = null;
    if (state.pin && (state.str[patternConf(state.pin)] === false || state.kind[patternKind(state.pin)] === false)) state.pin = null;
    if (pinBefore && !state.pin && !navLock) writeUrl(false);
    state.noMatch = curLines.length > 0 && shown === 0;
    state.lineFilterEmpty = state.noMatch && (strengthOff() || kindOff());
    host.querySelectorAll(".ln").forEach((g) => {
      const hidden = state.str[g.dataset.c] === false || state.kind[g.dataset.kind || "t"] === false || (on && !ids.has(g.dataset.p));
      g.classList.toggle("ghost", hidden);
    });
    const live = new Set();
    host.querySelectorAll(".ln:not(.ghost)").forEach((g) => live.add(parseInt(g.dataset.o, 10)));
    host.querySelectorAll(".slice-g").forEach((g) => {
      g.classList.toggle("dim", (on || strengthOff() || kindOff()) && g.dataset.hot === "1" && !live.has(parseInt(g.dataset.b, 10)));
    });
    renderMeta(BOOKS[state.sel], curLines);
    renderList(curLines);
    renderBookList();
    renderChip();
    updateFilterBadge();
    renderNoMatch();
    applyActive();
  }
  function patternConf(id) { const p = PATTERNS[id]; return p ? p.confidence : "strong"; }
  function patternKind(id) { const p = PATTERNS[id]; return p ? (p.kind || "t") : "t"; }

  function renderNoMatch() {
    const svg = host.querySelector("svg");
    if (!svg) return;
    const old = svg.querySelector(".ring-none-t");
    if (old) old.remove();
    if (!state.noMatch) return;
    const msg = state.lineFilterEmpty && UI.line_filters_none ? UI.line_filters_none : UI.ring_none_match;
    if (!msg) return;
    const vb = svg.viewBox.baseVal, cx = vb.width / 2, cy = vb.height * 0.42;
    const words = msg.split(" ");
    const cut = Math.ceil(words.length / 2);
    const rows = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
    const fs = host.classList.contains("compact") ? 13 : 16;
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("class", "ring-none-t");
    t.setAttribute("text-anchor", "middle");
    t.setAttribute("font-size", String(fs));
    rows.forEach((r, i) => {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      s.setAttribute("x", String(cx)); s.setAttribute("y", String(cy + (i - 0.3) * fs * 1.4));
      s.textContent = r; t.appendChild(s);
    });
    svg.appendChild(t);
  }

  function lineParts() {
    const parts = [];
    const strOn = Object.keys(state.str).filter((k) => state.str[k]);
    const kindOn = Object.keys(state.kind).filter((k) => state.kind[k]);
    if (strOn.length && strOn.length < 3) parts.push(strOn.map((k) => (CONF[k] && CONF[k].label) || k).join(", "));
    if (kindOn.length && kindOn.length < 2) parts.push(kindOn.map((k) => (k === "l" ? UI.kind_leads : UI.kind_type) || k).join(", "));
    return parts;
  }
  function renderChip() {
    const chip = document.getElementById("ring-chip");
    if (!chip) return;
    const parts = lineParts();
    if (FILTER && FILTER.active && FILTER.parts) parts.unshift.apply(parts, FILTER.parts);
    const narrowed = (FILTER && FILTER.active) || strengthOff() || kindOff();
    if (!narrowed) {
      chip.classList.remove("on");
      chip.textContent = UI.ring_chip_none || "";
      return;
    }
    const n = (FILTER && FILTER.active && FILTER.ids) ? FILTER.ids.length : null;
    let txt = parts.join(" · ");
    if (n != null) txt += (txt ? " · " : "") + plural(n, UI.count_one, UI.count_other).replace(/^\s+/, "");
    chip.classList.add("on");
    chip.innerHTML = `<span class="chip-t">${esc(txt)}</span><button type="button" class="chip-x" id="ring-chip-clear">${esc(UI.ring_clear)} <span aria-hidden="true">×</span></button>`;
  }

  // Phones: the Filters button shows a small dot when any filter differs from the default.
  function updateFilterBadge() {
    const btn = document.getElementById("ring-filters-toggle");
    if (!btn) return;
    const lineOff = Object.values(state.str).some((v) => !v) || Object.values(state.kind).some((v) => !v);
    const active = lineOff || !!(FILTER && FILTER.active);
    btn.classList.toggle("has-active", active);
  }

  function patternIds(lines) {
    const seen = [], set = new Set();
    lines.forEach((l) => { if (!set.has(l.p) && PATTERNS[l.p]) { set.add(l.p); seen.push(l); } });
    return seen;
  }

  function renderMeta(book, lines) {
    const pats = patternIds(lines).length;
    const h = document.getElementById("book-panel-h");
    if (h) h.textContent = book.name;
    if (els.meta) {
      const chapters = plural(book.ch, UI.chapters_one, UI.chapters_other);
      const ids = new Set((FILTER && FILTER.ids) || []);
      const visiblePats = patternIds(lines).filter((l) => !lineHidden(l, ids)).length;
      if (lines.length && (mapActive() || strengthOff() || kindOff())) {
        els.meta.textContent = `${chapters} · ${fmt(UI.ring_match, { m: visiblePats, n: pats })}`;
      } else {
        els.meta.textContent = lines.length
          ? `${chapters} · ${plural(pats, UI.traced_one, UI.traced_other)}`
          : `${chapters} · ${UI.no_conn}`;
      }
    }
    if (els.sel) els.sel.value = String(state.sel);
    host.dataset.empty = lines.length ? "0" : "1";
  }

  // Inline Scripture links, from the helper in app.js (loaded first).
  const SL = window.SCRIPTURE_LINKS && window.SCRIPTURE_LINKS.ready ? window.SCRIPTURE_LINKS : null;
  function refsHtml(p, field, idx) {
    const shown = p[field] || "";
    if (!SL) return esc(shown);
    return SL.html(shown, p.refEn ? p.refEn[idx] : shown);
  }
  function refHtml(p) {
    const ot = refsHtml(p, "otShort", 2);
    if (!p.ntShort) return ot;
    return ot + ' <span aria-hidden="true">→</span> ' + refsHtml(p, "ntShort", 3);
  }

  function renderList(lines) {
    if (!els.list) return;
    const ids = new Set((FILTER && FILTER.ids) || []);
    const seen = patternIds(lines).filter((l) => !lineHidden(l, ids))
      .sort((a, b) => mid(a.self) - mid(b.self) || (PATTERNS[a.p].order - PATTERNS[b.p].order));
    if (!seen.length) {
      const msg = lines.length
        ? (state.lineFilterEmpty && UI.line_filters_none ? UI.line_filters_none : (UI.ring_none_hint || UI.ring_none_match || UI.ring_empty))
        : fmt(UI.ring_empty, { book: BOOKS[state.sel].name });
      els.list.innerHTML = `<p class="ring-empty">${esc(fmt(msg, { book: BOOKS[state.sel].name }))}</p>`;
      return;
    }
    els.list.innerHTML = `<details class="ring-all" open><summary>${esc(fmt(plural(seen.length, UI.all_one, UI.all_other), { book: BOOKS[state.sel].name }))}</summary>` +
      '<ul class="ring-items">' + seen.map((l) => {
      const p = PATTERNS[l.p];
      const ref = refHtml(p);
      const kindLabel = l.kind === "l" ? (UI.kind_leads || "") : (UI.kind_type || "");
      // The row is an li holding a button (swatch, title, kind) and the reference line, so the
      // Scripture links in it are not nested inside a button. Tapping the row still selects it.
      return `<li class="ring-item" data-p="${esc(p.id)}"><button type="button" class="ring-pick" data-p="${esc(p.id)}"><i class="sw ${p.confidence}"></i>` +
        `<span class="t">${esc(p.title)}</span><span class="k">${esc(kindLabel)}</span></button><span class="r">${ref}</span></li>`;
    }).join("") + "</ul></details>";
  }

  function renderBookList() {
    const list = document.getElementById("book-list");
    if (!list) return;
    const ids = new Set((FILTER && FILTER.ids) || []);
    const counts = BOOKS.map((_, i) => {
      const set = new Set();
      linesFor(i).forEach((l) => { if (!lineHidden(l, ids)) set.add(l.p); });
      return set.size;
    });
    list.innerHTML = SECTIONS.map(([sec, a, b, key]) => {
      const rows = [];
      for (let i = a; i < b; i++) {
        const n = counts[i];
        const current = i === state.sel ? ' aria-current="true" class="book-row on"' : ' class="book-row"';
        rows.push(`<button type="button"${current} data-b="${i}">` +
          `<span class="ab">${esc(BOOKS[i].abbr)}</span><span class="nm">${esc(BOOKS[i].name)}</span><span class="ct">${n}</span></button>`);
      }
      return `<section class="book-sec sec-${sec}"><h3 class="book-sec-h">${esc(UI[key] || sec)}</h3>${rows.join("")}</section>`;
    }).join("");
  }

  function renderDetail() {
    if (!els.detail) return;
    lastDetail = state.pin || null;
    const status = document.getElementById("ring-status");
    const id = state.pin;
    if (!id) {
      if (state.apex) {
        const visible = MAP.patterns.filter((p) => {
          const ids = FILTER && FILTER.active ? new Set(FILTER.ids || []) : null;
          if (ids && !ids.has(p.id)) return false;
          if (state.str[p.confidence] === false) return false;
          if (state.kind[p.kind || "t"] === false) return false;
          return true;
        });
        const leads = visible.filter((p) => (p.kind || "t") === "l").length;
        const studied = BOOKS.filter((_, i) => linesFor(i).some((l) => !lineHidden(l, new Set((FILTER && FILTER.ids) || [])))).length;
        els.detail.innerHTML = `<article class="ring-study"><div class="ring-study-h"><h3>${esc(UI.fig8_christ || "Christ")}</h3></div>` +
          `<p class="ring-hint">${esc(fmt(UI.fig8_apex || "", { n: visible.length, books: studied, types: visible.length - leads, leads: leads }))}</p></article>`;
        if (status) status.textContent = UI.fig8_christ || "Christ";
        const h = document.getElementById("book-panel-h");
        if (h) h.textContent = UI.fig8_christ || "Christ";
        return;
      }
      const empty = host.dataset.empty === "1";
      let msg = UI.hint;
      if (state.noMatch) msg = state.lineFilterEmpty && UI.line_filters_none ? UI.line_filters_none : (UI.ring_none_hint || UI.ring_none_match || msg);
      else if (empty) msg = UI.hint_empty;
      els.detail.innerHTML = `<p class="ring-hint">${esc(msg || "")}</p>`;
      if (status) status.textContent = "";
      return;
    }
    const p = PATTERNS[id];
    if (!p) return;
    if (status) status.textContent = p.title || "";
    if (p.summary == null && !window.DETAIL_READY && !window.DETAIL_ERROR) {
      const nt = p.ntRefs || UI.no_nt_ring;
      const kindLabel = (p.kind === "l" ? UI.kind_leads : UI.kind_type) || "";
      els.detail.innerHTML =
        `<article class="ring-study" data-pattern="${esc(p.id)}"><div class="ring-study-h"><h3>${esc(p.title)}</h3>` +
        `<span class="badge badge-${esc(p.confidence)}">${esc(CONF[p.confidence].label)}</span></div>` +
        (kindLabel ? `<p class="refs">${esc(kindLabel)}</p>` : "") +
        `<p class="refs">${refsHtml(p, "otRefs", 0)} <span aria-hidden="true">→</span> ${p.ntRefs ? refsHtml(p, "ntRefs", 1) : esc(nt)}</p>` +
        `<p class="ring-hint">${esc(UI.loading || "")}</p></article>`;
      if (window.loadPatternDetails) window.loadPatternDetails().then(() => { if (state.pin === id) renderDetail(); });
      return;
    }
    const study = window.PATTERN_STUDY && window.PATTERN_STUDY.html ? window.PATTERN_STUDY.html(p) : "";
    const jump = UI.jump_map
      ? `<p class="ring-jump-map"><a href="#the-map">${esc(UI.jump_map)}</a></p>`
      : "";
    els.detail.innerHTML = `<article class="ring-study" data-pattern="${esc(p.id)}">${study}${jump}</article>`;
  }

  let lastPin = null;
  let lastDetail = undefined;
  function emitPin() {
    const cur = state.pin || null;
    if (cur === lastPin) return;
    lastPin = cur;
    window.dispatchEvent(new CustomEvent("ring:pin", { detail: { id: cur } }));
  }
  function applyActive() {
    emitPin();
    const id = state.hover || state.pin;
    host.classList.toggle("has-active", !!id);
    host.querySelectorAll(".ln").forEach((g) => g.classList.toggle("on", !!id && g.dataset.p === id));
    if (els.list) els.list.querySelectorAll(".ring-item").forEach((b) => b.classList.toggle("on", !!id && b.dataset.p === id));
    if (lastDetail !== (state.pin || null)) renderDetail();
    paintLines();
  }

  let frame = 0;
  function scheduleRender() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); setTimeout(verify, 250); });
  }
  const MU = () => window.MAP_URL || null;
  function permalink(id) { const U = MU(); return U ? U.permalink(id) : "#" + id; }

  // The open connection stays on this document (?ring=&pattern=). Pushing the
  // address to /pattern/<id>/ only renamed the bar: that path is a different
  // page, so the study appeared only after a refresh loaded it.
  const SECTION_HASH = /^#(top|about|book-ring|how-to-read|theme-threads|the-map|catalog)$/;
  function queryFromState() {
    const sp = new URLSearchParams();
    const book = BOOKS[state.sel];
    sp.set("ring", (book && (book.key || book.abbr)) || "");
    if (state.pin) sp.set("pattern", state.pin);
    const f = window.MAP_QUERY && window.MAP_QUERY.read ? window.MAP_QUERY.read() : null;
    if (f) {
      if (f.q) sp.set("q", f.q);
      if (f.map && f.map !== "overview") sp.set("era", f.map);
      if (f.thread && f.thread !== "all") sp.set("thread", f.thread);
    }
    const strOn = Object.keys(state.str).filter((k) => state.str[k]);
    if (strOn.length < 3) sp.set("str", strOn.join(","));
    const kindOn = Object.keys(state.kind).filter((k) => state.kind[k]);
    if (kindOn.length < 2) sp.set("kind", kindOn.join(","));
    if (state.edgeMode && state.edgeMode !== "shared") sp.set("edges", state.edgeMode);
    const orient = (window.FIGURE8 && window.FIGURE8.getOrientPref && window.FIGURE8.getOrientPref())
      || new URLSearchParams(location.search).get("orient");
    if (orient && orient !== "auto") sp.set("orient", orient);
    if (state.apex) sp.set("apex", "1");
    return sp;
  }
  function writeUrl(push) {
    if (navLock) return;
    try {
      const U = MU();
      const root = U ? U.root : location.pathname;
      const q = queryFromState().toString();
      const hash = SECTION_HASH.test(location.hash) ? location.hash : "";
      const next = root + (q ? "?" + q : "") + hash;
      const here = location.pathname + location.search + location.hash;
      if (next === here || next === lastUrl) return;
      history[push ? "pushState" : "replaceState"]({ ring: state.sel, pin: state.pin || null }, "", next);
      lastUrl = location.pathname + location.search + location.hash;
    } catch (e) { /* non-critical */ }
  }
  function scheduleUrl(push) { writeUrl(!!push); }

  function revealDetail() {
    const panel = document.getElementById("book-panel");
    if (panel) panel.scrollTop = 0;
    if (els.detail) els.detail.scrollTop = 0;
  }

  function openPanel() {
    const panel = document.getElementById("book-panel");
    const layout = document.getElementById("ring-layout");
    const back = document.getElementById("sheet-backdrop");
    const was = state.panel;
    state.panel = true;
    if (panel) { panel.hidden = false; panel.classList.add("open"); }
    if (layout) layout.classList.add("panel-open");
    // On phones and tablets the panel sits inline under the wheel, so no backdrop covers the wheel.
    if (back) back.hidden = true;
    const h = document.getElementById("book-panel-h");
    if (h && BOOKS[state.sel]) h.textContent = BOOKS[state.sel].name;
    if (!was && state.view !== "list") scheduleRender();
  }
  function closePanel() {
    const was = state.panel;
    state.panel = false;
    const panel = document.getElementById("book-panel");
    const layout = document.getElementById("ring-layout");
    const back = document.getElementById("sheet-backdrop");
    if (panel) { panel.classList.remove("open"); panel.hidden = true; }
    if (layout) layout.classList.remove("panel-open");
    if (back) back.hidden = true;
    if (was && state.view !== "list") scheduleRender();
  }

  function refresh() {
    curLines = linesFor(state.sel);
    if (state.view === "list") render();
    else scheduleRender();
  }
  function emitBook() {
    window.dispatchEvent(new CustomEvent("ring:book", { detail: { book: state.sel, apex: !!state.apex } }));
  }
  function select(i, keepPin) {
    state.sel = ((i % N) + N) % N;
    state.apex = false;
    if (!keepPin) { state.pin = null; state.hover = null; emitPin(); }
    openPanel();
    refresh();
    emitBook();
    scheduleUrl(true);
  }
  function selectApex() {
    state.apex = true;
    state.pin = null;
    state.hover = null;
    emitPin();
    openPanel();
    renderDetail();
    emitBook();
    scheduleUrl(true);
    if (window.FIGURE8) window.FIGURE8.paint();
  }
  function chooseBook(i) {
    i = ((i % N) + N) % N;
    if (state.apex) { select(i); return; }
    if (i === state.sel) { if (!state.panel) openPanel(); return; }
    select(i);
  }

  function applyLocation() {
    const sp = new URLSearchParams(location.search);
    const book = bookFromParam(sp.get("ring"));
    const want = patternFromLocation();
    let deep = false;
    if (want) {
      const edges = RING.edges.filter((e) => e.p === want);
      const here = book !== null && edges.some((e) => e.a.b === book || e.z.b === book);
      if (here) state.sel = book;
      else if (edges.length) state.sel = edges[0].a.b;
      else if (book !== null) state.sel = book;
      state.pin = want;
      deep = true;
    } else if (book !== null) {
      state.sel = book;
      state.pin = null;
      state.apex = sp.get("apex") === "1";
      deep = true;
    } else {
      state.sel = 0;
      state.pin = null;
      state.hover = null;
      state.apex = sp.get("apex") === "1";
      return state.apex;
    }
    if (deep) openPanel();
    return deep;
  }

  function initialView() {
    try {
      const s = sessionStorage.getItem("ringView");
      if (s === "list" || s === "wheel") { state.viewLocked = true; return s; }
    } catch (e) {}
    // The wheel is the default view on every screen size; List is only shown when the visitor picks it.
    return "wheel";
  }
  function setFiltersOpen(open) {
    const section = document.getElementById("book-ring");
    const btn = document.getElementById("ring-filters-toggle");
    if (section) section.classList.toggle("filters-open", open);
    if (btn) btn.setAttribute("aria-expanded", String(open));
  }

  // List view on phones and tablets: the book panel sits above the book rows, so bring it
  // into view under the sticky header when a book row is tapped.
  function revealListPanel() {
    if (state.view !== "list" || !state.panel) return;
    if (!window.matchMedia("(max-width: 999px)").matches) return;
    const panel = document.getElementById("book-panel");
    if (!panel || panel.hidden) return;
    requestAnimationFrame(() => {
      const header = document.querySelector(".site-header");
      const hh = header ? header.getBoundingClientRect().height : 0;
      const top = panel.getBoundingClientRect().top + window.scrollY - hh - 10;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    });
  }

  function applyView(mode, persist) {
    state.view = mode;
    if (persist) {
      state.viewLocked = true;
      try { sessionStorage.setItem("ringView", mode); } catch (e) {}
    }
    const list = document.getElementById("book-list");
    const stage = host.closest(".ring-stage");
    const section = document.getElementById("book-ring");
    if (section) section.dataset.view = mode;
    if (stage) stage.hidden = mode === "list";
    if (list) list.hidden = mode !== "list";
    const wb = document.getElementById("view-wheel");
    const lb = document.getElementById("view-list");
    if (wb) wb.setAttribute("aria-pressed", String(mode === "wheel"));
    if (lb) lb.setAttribute("aria-pressed", String(mode === "list"));
    render();
  }

  function bind() {
    if (els.sel) els.sel.addEventListener("change", () => select(parseInt(els.sel.value, 10)));
    if (els.prev) els.prev.addEventListener("click", () => select(state.sel - 1));
    if (els.next) els.next.addEventListener("click", () => select(state.sel + 1));
    const wheelBtn = document.getElementById("view-wheel");
    const listBtn = document.getElementById("view-list");
    if (wheelBtn) wheelBtn.addEventListener("click", () => applyView("wheel", true));
    if (listBtn) listBtn.addEventListener("click", () => applyView("list", true));
    const ftBtn = document.getElementById("ring-filters-toggle");
    if (ftBtn) ftBtn.addEventListener("click", () => {
      const section = document.getElementById("book-ring");
      setFiltersOpen(!(section && section.classList.contains("filters-open")));
    });
    document.querySelectorAll(".line-filters [data-str], .line-filters [data-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", String(next));
        if (btn.dataset.str) state.str[btn.dataset.str] = next;
        if (btn.dataset.kind) state.kind[btn.dataset.kind] = next;
        publishLines();
        applyFilter();
        writeUrl(true);
      });
    });
    host.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); select(state.sel - 1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); select(state.sel + 1); }
      else if (e.key === "Escape") { e.preventDefault(); state.hover = null; setPin(null); }
    });
    host.addEventListener("pointerover", (e) => {
      if (e.pointerType === "touch") return;
      const g = e.target.closest && e.target.closest(".ln");
      const id = g ? g.dataset.p : null;
      if (id !== state.hover) { state.hover = id; applyActive(); }
    });
    host.addEventListener("pointerleave", () => { if (state.hover) { state.hover = null; applyActive(); } });

    let gesture = null, swiped = false;
    host.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      gesture = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    host.addEventListener("pointerup", (e) => {
      if (!gesture || gesture.id !== e.pointerId) return;
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
      gesture = null;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      swiped = true;
      select(state.sel + (dx < 0 ? 1 : -1));
    });
    host.addEventListener("pointercancel", () => { gesture = null; });
    host.addEventListener("click", (e) => {
      if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); return; }
      setTimeout(verify, 120);
      const g = e.target.closest && e.target.closest(".ln");
      if (g) { setPin(state.pin === g.dataset.p ? null : g.dataset.p); openPanel(); return; }
      const s = e.target.closest && e.target.closest(".slice-g");
      if (s) { chooseBook(parseInt(s.dataset.b, 10)); return; }
      if (e.target.closest && e.target.closest(".slice.sel")) {
        if (state.apex) { select(state.sel); return; }
        state.panel ? closePanel() : openPanel();
        return;
      }
      if (state.pin) setPin(null);
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { if (entries.some((en) => en.isIntersecting)) verify(); }).observe(host);
    }
    if (els.list) {
      els.list.addEventListener("click", (e) => {
        const b = e.target.closest && e.target.closest(".ring-item");
        if (!b) return;
        if (e.target.closest("a")) return;
        setPin(state.pin === b.dataset.p ? null : b.dataset.p);
        openPanel();
      });
      els.list.addEventListener("pointerover", (e) => {
        if (e.pointerType === "touch") return;
        const b = e.target.closest && e.target.closest(".ring-item");
        const id = b ? b.dataset.p : null;
        if (id !== state.hover) { state.hover = id; applyActive(); }
      });
      els.list.addEventListener("pointerleave", () => { if (state.hover) { state.hover = null; applyActive(); } });
    }
    const bookList = document.getElementById("book-list");
    if (bookList) {
      bookList.addEventListener("click", (e) => {
        const b = e.target.closest && e.target.closest(".book-row");
        if (!b) return;
        const wasPanel = state.panel;
        const idx = parseInt(b.dataset.b, 10);
        chooseBook(idx);
        if (wasPanel || state.panel) revealListPanel();
      });
      bookList.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const row = e.target.closest && e.target.closest(".book-row");
        if (!row) return;
        e.preventDefault();
        const i = parseInt(row.dataset.b, 10) + (e.key === "ArrowDown" ? 1 : -1);
        select(((i % N) + N) % N);
        const next = bookList.querySelector('.book-row[aria-current="true"]');
        if (next) next.focus({ preventScroll: true });
      });
    }
    const chip = document.getElementById("ring-chip");
    if (chip) chip.addEventListener("click", (e) => {
      if (e.target.closest && e.target.closest("#ring-chip-clear")) {
        const r = document.getElementById("reset-view");
        if (r) r.click();
      }
    });
    const closeBtn = document.getElementById("book-panel-close");
    const handle = document.getElementById("book-panel-handle");
    const backdrop = document.getElementById("sheet-backdrop");
    const dismiss = () => { if (state.pin) setPin(null); else closePanel(); };
    if (closeBtn) closeBtn.addEventListener("click", dismiss);
    if (handle) handle.addEventListener("click", dismiss);
    if (backdrop) backdrop.addEventListener("click", dismiss);
    const panel = document.getElementById("book-panel");
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.closest && t.closest("input, select, textarea")) return;
      if (!state.panel && !state.pin) return;
      if (state.pin) setPin(null);
      else closePanel();
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    window.addEventListener("map:reset", () => {
      state.pin = null;
      state.hover = null;
      state.apex = false;
      state.str = { explicit: true, strong: true, suggestive: true };
      state.kind = { t: true, l: true };
      state.edgeMode = "shared";
      window.MAP_EDGES = { mode: "shared" };
      if (window.MAP_LINES) {
        window.MAP_LINES.str = state.str;
        window.MAP_LINES.kind = state.kind;
      }
      syncLineButtons();
      syncEdgeButtons();
      applyFilter();
      emitBook();
      window.dispatchEvent(new CustomEvent("ring:edges", { detail: { mode: "shared" } }));
    });
    window.addEventListener("map:filter", (e) => { FILTER = e.detail; applyFilter(); setTimeout(verify, 120); });
    window.addEventListener("details:ready", () => { renderDetail(); if (curLines.length) renderList(curLines); applyFilter(); });
    window.addEventListener("popstate", () => {
      navLock = true;
      try {
        if (window.MAP_QUERY && window.MAP_QUERY.applyFromLocation) window.MAP_QUERY.applyFromLocation();
        adoptLines();
        applyLinesFromUrl();
        applyEdgesFromUrl();
        syncLineButtons();
        syncEdgeButtons();
        publishLines();
        publishEdges();
        const deep = applyLocation();
        if (deep || state.panel) openPanel();
        refresh();
      } finally {
        navLock = false;
        lastUrl = location.pathname + location.search + location.hash;
      }
    });
    const heal = () => {
      if (document.visibilityState === "hidden") return;
      if (state.view === "list") return;
      if (Math.abs(host.clientWidth - lastW) >= 40) { lastW = host.clientWidth; render(); }
      else verify();
    };
    document.addEventListener("visibilitychange", heal);
    window.addEventListener("pageshow", heal);
    let t, lastW = host.clientWidth, lastDpr = window.devicePixelRatio || 1;
    window.addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const dpr = window.devicePixelRatio || 1;
        if (state.view === "list") { renderBookList(); return; }
        if (Math.abs(host.clientWidth - lastW) >= 40 || dpr !== lastDpr) { lastW = host.clientWidth; lastDpr = dpr; render(); }
      }, 120);
    });
  }

  function adoptLines() {
    const seeded = window.MAP_LINES;
    if (seeded && seeded.str && seeded.kind) {
      state.str = seeded.str;
      state.kind = seeded.kind;
    }
  }
  function applyLinesFromUrl() {
    const sp = new URLSearchParams(location.search);
    const str = sp.get("str");
    const kind = sp.get("kind");
    if (str != null) {
      const on = new Set(str.split(",").filter(Boolean));
      Object.keys(state.str).forEach((k) => { state.str[k] = on.has(k); });
    }
    if (kind != null) {
      const on = new Set(kind.split(",").filter(Boolean));
      Object.keys(state.kind).forEach((k) => { state.kind[k] = on.has(k); });
    }
  }
  function syncLineButtons() {
    document.querySelectorAll(".line-filters [data-str]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(state.str[btn.dataset.str] !== false));
    });
    document.querySelectorAll(".line-filters [data-kind]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(state.kind[btn.dataset.kind] !== false));
    });
  }
  function publishLines() {
    window.MAP_LINES = { str: state.str, kind: state.kind };
    window.dispatchEvent(new CustomEvent("ring:lines"));
  }

  function setPin(id) {
    state.pin = id || null;
    state.hover = null;
    state.apex = false;
    if (state.pin) openPanel();
    applyActive();
    writeUrl(true);
    revealDetail();
    emitBook();
  }
  function publishEdges() {
    window.MAP_EDGES = { mode: state.edgeMode };
    window.dispatchEvent(new CustomEvent("ring:edges", { detail: { mode: state.edgeMode } }));
  }
  function syncEdgeButtons() {
    document.querySelectorAll("[data-edges]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-edges") === state.edgeMode));
    });
  }
  function applyEdgesFromUrl() {
    const mode = new URLSearchParams(location.search).get("edges");
    if (mode === "story" || mode === "both" || mode === "shared") state.edgeMode = mode;
  }
  function bindEdges() {
    document.querySelectorAll("[data-edges]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-edges");
        if (mode !== "shared" && mode !== "story" && mode !== "both") return;
        state.edgeMode = mode;
        syncEdgeButtons();
        publishEdges();
        refresh();
        writeUrl(true);
      });
    });
  }

  function init() {
    state.view = initialView();
    bind();
    adoptLines();
    applyLinesFromUrl();
    applyEdgesFromUrl();
    syncLineButtons();
    syncEdgeButtons();
    bindEdges();
    const deep = applyLocation();
    if (state.view !== "list") openPanel();
    applyView(state.view, false);
    publishLines();
    publishEdges();
    writeUrl(false);
    window.TYPEWHEEL = {
      syncUrl: writeUrl,
      selectBook: (i) => select(i),
      selectApex: selectApex,
      setPin: setPin,
      getState: () => ({ sel: state.sel, pin: state.pin, apex: !!state.apex, edgeMode: state.edgeMode, str: state.str, kind: state.kind }),
      getPalette: () => Object.assign({}, PALETTE),
    };
    emitBook();
    if (deep) {
      setTimeout(() => {
        const sec = host.closest("section") || host;
        sec.scrollIntoView({ behavior: "auto", block: "start" });
      }, 120);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
