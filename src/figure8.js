/* Figure-8: all 66 books meeting at Christ. Paired with the Typewheel and driven
   by the same book, pattern, filter, and connection-mode state.
   Geometry, hairlines, Christ-hinge lanes, DPR, and ResizeObserver hysteresis
   follow the approved standalone Figure-8. Data: window.MAP (live map.json). */
(function () {
  "use strict";
  const MAP = window.MAP;
  const RING = MAP && MAP.radial;
  const host = document.getElementById("fig8");
  const wrap = document.getElementById("fig8-wrap");
  if (!MAP || !RING || !host || !wrap) return;

  const BOOKS = RING.books;
  const N = 66;
  const UI = MAP.ui || {};
  const PATTERNS = MAP.patterns || [];
  const BY_ID = {};
  PATTERNS.forEach((p, i) => { BY_ID[p.id] = i; });

  const DIVISIONS = [
    { key: "gosp", books: [39, 40, 41, 42, 43], nt: true, lobe: "nt", ring: 0, labelKey: "fig8_gosp" },
    { key: "paul", books: [44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56], nt: true, lobe: "nt", ring: 1, labelKey: "fig8_paul" },
    { key: "gen", books: [57, 58, 59, 60, 61, 62, 63, 64, 65], nt: true, lobe: "nt", ring: 2, labelKey: "fig8_gen" },
    { key: "maj", books: [22, 23, 24, 25, 26], nt: false, lobe: "ot", ring: 0, labelKey: "fig8_maj" },
    { key: "wis", books: [17, 18, 19, 20, 21], nt: false, lobe: "ot", ring: 1, labelKey: "fig8_wis" },
    { key: "pent", books: [0, 1, 2, 3, 4], nt: false, lobe: "ot", ring: 2, labelKey: "fig8_pent" },
    { key: "min", books: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38], nt: false, lobe: "ot", ring: 3, labelKey: "fig8_min" },
    { key: "hist", books: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], nt: false, lobe: "ot", ring: 4, labelKey: "fig8_hist" },
  ];
  const BOOK_RING = BOOKS.map(() => 0);
  DIVISIONS.forEach((d, ri) => d.books.forEach((b) => { BOOK_RING[b] = ri; }));
  const DIV_COLOR = {
    gosp: "#ffe28a",
    paul: "#f0c96b",
    gen: "#c4a574",
    maj: "#ff7a62",
    wis: "#f8f4ec",
    pent: "#d8b468",
    min: "#c9845a",
    hist: "#eb4b46",
  };

  const INK = "#050509";
  const INK_CENTER = "#0c0a16";
  const GOLD = "#f0c96b";
  const GOLD_INNER_OT = "#d8b468";
  const GOLD_SOFT = "#ffd875";
  const ARC_GOLD = "#ffe28a";
  const MEDALLION_R = 17.5;
  const CRIMSON = "#eb4b46";
  const CRIMSON_ARC = "#ff645e";
  const IVORY = "#f8f4ec";
  const IVORY_ARC = "#faf5e8";
  const WHITE = "#ffffff";
  const SLATE = "#a8a2b8";
  const CONF_COL = { explicit: ARC_GOLD, strong: GOLD, suggestive: IVORY };
  const CONF_RANK = { suggestive: 1, strong: 2, explicit: 3 };
  const PALETTE = {
    stage: INK,
    center: INK_CENTER,
    gold: GOLD,
    goldSoft: GOLD_SOFT,
    arcGold: ARC_GOLD,
    ivory: IVORY,
    crimson: CRIMSON,
    slate: SLATE,
    explicit: CONF_COL.explicit,
    strong: CONF_COL.strong,
    suggestive: CONF_COL.suggestive,
    divisions: Object.assign({}, DIV_COLOR),
  };
  function confName(rank) {
    if (rank >= 3) return "explicit";
    if (rank >= 2) return "strong";
    return "suggestive";
  }
  const GAP = (57 * Math.PI) / 180;
  const TOP_PAD = 24;
  const BOTTOM_PAD = 22;
  const NT_RATIO = 0.82;
  const HYST = 40;

  const pairKey = (a, b) => (a < b ? a * 66 + b : b * 66 + a);
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sidePadFor = (w) => (w < 520 ? 34 : 68);
  function heightForWidth(w) {
    const Ro = Math.max(60, (w - 2 * sidePadFor(w)) / 2);
    const Rn = NT_RATIO * Ro;
    return Math.round(TOP_PAD + 2 * Rn + 2 * Ro + BOTTOM_PAD);
  }

  function patternBooks(p) {
    const set = new Set();
    if (p.book != null) set.add(p.book);
    (p.ntBooks || []).forEach((b) => set.add(b));
    RING.edges.forEach((e) => {
      if (e.p !== p.id) return;
      set.add(e.a.b);
      set.add(e.z.b);
    });
    return Array.from(set).filter((b) => b >= 0 && b < N);
  }
  const BOOK_OF = PATTERNS.map(patternBooks);
  const BOOK_PATTERNS = BOOKS.map(() => []);
  PATTERNS.forEach((p, i) => BOOK_OF[i].forEach((b) => BOOK_PATTERNS[b].push(i)));

  function buildLayout(w, h) {
    const sidePad = sidePadFor(w);
    const Ro = Math.max(60, Math.min((w - 2 * sidePad) / 2, (h - TOP_PAD - BOTTOM_PAD) / (2 * (1 + NT_RATIO))));
    const Rn = NT_RATIO * Ro;
    const ax = w / 2;
    const ay = TOP_PAD + 2 * Rn;
    const ntRadii = [0.42, 0.71, 1.0].map((f) => f * Rn);
    const otRadii = [0.3, 0.475, 0.65, 0.825, 1.0].map((f) => f * Ro);
    const phone = w < 520;
    const nodes = BOOKS.map(() => ({ x: 0, y: 0, a: 0, r: 0, ring: 0, nt: false }));
    const span = 2 * Math.PI - 2 * GAP;
    DIVISIONS.forEach((d, di) => {
      const n = d.books.length;
      const isNt = d.lobe === "nt";
      const R = isNt ? ntRadii[d.ring] : otRadii[d.ring];
      const cy = isNt ? ay - R : ay + R;
      d.books.forEach((b, k) => {
        const t = (k + 0.5) / n;
        const a = isNt ? Math.PI / 2 + GAP + t * span : -Math.PI / 2 - GAP - t * span;
        nodes[b] = { x: ax + R * Math.cos(a), y: cy + R * Math.sin(a), a: a, r: 0, ring: di, nt: isNt };
      });
    });
    return {
      w: w, h: h, ax: ax, ay: ay, ntRadii: ntRadii, otRadii: otRadii, nodes: nodes,
      labelSize: phone ? 10.5 : w < 820 ? 11 : 12,
      shortLabels: phone, apexHit: phone ? 22 : 20, phone: phone, nodeScale: phone ? 0.82 : 1,
    };
  }

  function curveBetween(ctx, L, a, b, pull) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    if (a.nt !== b.nt) {
      const ot = a.nt ? b : a;
      const nt = a.nt ? a : b;
      const half = Math.max(1, L.w * 0.46);
      const uOt = clamp((ot.x - L.ax) / half, -1, 1);
      const uNt = clamp((nt.x - L.ax) / half, -1, 1);
      let u = uOt * 0.42 + uNt * 0.58 + ((ot.ring % 5) - (nt.ring % 3)) * 0.07;
      u = clamp(u, -1, 1);
      const sign = u < 0 ? -1 : 1;
      const lane = sign * MEDALLION_R * (0.55 + 0.7 * Math.abs(u));
      const tension = 0.8 + 0.03 * ((ot.ring * 3 + nt.ring * 5) % 5);
      ctx.bezierCurveTo(
        L.ax + lane + (a.x - L.ax) * 0.04, a.y + (L.ay - a.y) * tension,
        L.ax + lane + (b.x - L.ax) * 0.04, b.y + (L.ay - b.y) * tension,
        b.x, b.y
      );
      return;
    }
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const lobeCy = a.nt ? L.ay - L.ntRadii[2] : L.ay + L.otRadii[4];
    ctx.quadraticCurveTo(mx + (L.ax - mx) * pull, my + (lobeCy - my) * pull, b.x, b.y);
  }

  function curveToApex(ctx, L, n) {
    const half = Math.max(1, L.w * 0.46);
    let u = clamp((n.x - L.ax) / half, -1, 1);
    if (Math.abs(u) < 0.06) u = Math.cos(n.a) >= 0 ? 0.18 : -0.18;
    const sign = u < 0 ? -1 : 1;
    const lane = sign * MEDALLION_R * (0.35 + 0.6 * Math.abs(u));
    const endX = L.ax + lane * 0.8;
    const dx = endX - L.ax;
    const rim = Math.sqrt(Math.max(0, MEDALLION_R * MEDALLION_R - dx * dx));
    const endY = L.ay + (n.nt ? -rim : rim);
    const cx = n.x + (L.ax + lane - n.x) * 0.5;
    const cy = n.y + (L.ay - n.y) * (0.24 + 0.025 * (n.ring % 4));
    ctx.beginPath();
    ctx.moveTo(n.x, n.y);
    ctx.quadraticCurveTo(cx, cy, endX, endY);
  }

  function drawCrown(ctx, x, y, s, color) {
    ctx.beginPath();
    ctx.moveTo(x - s, y + s * 0.55);
    ctx.lineTo(x - s, y - s * 0.25);
    ctx.lineTo(x - s * 0.5, y + s * 0.1);
    ctx.lineTo(x, y - s * 0.6);
    ctx.lineTo(x + s * 0.5, y + s * 0.1);
    ctx.lineTo(x + s, y - s * 0.25);
    ctx.lineTo(x + s, y + s * 0.55);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function labelAnchor(n, dist) {
    const nearHinge = n.nt ? Math.sin(n.a) > 0.05 : Math.sin(n.a) < -0.05;
    if (nearHinge) {
      const side = Math.cos(n.a) < 0 ? -1 : 1;
      let tx = -Math.sin(n.a);
      let ty = Math.cos(n.a);
      if (tx * side < 0) { tx = -tx; ty = -ty; }
      return { x: n.x + tx * dist, y: n.y + ty * dist, hx: side, below: ty >= 0 };
    }
    const hx0 = Math.cos(n.a);
    const outer = n.nt ? DIVISIONS[n.ring].ring === 2 : DIVISIONS[n.ring].ring === 4;
    if (outer && Math.abs(hx0) > 0.45) {
      return { x: n.x - hx0 * dist, y: n.y - Math.sin(n.a) * dist, hx: -hx0, below: Math.sin(n.a) < 0 };
    }
    return { x: n.x + hx0 * dist, y: n.y + Math.sin(n.a) * dist, hx: hx0, below: Math.sin(n.a) >= 0 };
  }

  function labelBox(p, w, fs) {
    const x0 = p.align === "left" ? p.x : p.align === "right" ? p.x - w : p.x - w / 2;
    return { x0: x0, y0: p.y - fs * 0.55, x1: x0 + w, y1: p.y + fs * 0.55 };
  }
  function overlaps(a, b, pad) {
    return a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;
  }

  function layoutLabels(ctx, L, textOf, font, counts, keep) {
    const fs = L.labelSize;
    const out = [];
    const boxes = [];
    const obstacles = L.nodes.map((n) => ({ x0: n.x - n.r - 3, y0: n.y - n.r - 3, x1: n.x + n.r + 3, y1: n.y + n.r + 3 }));
    obstacles.push({ x0: L.ax - 16, y0: L.ay - 16, x1: L.ax + 16, y1: L.ay + 16 });
    const order = L.nodes.map((_, b) => b).sort((a, b) => {
      const ka = keep(a) ? 0 : 1, kb = keep(b) ? 0 : 1;
      if (ka !== kb) return ka - kb;
      const sa = counts[a] > 0 ? 0 : 1, sb = counts[b] > 0 ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a - b;
    });
    for (const b of order) {
      const n = L.nodes[b];
      const text = textOf(b);
      ctx.font = "400 " + fs + "px " + font;
      const tw = ctx.measureText(text).width;
      const la = labelAnchor(n, n.r + 5);
      const align = la.hx > 0.25 ? "left" : la.hx < -0.25 ? "right" : "center";
      const baseY = align === "center" ? la.y + (la.below ? fs * 0.4 : -fs * 0.4) : la.y;
      const cands = [[0, 0]];
      const step = fs + 2;
      const flipX = n.x - (la.x - n.x);
      const flipY = n.y - (la.y - n.y);
      cands.push([flipX - la.x, flipY - la.y]);
      for (let k = 1; k <= 5; k++) {
        cands.push([0, -k * step * 0.6], [0, k * step * 0.6]);
        const outX = Math.cos(n.a) < 0 ? -1 : 1;
        cands.push([outX * k * 6, 0], [outX * k * 6, -k * step * 0.5], [outX * k * 6, k * step * 0.5]);
        cands.push([flipX - la.x, flipY - la.y - k * step * 0.6], [flipX - la.x, flipY - la.y + k * step * 0.6]);
        cands.push([-outX * k * 6, 0]);
      }
      let best = null, bestScore = Infinity;
      for (const [dx, dy] of cands) {
        let candAlign = align;
        const anchorX = la.x + dx;
        if (align !== "center") candAlign = anchorX < n.x - 1 ? "right" : anchorX > n.x + 1 ? "left" : align;
        const p = { x: anchorX, y: baseY + dy, align: candAlign, text: text, moved: dx !== 0 || dy !== 0, width: tw, hidden: false };
        const bx = labelBox(p, tw, fs);
        if (bx.x0 < 2 || bx.x1 > L.w - 2 || bx.y0 < 2 || bx.y1 > L.h - 2) continue;
        let score = Math.hypot(dx, dy) * 0.1;
        for (const o of boxes) if (overlaps(bx, o, 1.5)) score += 100;
        for (let j = 0; j < obstacles.length; j++) if (j !== b && overlaps(bx, obstacles[j], 1)) score += 40;
        if (score < bestScore) { bestScore = score; best = p; }
        if (score < 1) break;
      }
      const chosen = best || { x: la.x, y: baseY, align: align, text: text, moved: false, width: tw, hidden: false };
      if (bestScore >= 40 && !keep(b)) { chosen.hidden = true; out[b] = chosen; continue; }
      out[b] = chosen;
      boxes.push(labelBox(chosen, tw, fs));
    }
    const finalBox = (b) => labelBox(out[b], out[b].width, fs);
    const conflicts = (b) => {
      const bx = finalBox(b);
      let c = 0;
      for (let o = 0; o < 66; o++) if (o !== b && out[o] && !out[o].hidden && overlaps(bx, finalBox(o), 1)) c++;
      for (let j = 0; j < obstacles.length; j++) if (j !== b && overlaps(bx, obstacles[j], 1)) c++;
      const own = obstacles[b];
      if (bx.x0 < own.x1 - 2 && own.x0 < bx.x1 - 2 && bx.y0 < own.y1 - 2 && own.y0 < bx.y1 - 2) c++;
      if (bx.x0 < 1 || bx.x1 > L.w - 1 || bx.y0 < 1 || bx.y1 > L.h - 1) c++;
      return c;
    };
    for (const b of order) {
      if (!out[b] || out[b].hidden || conflicts(b) === 0) continue;
      const n = L.nodes[b];
      const la = labelAnchor(n, n.r + 5);
      const align0 = la.hx > 0.25 ? "left" : la.hx < -0.25 ? "right" : "center";
      const baseY = align0 === "center" ? la.y + (la.below ? fs * 0.4 : -fs * 0.4) : la.y;
      const saved = out[b];
      let bestC = conflicts(b), bestP = saved;
      const step = fs + 2;
      const tries = [];
      const fx = n.x - (la.x - n.x), fy = n.y - (la.y - n.y);
      for (let k = 0; k <= 6; k++) {
        for (const s of [1, -1]) {
          tries.push([la.x, baseY + s * k * step * 0.55]);
          tries.push([la.x + (Math.cos(n.a) < 0 ? -1 : 1) * k * 7, baseY + s * k * step * 0.55]);
          tries.push([fx, fy + (baseY - la.y) + s * k * step * 0.55]);
        }
      }
      for (const [x, y] of tries) {
        let al = align0;
        if (align0 !== "center") al = x < n.x - 1 ? "right" : x > n.x + 1 ? "left" : align0;
        out[b] = { x: x, y: y, align: al, text: saved.text, moved: true, width: saved.width, hidden: false };
        const c = conflicts(b);
        if (c < bestC) { bestC = c; bestP = out[b]; }
        if (c === 0) break;
      }
      out[b] = bestP;
      if (bestC > 0 && !keep(b)) out[b] = Object.assign({}, bestP, { hidden: true });
    }
    for (let b = 0; b < 66; b++) {
      const p = out[b];
      if (!p || p.hidden) continue;
      const bx = finalBox(b);
      let dx = 0, dy = 0;
      if (bx.x0 < 3) dx = 3 - bx.x0;
      else if (bx.x1 > L.w - 3) dx = L.w - 3 - bx.x1;
      if (bx.y0 < 3) dy = 3 - bx.y0;
      else if (bx.y1 > L.h - 3) dy = L.h - 3 - bx.y1;
      if (dx === 0 && dy === 0) continue;
      out[b] = Object.assign({}, p, { x: p.x + dx, y: p.y + dy, moved: true });
      if (conflicts(b) > 0 && !keep(b)) out[b] = Object.assign({}, out[b], { hidden: true });
    }
    return out;
  }

  function edgeWeight(e, mode) {
    if (mode === "shared") return e.shared;
    if (mode === "story") return e.story;
    return e.shared + e.story;
  }

  function visibleMask() {
    const ids = window.MAP_FILTER && window.MAP_FILTER.active ? new Set(window.MAP_FILTER.ids || []) : null;
    const L = window.MAP_LINES;
    return PATTERNS.map((p) => {
      if (ids && !ids.has(p.id)) return false;
      if (L && L.str && L.str[p.confidence] === false) return false;
      const kind = p.kind || "t";
      if (L && L.kind && L.kind[kind] === false) return false;
      return true;
    });
  }

  function computeView() {
    const visible = visibleMask();
    const counts = BOOKS.map(() => 0);
    PATTERNS.forEach((p, i) => { if (visible[i]) BOOK_OF[i].forEach((b) => { counts[b] += 1; }); });
    const edges = new Map();
    const get = (k) => {
      let e = edges.get(k);
      if (!e) { e = { shared: 0, story: 0, conf: 0 }; edges.set(k, e); }
      return e;
    };
    PATTERNS.forEach((p, i) => {
      if (!visible[i]) return;
      const books = BOOK_OF[i];
      for (let a = 0; a < books.length; a++)
        for (let b = a + 1; b < books.length; b++) {
          const edge = get(pairKey(books[a], books[b]));
          edge.shared++;
          edge.conf = Math.max(edge.conf, CONF_RANK[p.confidence] || 2);
        }
    });
    (MAP.storyEdges || []).forEach((se) => {
      const fi = BY_ID[se.from], ti = BY_ID[se.to];
      if (fi == null || ti == null) return;
      if (!visible[fi] || !visible[ti]) return;
      const seen = new Set();
      BOOK_OF[fi].forEach((a) => BOOK_OF[ti].forEach((b) => {
        if (a === b) return;
        const k = pairKey(a, b);
        if (seen.has(k)) return;
        seen.add(k);
        const edge = get(k);
        edge.story++;
        const fromP = PATTERNS[fi], toP = PATTERNS[ti];
        edge.conf = Math.max(
          edge.conf,
          CONF_RANK[(fromP && fromP.confidence) || "strong"] || 2,
          CONF_RANK[(toP && toP.confidence) || "strong"] || 2
        );
      }));
    });
    const q = ((window.MAP_QUERY && window.MAP_QUERY.read && window.MAP_QUERY.read().q) || "").trim().toLowerCase();
    let searchBooks = null;
    if (q) {
      searchBooks = new Set();
      BOOKS.forEach((bk, b) => {
        const names = [bk.name, bk.abbr, bk.en, bk.key].filter(Boolean).map((s) => String(s).toLowerCase());
        if (names.some((n) => n.indexOf(q) !== -1 || n === q)) searchBooks.add(b);
      });
      PATTERNS.forEach((p, i) => {
        if (!visible[i]) return;
        const blob = [p.title, p.otRefs, p.ntRefs, p.otShort, p.ntShort].join(" ").toLowerCase();
        if (blob.indexOf(q) !== -1) BOOK_OF[i].forEach((b) => searchBooks.add(b));
      });
    }
    const tw = window.TYPEWHEEL && window.TYPEWHEEL.getState ? window.TYPEWHEEL.getState() : null;
    return {
      visible: visible,
      counts: counts,
      maxCount: Math.max(1, ...counts),
      edges: edges,
      edgeMode: (window.MAP_EDGES && window.MAP_EDGES.mode) || "shared",
      selectedBook: tw ? tw.sel : 0,
      hoverBook: state.hover,
      selectedPattern: tw && tw.pin && BY_ID[tw.pin] != null ? BY_ID[tw.pin] : null,
      searchBooks: searchBooks,
      apexSelected: !!(tw && tw.apex),
      font: '"Geist", system-ui, sans-serif',
    };
  }

  function isNeighbor(v, a, b) {
    if (a === b) return true;
    const e = v.edges.get(pairKey(a, b));
    return e !== undefined && edgeWeight(e, v.edgeMode) > 0;
  }

  // Christ-all: apex is selected and the pointer is not previewing a single book.
  function christAll(v) {
    return !!(v.apexSelected && v.hoverBook === null && v.selectedPattern === null);
  }

  function activeFocusBook(v) {
    if (v.hoverBook !== null) return v.hoverBook;
    if (v.apexSelected) return null;
    return v.selectedBook;
  }

  function highlightState() {
    const v = computeView();
    const focusBook = activeFocusBook(v);
    const patBooks = v.selectedPattern !== null ? new Set(BOOK_OF[v.selectedPattern]) : null;
    const all = christAll(v);
    let visibleBooks = 0, litBooks = 0, visibleSpokes = 0, litSpokes = 0;
    for (let b = 0; b < 66; b++) {
      if (v.counts[b] === 0) continue;
      if (v.searchBooks !== null && !v.searchBooks.has(b)) continue;
      visibleBooks++;
      visibleSpokes++;
      const inFocus = focusBook !== null ? b === focusBook || isNeighbor(v, focusBook, b)
        : patBooks !== null ? patBooks.has(b) : true;
      if (inFocus) litBooks++;
      const spokeLit = focusBook !== null ? b === focusBook : patBooks !== null ? patBooks.has(b) : true;
      if (spokeLit) litSpokes++;
    }
    let visibleEdges = 0, litEdges = 0;
    v.edges.forEach((e, key) => {
      const wgt = edgeWeight(e, v.edgeMode);
      if (wgt <= 0) return;
      const a = Math.floor(key / 66), b = key % 66;
      if (v.searchBooks !== null && (!v.searchBooks.has(a) || !v.searchBooks.has(b))) return;
      visibleEdges++;
      const involved = focusBook !== null ? a === focusBook || b === focusBook
        : patBooks !== null ? patBooks.has(a) && patBooks.has(b) : true;
      if (involved) litEdges++;
    });
    return {
      apex: !!v.apexSelected,
      christAll: all,
      christRing: !!v.apexSelected,
      focusBook: focusBook,
      selectedBook: v.selectedBook,
      visibleBooks: visibleBooks,
      litBooks: litBooks,
      visibleEdges: visibleEdges,
      litEdges: litEdges,
      visibleSpokes: visibleSpokes,
      litSpokes: litSpokes,
    };
  }

  function draw(ctx, L, v) {
    const w = L.w, h = L.h, ax = L.ax, ay = L.ay;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(ax, ay, 0, ax, ay, Math.max(w, h) * 0.55);
    g.addColorStop(0, INK_CENTER);
    g.addColorStop(1, INK);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const focusBook = activeFocusBook(v);
    const patBooks = v.selectedPattern !== null ? new Set(BOOK_OF[v.selectedPattern]) : null;
    const apexAll = christAll(v);
    const focusActive = focusBook !== null || patBooks !== null || v.apexSelected;

    L.ntRadii.forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(ax, ay - r, r, 0, Math.PI * 2);
      ctx.lineWidth = i === L.ntRadii.length - 1 ? 0.72 : 0.58;
      ctx.strokeStyle = rgba(DIV_COLOR[DIVISIONS[i].key], i === L.ntRadii.length - 1 ? 0.9 : 0.72);
      ctx.stroke();
    });
    L.otRadii.forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(ax, ay + r, r, 0, Math.PI * 2);
      ctx.lineWidth = i === L.otRadii.length - 1 ? 0.8 : 0.5;
      ctx.strokeStyle = rgba(DIV_COLOR[DIVISIONS[i + 3].key], i === L.otRadii.length - 1 ? 0.9 : 0.7);
      ctx.stroke();
    });

    let maxW = 1;
    v.edges.forEach((e) => { maxW = Math.max(maxW, edgeWeight(e, v.edgeMode)); });
    v.edges.forEach((e, key) => {
      const wgt = edgeWeight(e, v.edgeMode);
      if (wgt <= 0) return;
      const a = Math.floor(key / 66), b = key % 66;
      const t = Math.sqrt(wgt / maxW);
      const involved = focusBook !== null ? a === focusBook || b === focusBook
        : patBooks !== null ? patBooks.has(a) && patBooks.has(b) : v.apexSelected;
      const searchDim = v.searchBooks !== null && (!v.searchBooks.has(a) || !v.searchBooks.has(b));
      curveBetween(ctx, L, L.nodes[a], L.nodes[b], 0.28);
      const conf = confName(e.conf || 2);
      const ink = CONF_COL[conf] || GOLD;
      if (conf === "suggestive") ctx.setLineDash([3.2, 2.6]);
      else ctx.setLineDash([]);
      if (focusActive && involved && !searchDim) {
        ctx.strokeStyle = rgba(ink, apexAll ? 0.96 + 0.04 * t : 0.88 + 0.12 * t);
        ctx.lineWidth = (apexAll ? 0.55 : 0.45) + 0.45 * t;
      } else if (focusActive) {
        ctx.strokeStyle = rgba(ink, 0.1 + 0.04 * t);
        ctx.lineWidth = 0.25 + 0.07 * t;
      } else {
        ctx.strokeStyle = rgba(ink, 0.38 + 0.5 * t);
        ctx.lineWidth = 0.25 + 0.2 * t;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });

    let maxC = 1;
    v.counts.forEach((c) => { maxC = Math.max(maxC, c); });
    for (let b = 0; b < 66; b++) {
      const c = v.counts[b];
      if (c === 0) continue;
      const t = Math.sqrt(c / maxC);
      const involved = focusBook !== null ? b === focusBook : patBooks !== null ? patBooks.has(b) : v.apexSelected;
      const searchDim = v.searchBooks !== null && !v.searchBooks.has(b);
      curveToApex(ctx, L, L.nodes[b]);
      if (focusActive && involved && !searchDim) {
        ctx.strokeStyle = rgba(ARC_GOLD, apexAll ? 0.97 + 0.03 * t : 0.9 + 0.1 * t);
        ctx.lineWidth = (apexAll ? 0.55 : 0.45) + 0.45 * t;
      } else if (focusActive) {
        ctx.strokeStyle = rgba(ARC_GOLD, 0.1 + 0.04 * t);
        ctx.lineWidth = 0.25 + 0.07 * t;
      } else {
        ctx.strokeStyle = rgba(ARC_GOLD, 0.36 + 0.49 * t);
        ctx.lineWidth = 0.25 + 0.2 * t;
      }
      ctx.stroke();
    }

    for (let b = 0; b < 66; b++) {
      const c = v.counts[b];
      const t = v.maxCount > 0 ? Math.sqrt(c / v.maxCount) : 0;
      L.nodes[b].r = (c === 0 ? 2.6 : 3.4 + 5.2 * t) * L.nodeScale;
    }
    const shortOf = (b) => (BOOKS[b] && (BOOKS[b].abbr || BOOKS[b].key)) || String(b);
    const labelText = (b) => shortOf(b) + (v.counts[b] === 0 || L.shortLabels ? "" : " " + v.counts[b]);
    const focusForLabels = activeFocusBook(v);
    const patternBooksSel = v.selectedPattern !== null ? BOOK_OF[v.selectedPattern] : [];
    const placed = layoutLabels(ctx, L, labelText, v.font, v.counts, (b) =>
      (focusForLabels !== null && b === focusForLabels) ||
      patternBooksSel.indexOf(b) !== -1 || (v.searchBooks !== null && v.searchBooks.has(b))
    );

    ctx.textBaseline = "middle";
    for (let b = 0; b < 66; b++) {
      const n = L.nodes[b];
      const c = v.counts[b];
      const zero = c === 0;
      const r = n.r;
      const inFocus = focusBook !== null ? b === focusBook || isNeighbor(v, focusBook, b)
        : patBooks !== null ? patBooks.has(b) : true;
      const searched = v.searchBooks !== null && v.searchBooks.has(b);
      const dimBySearch = v.searchBooks !== null && !searched;
      let alpha = 1;
      if (zero) alpha = 0.38;
      if (focusActive && !inFocus) alpha *= 0.28;
      if (dimBySearch) alpha *= 0.3;
      const divColor = DIV_COLOR[DIVISIONS[n.ring].key] || IVORY;
      if (!zero && (searched || b === focusBook || (apexAll && !dimBySearch))) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(GOLD_SOFT, apexAll ? 0.92 : 0.95);
        ctx.lineWidth = apexAll ? 1.15 : 1.4;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      if (zero) {
        ctx.strokeStyle = rgba(SLATE, alpha + 0.1);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(b === focusBook || (apexAll && !dimBySearch) ? WHITE : divColor, alpha);
        ctx.fill();
        if (b === v.selectedBook && !v.apexSelected) {
          ctx.strokeStyle = GOLD_SOFT;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      const pl = placed[b];
      if (!pl || pl.hidden) continue;
      ctx.font = (b === focusBook || searched || (apexAll && !zero && !dimBySearch) ? "600 " : "400 ") + L.labelSize + "px " + v.font;
      const ink = rgba(zero ? SLATE : b === focusBook || searched || (apexAll && !dimBySearch) ? WHITE : IVORY, Math.min(1, alpha + (zero ? 0.2 : 0)));
      if (pl.moved) {
        const tw = ctx.measureText(pl.text).width;
        const bx = labelBox(pl, tw, L.labelSize);
        const tx = Math.max(bx.x0, Math.min(n.x, bx.x1));
        const ty = Math.max(bx.y0, Math.min(n.y, bx.y1));
        const dd = Math.hypot(tx - n.x, ty - n.y) || 1;
        ctx.beginPath();
        ctx.moveTo(n.x + ((tx - n.x) / dd) * (r + 1), n.y + ((ty - n.y) / dd) * (r + 1));
        ctx.lineTo(tx, ty);
        ctx.strokeStyle = rgba(SLATE, 0.45 * Math.min(1, alpha + 0.2));
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
      ctx.fillStyle = ink;
      ctx.textAlign = pl.align;
      ctx.fillText(pl.text, pl.x, pl.y);
    }

    if (v.apexSelected) {
      ctx.beginPath();
      ctx.arc(ax, ay, MEDALLION_R + 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(GOLD_SOFT, 0.95);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ax, ay, MEDALLION_R + 4.2, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(WHITE, 0.98);
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(ax, ay, 17.5, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(GOLD_SOFT, v.apexSelected ? 1 : 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax, ay, 13, 0, Math.PI * 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = v.apexSelected ? WHITE : GOLD_SOFT;
    ctx.stroke();
    drawCrown(ctx, ax, ay + 1, 6.5, INK);
    ctx.font = "600 " + (L.labelSize + 1) + "px " + v.font;
    ctx.textAlign = "center";
    ctx.fillStyle = v.apexSelected ? WHITE : GOLD_SOFT;
    ctx.fillText(UI.fig8_christ || "Christ", ax, ay - 29);
  }

  const state = { hover: null, size: { w: 0, h: 0 }, layout: null, measured: false };
  let canvas = null;
  let frame = 0;

  function ensureCanvas() {
    if (canvas && canvas.isConnected) return canvas;
    wrap.innerHTML = "";
    canvas = document.createElement("canvas");
    canvas.id = "fig8-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", UI.fig8_aria || "Figure-8 of the 66 books meeting at Christ");
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.maxWidth = "100%";
    canvas.style.touchAction = "pan-y";
    canvas.style.overflowAnchor = "none";
    wrap.appendChild(canvas);
    bindCanvas(canvas);
    return canvas;
  }

  function paint() {
    const c = ensureCanvas();
    if (!state.size.w) return;
    const cssW = state.size.w;
    const cssH = state.size.h;
    const dpr = Math.max(2, Math.min(window.devicePixelRatio || 2, 4));
    c.style.width = cssW + "px";
    c.style.height = cssH + "px";
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(c.width / cssW, 0, 0, c.height / cssH, 0, 0);
    const L = buildLayout(cssW, cssH);
    state.layout = L;
    draw(ctx, L, computeView());
  }
  function schedulePaint() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; paint(); });
  }

  function measure() {
    const next = Math.round(wrap.getBoundingClientRect().width || wrap.clientWidth || 0);
    if (!next) return;
    const first = !state.measured;
    state.measured = true;
    if (!first && Math.abs(next - state.size.w) < HYST && state.size.h) return;
    state.size = { w: next, h: heightForWidth(next) };
    schedulePaint();
  }

  function hitTest(e, touch) {
    const L = state.layout;
    const c = canvas;
    if (!L || !c) return { book: null, apex: false };
    const rect = c.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (Math.hypot(x - L.ax, y - L.ay) <= L.apexHit + (touch ? 4 : 0)) return { book: null, apex: true };
    let best = null, bestD = Infinity;
    for (let b = 0; b < 66; b++) {
      const n = L.nodes[b];
      const d = Math.hypot(x - n.x, y - n.y);
      const tol = Math.max(touch ? 16 : 11, n.r + (touch ? 9 : 6));
      if (d <= tol && d < bestD) { best = b; bestD = d; }
    }
    if (best === null && touch) {
      let nearD = 24;
      for (let b = 0; b < 66; b++) {
        const n = L.nodes[b];
        const d = Math.hypot(x - n.x, y - n.y);
        if (d < nearD) { nearD = d; best = b; }
      }
      if (best !== null) return { book: best, apex: false };
    }
    if (best === null) {
      for (let b = 0; b < 66; b++) {
        const n = L.nodes[b];
        const la = labelAnchor(n, n.r + 16);
        const d = Math.hypot(x - la.x, y - la.y);
        if (d < (touch ? 16 : 12) && d < bestD) { best = b; bestD = d; }
      }
    }
    return { book: best, apex: false };
  }

  function bindCanvas(c) {
    let down = null;
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const hit = hitTest(e, false);
      const next = hit.apex ? -1 : hit.book;
      if (next !== state.hover) {
        state.hover = hit.apex ? null : hit.book;
        schedulePaint();
      }
      c.style.cursor = hit.book !== null || hit.apex ? "pointer" : "default";
    });
    c.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "touch") return;
      if (state.hover !== null) { state.hover = null; schedulePaint(); }
    });
    c.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    c.addEventListener("pointercancel", () => { down = null; });
    c.addEventListener("pointerup", (e) => {
      const start = down;
      down = null;
      if (!start || start.id !== e.pointerId) return;
      const touch = e.pointerType === "touch" || e.pointerType === "pen";
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > (touch ? 12 : 6)) return;
      const hit = hitTest(e, touch);
      const tw = window.TYPEWHEEL;
      if (!tw) return;
      if (hit.apex) tw.selectApex();
      else if (hit.book !== null) tw.selectBook(hit.book);
    });
  }

  function fillLegend() {
    const el = document.getElementById("fig8-legend");
    if (!el) return;
    el.innerHTML = DIVISIONS.map((dv) => {
      return '<span class="fig8-key"><i class="fig8-dot d-' + dv.key + '"></i>' +
        (UI[dv.labelKey] || dv.key) + " · " + dv.books.length + "</span>";
    }).join("");
    const confEl = document.getElementById("fig8-legend-conf");
    if (!confEl) return;
    const conf = MAP.confidence || {};
    confEl.innerHTML = [
      ["explicit", ""],
      ["strong", ""],
      ["suggestive", " dashed"],
    ].map(([key, extra]) => {
      const label = (conf[key] && conf[key].label) || key;
      return '<span class="fig8-key"><i class="fig8-line l-' + key + extra + '"></i>' + label + "</span>";
    }).join("");
  }

  // Pair orientation: Auto uses viewport aspect with a 1.04–1.16 hysteresis band.
  const pair = document.getElementById("pair-layout");
  let autoMode = window.innerWidth > window.innerHeight * 1.1 ? "side" : "stack";
  function readOrientPref() {
    try {
      const s = sessionStorage.getItem("pairOrient");
      if (s === "auto" || s === "side" || s === "stack") return s;
    } catch (e) {}
    const sp = new URLSearchParams(location.search).get("orient");
    if (sp === "side" || sp === "stack" || sp === "auto") return sp;
    return "auto";
  }
  let orientPref = readOrientPref();
  function resolveOrient() {
    if (orientPref === "side" || orientPref === "stack") return orientPref;
    const ratio = window.innerWidth / Math.max(1, window.innerHeight);
    if (autoMode === "side") {
      if (ratio < 1.04) autoMode = "stack";
    } else if (ratio > 1.16) autoMode = "side";
    else if (!autoMode) autoMode = ratio > 1.1 ? "side" : "stack";
    return autoMode;
  }
  function applyOrient() {
    const mode = resolveOrient();
    if (pair) pair.dataset.orient = mode;
    const section = document.getElementById("book-ring");
    if (section) section.dataset.orient = mode;
    document.querySelectorAll("[data-orient-pick]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-orient-pick") === orientPref));
    });
    measure();
  }
  function setOrient(pref, persist) {
    orientPref = pref;
    if (persist) {
      try { sessionStorage.setItem("pairOrient", pref); } catch (e) {}
    }
    applyOrient();
    if (window.TYPEWHEEL && window.TYPEWHEEL.syncUrl) window.TYPEWHEEL.syncUrl(true);
  }

  function bindOrient() {
    document.querySelectorAll("[data-orient-pick]").forEach((btn) => {
      btn.addEventListener("click", () => setOrient(btn.getAttribute("data-orient-pick"), true));
    });
  }

  function init() {
    fillLegend();
    bindOrient();
    applyOrient();
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(wrap);
      const outer = document.getElementById("pair-layout") || wrap.parentElement;
      if (outer && outer !== wrap) ro.observe(outer);
    }
    window.addEventListener("resize", () => { applyOrient(); });
    window.addEventListener("map:filter", schedulePaint);
    window.addEventListener("ring:lines", schedulePaint);
    window.addEventListener("ring:book", schedulePaint);
    window.addEventListener("ring:pin", schedulePaint);
    window.addEventListener("ring:edges", schedulePaint);
    window.addEventListener("map:reset", schedulePaint);
    window.addEventListener("details:ready", schedulePaint);
    window.FIGURE8 = {
      paint: schedulePaint,
      measure: measure,
      getSize: () => ({ w: state.size.w, h: state.size.h, canvasH: canvas ? canvas.getBoundingClientRect().height : 0 }),
      getOrient: () => (pair && pair.dataset.orient) || resolveOrient(),
      getOrientPref: () => orientPref,
      setOrient: setOrient,
      nodePoint: (b) => {
        if (!state.layout || !canvas) return null;
        const n = state.layout.nodes[b];
        const r = canvas.getBoundingClientRect();
        return { x: r.left + n.x, y: r.top + n.y };
      },
      apexPoint: () => {
        if (!state.layout || !canvas) return null;
        const r = canvas.getBoundingClientRect();
        return { x: r.left + state.layout.ax, y: r.top + state.layout.ay };
      },
      getHighlight: highlightState,
      getPalette: () => Object.assign({}, PALETTE),
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedulePaint);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
