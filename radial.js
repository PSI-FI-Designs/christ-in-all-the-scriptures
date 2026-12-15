/* Book ring: all 66 books on one wheel. The selected book sits in the bottom
   third with a tick per chapter; the other 65 share the top two thirds as plain
   labeled slices. Curved lines join the selected book to the places in other
   books where the map connects it to Christ, in both directions.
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

  // Layout, in degrees clockwise from 12 o'clock.
  const SEL_START = 120, SEL_SPAN = 120;          // bottom third
  const REST_START = 240, REST_SPAN = 240;         // top two thirds, 65 books
  const REST_EACH = REST_SPAN / (N - 1);
  const LANDMARKS = new Set([0, 18, 22, 39, 42, 44, 65]); // Gen, Psa, Isa, Mat, Joh, Rom, Rev

  const els = {
    prev: document.getElementById("ring-prev"),
    next: document.getElementById("ring-next"),
    sel: document.getElementById("ring-sel"),
    meta: document.getElementById("ring-meta"),
    detail: document.getElementById("ring-detail"),
    list: document.getElementById("ring-list"),
  };

  const state = { sel: 0, pin: null, hover: null, mode: "match" };
  let FILTER = window.MAP_FILTER || null;   // published by app.js: {ids, active, parts, onlyQuery}
  let curLines = [];

  // Canon sections colour the rim panes (the tabernacle colours).
  function secOf(b) {
    if (b <= 4) return "law";
    if (b <= 16) return "hist";
    if (b <= 21) return "poet";
    if (b <= 38) return "proph";
    if (b <= 43) return "gosp";
    return "let";
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const rad = (deg) => (deg * Math.PI) / 180;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ?ring=<book> accepts the book's own name or abbreviation and its English ones, so a link
  // such as ?ring=Exodus (or Exod, or Exo) opens the same book on the Spanish and Danish pages.
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  function bookNames(b) { return [b.key, b.abbr, b.name, b.en].filter(Boolean).map(norm); }
  function bookFromParam(v) {
    const q = norm(v);
    if (!q) return null;
    const i = BOOKS.findIndex((b) => bookNames(b).includes(q));
    if (i >= 0) return i;
    if (q.length >= 3) { // a clear start of one book's name, such as "Exod" or "1Sam"
      const hits = [];
      BOOKS.forEach((b, k) => { if (bookNames(b).some((n) => n.startsWith(q))) hits.push(k); });
      if (hits.length === 1) return hits[0];
    }
    return null;
  }

  // Lines touching the selected book, oriented so `self` is on the selected book.
  function linesFor(bi) {
    const out = [];
    RING.edges.forEach((e, k) => {
      if (e.a.b === bi) out.push({ k, p: e.p, c: e.c, self: e.a, other: e.z });
      else if (e.z.b === bi) out.push({ k, p: e.p, c: e.c, self: e.z, other: e.a });
    });
    return out;
  }

  function mid(r) { return (r.f + r.t) / 2; }

  function drawRing() {
    const bi = state.sel;
    const book = BOOKS[bi];
    const lines = linesFor(bi);
    curLines = lines;
    const W = host.clientWidth || 320;
    const size = Math.min(W - 8, 760);
    const compact = size < 560;
    host.classList.toggle("compact", compact);
    const pad = compact ? 30 : 38;          // room for the book name under the ring
    const cx = size / 2, cy = size / 2;
    const rOut = size / 2 - pad;
    const band = clamp(size * 0.055, 22, 40);
    const rIn = rOut - band;
    const rEnd = rIn - 5;

    const pt = (deg, r) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
    const f = (n) => n.toFixed(2);
    const arcPath = (a0, a1, r0, r1) => {
      const [x0, y0] = pt(a0, r1), [x1, y1] = pt(a1, r1), [x2, y2] = pt(a1, r0), [x3, y3] = pt(a0, r0);
      const large = a1 - a0 > 180 ? 1 : 0;
      return `M${f(x0)},${f(y0)}A${r1},${r1} 0 ${large} 1 ${f(x1)},${f(y1)}L${f(x2)},${f(y2)}A${r0},${r0} 0 ${large} 0 ${f(x3)},${f(y3)}Z`;
    };

    // Where each other book sits (top two thirds), in canonical order after the selected book.
    const slot = {};
    for (let k = 0; k < N - 1; k++) slot[(bi + 1 + k) % N] = REST_START + k * REST_EACH;

    const connected = new Set(lines.map((l) => l.other.b));
    const parts = [];

    // Other 65 books: flat glass panes. Lit (jewel colour) when the map ties them to this book,
    // dark glass otherwise. Labels sit inside the panes.
    const sliceW = rad(REST_EACH) * (rIn + band / 2);
    const labelSize = compact ? 8.6 : clamp(sliceW * 0.54, 8.5, 12.2);
    const rMidB = (rIn + rOut) / 2;
    for (let k = 0; k < N - 1; k++) {
      const b = (bi + 1 + k) % N;
      const a0 = slot[b];
      const hot = connected.has(b);
      const sec = secOf(b);
      parts.push(
        `<g class="slice-g" data-b="${b}" data-hot="${hot ? 1 : 0}" role="button" tabindex="-1" aria-label="${esc(BOOKS[b].name)}">` +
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

    // Selected book: bottom third, a tick for every chapter.
    parts.push(`<path class="sel-glow" d="${arcPath(SEL_START, SEL_START + SEL_SPAN, rIn, rOut)}"/>`);
    parts.push(`<path class="slice sel" d="${arcPath(SEL_START, SEL_START + SEL_SPAN, rIn, rOut)}"><title>${esc(book.name)}</title></path>`);
    const n = book.ch;
    const chAngle = (c) => SEL_START + ((c - 0.5) / n) * SEL_SPAN;
    const rMid = rIn + band * 0.66;
    const arcPer = rad(SEL_SPAN) * rMid / n;
    const minGap = compact ? 15 : 19;
    let step = 1;
    [1, 2, 5, 10, 20, 25, 50].some((s) => { step = s; return s * arcPer >= minGap; });
    const tickLen = band * 0.36;
    const numSize = compact ? 8.8 : 11;
    for (let c = 1; c <= n; c++) {
      const a = chAngle(c);
      const [x0, y0] = pt(a, rIn), [x1, y1] = pt(a, rIn + tickLen);
      parts.push(`<line class="tick" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`);
      if (c % step === 0 || (c === 1 && step >= 5)) {
        const [tx, ty] = pt(a, rMid);
        parts.push(`<text class="tick-num" x="${f(tx)}" y="${f(ty)}" font-size="${numSize}" text-anchor="middle" dominant-baseline="central">${c}</text>`);
      }
    }
    // Fine lead came at the outer and inner edge of the rim.
    parts.push(`<circle class="came" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut)}"/><circle class="came thin" cx="${f(cx)}" cy="${f(cy)}" r="${f(rIn)}"/>`);
    // Book name just outside the gold band.
    const [nx, ny] = pt(180, rOut + (compact ? 17 : 21));
    parts.push(`<text class="sel-name" x="${f(nx)}" y="${f(ny)}" text-anchor="middle" dominant-baseline="central" font-size="${compact ? 12.5 : 15}">${esc(book.name)}</text>`);

    // Lines (suggestive first so explicit ends up on top).
    const order = { suggestive: 0, strong: 1, explicit: 2 };
    const sorted = lines.slice().sort((x, y) => order[x.c] - order[y.c]);
    const lineSvg = [];
    sorted.forEach((l) => {
      const aSelf = chAngle(mid(l.self));
      const oSlot = slot[l.other.b];
      const oN = BOOKS[l.other.b].ch;
      const inset = 0.4;
      const oAngle = oSlot + inset + ((mid(l.other) - 0.5) / oN) * (REST_EACH - 2 * inset);
      const P1 = pt(aSelf, rEnd), P2 = pt(oAngle, rEnd);
      let d = Math.abs(aSelf - oAngle) % 360;
      if (d > 180) d = 360 - d;
      const k = 0.85 - 0.68 * (d / 180);
      const c1 = [cx + (P1[0] - cx) * k, cy + (P1[1] - cy) * k];
      const c2 = [cx + (P2[0] - cx) * k, cy + (P2[1] - cy) * k];
      const path = `M${f(P1[0])},${f(P1[1])}C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(P2[0])},${f(P2[1])}`;
      // Short bands for chapter ranges (Gen 6-8): along the inner rim at each end.
      let bands = "";
      [[l.self, true], [l.other, false]].forEach(([r, isSelf]) => {
        if (r.t > r.f) {
          let a0, a1;
          if (isSelf) { a0 = chAngle(r.f) - SEL_SPAN / n / 2; a1 = chAngle(r.t) + SEL_SPAN / n / 2; }
          else {
            const base = oSlot + inset, w = REST_EACH - 2 * inset;
            a0 = base + ((r.f - 1) / oN) * w; a1 = base + (r.t / oN) * w;
          }
          bands += `<path class="band" d="${arcPath(a0, a1, rEnd - 1, rEnd + 1.6)}"/>`;
        }
      });
      lineSvg.push(
        `<g class="ln ${l.c}" data-p="${esc(l.p)}" data-o="${l.other.b}">` +
        `<path class="ln-hit" d="${path}"/><path class="ln-case" d="${path}"/><path class="ln-vis" d="${path}"/>` +
        bands +
        `<circle class="dot" cx="${f(P1[0])}" cy="${f(P1[1])}" r="2"/><circle class="dot" cx="${f(P2[0])}" cy="${f(P2[1])}" r="2"/></g>`
      );
    });

    const summary = fmt(plural(lines.length, UI.sum_one, UI.sum_other), { book: book.name, chapters: plural(n, UI.chapters_one, UI.chapters_other) });
    host.innerHTML =
      `<svg viewBox="0 0 ${f(size)} ${f(size)}" width="${f(size)}" height="${f(size)}" role="img" aria-label="${esc(summary)}">` +
      `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut + 12)}" stroke-width="22" stroke-opacity="0.025"/>` +
      `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut + 4)}" stroke-width="8" stroke-opacity="0.05"/>` +
      `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut + 3)}" stroke-width="5" stroke-opacity="0.08"/>` +
      `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="${f(rOut + 1.5)}" stroke-width="3" stroke-opacity="0.12"/>` +
      `<circle class="guide" cx="${f(cx)}" cy="${f(cy)}" r="${f(rIn)}"/>` +
      `<g class="lines">${lineSvg.join("")}</g>` +
      parts.join("") +
      `</svg>`;
    // Lines were added before slices for z-order of text; move them above slices.
    const svg = host.firstChild;
    const linesG = svg.querySelector(".lines");
    svg.appendChild(linesG);

    host.dataset.empty = lines.length ? "0" : "1";
    renderMeta(book, lines);
    renderList(lines);
    applyFilter();
    applyActive();
  }


  // ---- Guard: the ring must never be left empty ---------------------------
  // On some Android WebViews the wheel has vanished after a run of taps. Every rebuild is
  // therefore checked, and re-checked on tap, filter change, scroll back into view and when
  // the page returns to the foreground. If anything is missing it is simply rebuilt.
  let lastGood = 0;
  function ringIntact() {
    const svg = host.querySelector("svg");
    if (!svg) return false;
    const r = svg.getBoundingClientRect();
    if (host.clientWidth > 0 && (r.width < 40 || r.height < 40)) return false;
    if (svg.querySelectorAll(".slice-g").length !== N - 1) return false;
    if (!svg.querySelector(".slice.sel")) return false;
    if (svg.querySelectorAll(".ln").length !== curLines.length) return false;
    return true;
  }
  function render() {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (!(state.sel >= 0 && state.sel < N)) state.sel = 0;
        drawRing();
        if (ringIntact()) { lastGood = Date.now(); return; }
      } catch (err) {
        if (window.console) console.error("ring render failed", err);
        state.pin = null; state.hover = null;
      }
    }
    // Last resort: plain text, never a blank box.
    host.innerHTML = '<p class="ring-empty">' + esc(BOOKS[state.sel].name) + "</p>";
  }
  function verify() {
    if (document.visibilityState === "hidden" || !host.isConnected) return;
    if (!ringIntact()) render();
  }

  // ---- Map filter wiring: ghost lines (CSS class, no re-render) -----------
  function applyFilter() {
    const F = FILTER;
    const on = !!(F && F.active) && state.mode === "match";
    const ids = new Set((F && F.ids) || []);
    const shown = on ? curLines.filter((l) => ids.has(l.p)).length : curLines.length;
    host.classList.toggle("filtered", on);
    host.classList.toggle("few", on && shown <= 8);
    // A pinned / hovered line that the filter just removed can no longer be active.
    if (on && state.pin && !ids.has(state.pin)) state.pin = null;
    if (on && state.hover && !ids.has(state.hover)) state.hover = null;
    state.noMatch = on && curLines.length > 0 && shown === 0;
    const live = new Set();
    host.querySelectorAll(".ln").forEach((g) => {
      const ghost = on && !ids.has(g.dataset.p);
      g.classList.toggle("ghost", ghost);
      if (!ghost) live.add(parseInt(g.dataset.o, 10));
    });
    host.querySelectorAll(".slice-g").forEach((g) => {
      g.classList.toggle("dim", on && g.dataset.hot === "1" && !live.has(parseInt(g.dataset.b, 10)));
    });
    if (els.list) els.list.querySelectorAll(".ring-item").forEach((b) => b.classList.toggle("ghost", on && !ids.has(b.dataset.p)));
    renderMeta(BOOKS[state.sel], curLines);
    renderChip();
    renderNoMatch();
    const bm = document.getElementById("ring-mode-match"), ba = document.getElementById("ring-mode-all");
    if (bm) bm.setAttribute("aria-pressed", String(state.mode === "match"));
    if (ba) ba.setAttribute("aria-pressed", String(state.mode === "all"));
    applyActive();
  }

  // When the filter leaves this book with no lines, say so inside the wheel (short hint).
  function renderNoMatch() {
    const svg = host.querySelector("svg");
    if (!svg) return;
    const old = svg.querySelector(".ring-none-t");
    if (old) old.remove();
    if (!state.noMatch || !UI.ring_none_match) return;
    const vb = svg.viewBox.baseVal, cx = vb.width / 2, cy = vb.height * 0.42;
    const words = UI.ring_none_match.split(" ");
    let cut = Math.ceil(words.length / 2);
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

  function renderChip() {
    const chip = document.getElementById("ring-chip");
    if (!chip) return;
    const F = FILTER;
    if (!F || !F.active) {
      chip.classList.remove("on");
      chip.textContent = UI.ring_chip_none || "";
      return;
    }
    const label = F.onlyQuery ? UI.ring_chip_search : UI.ring_chip_filter;
    const txt = fmt(label, { what: F.parts.join(" · ") }) + " · " + plural(F.ids.length, UI.count_one, UI.count_other).replace(/^\s+/, "");
    chip.classList.add("on");
    chip.innerHTML = `<span class="chip-t">${esc(txt)}</span><button type="button" class="chip-x" id="ring-chip-clear">${esc(UI.ring_clear)} <span aria-hidden="true">×</span></button>`;
  }

  function patternIds(lines) {
    const seen = [], set = new Set();
    lines.forEach((l) => { if (!set.has(l.p)) { set.add(l.p); seen.push(l); } });
    return seen;
  }

  function renderMeta(book, lines) {
    const pats = patternIds(lines).length;
    if (els.meta) {
      const chapters = plural(book.ch, UI.chapters_one, UI.chapters_other);
      const F = FILTER;
      const on = !!(F && F.active) && state.mode === "match";
      if (lines.length && on) {
        const ids = new Set(F.ids);
        const m = patternIds(lines).filter((l) => ids.has(l.p)).length;
        els.meta.textContent = `${chapters} · ${fmt(UI.ring_match, { m: m, n: pats })}`;
      } else {
        els.meta.textContent = lines.length
          ? `${chapters} · ${plural(pats, UI.traced_one, UI.traced_other)}`
          : `${chapters} · ${UI.no_conn}`;
      }
    }
    if (els.sel) els.sel.value = String(state.sel);
  }

  function renderList(lines) {
    if (!els.list) return;
    const seen = patternIds(lines).sort((a, b) => mid(a.self) - mid(b.self) || PATTERNS[a.p].order - PATTERNS[b.p].order);
    if (!seen.length) {
      els.list.innerHTML = `<p class="ring-empty">${esc(fmt(UI.ring_empty, { book: BOOKS[state.sel].name }))}</p>`;
      return;
    }
    const open = els.list.querySelector("details") && els.list.querySelector("details").open;
    els.list.innerHTML = `<details class="ring-all"${open ? " open" : ""}><summary>${esc(fmt(plural(seen.length, UI.all_one, UI.all_other), { book: BOOKS[state.sel].name }))}</summary>` +
      '<ul class="ring-items">' + seen.map((l) => {
      const p = PATTERNS[l.p];
      const ref = p.ntShort ? `${p.otShort} → ${p.ntShort}` : p.otShort;
      return `<li><button type="button" class="ring-item" data-p="${esc(p.id)}"><i class="sw ${p.confidence}"></i>` +
        `<span class="t">${esc(p.title)}</span><span class="r">${esc(ref)}</span></button></li>`;
    }).join("") + "</ul></details>";
  }

  function renderDetail() {
    if (!els.detail) return;
    const id = state.hover || state.pin;
    if (!id) {
      const empty = host.dataset.empty === "1";
      const msg = state.noMatch && UI.ring_none_hint ? UI.ring_none_hint : (empty ? UI.hint_empty : UI.hint);
      els.detail.innerHTML = `<p class="ring-hint">${esc(msg)}</p>`;
      return;
    }
    const p = PATTERNS[id];
    if (!p) return;
    const nt = p.ntRefs || UI.no_nt_ring;
    els.detail.innerHTML =
      `<div class="ring-card"><div class="ring-card-h"><strong>${esc(p.title)}</strong>` +
      `<span class="badge badge-${esc(p.confidence)}">${esc(CONF[p.confidence].label)}</span></div>` +
      `<p class="refs">${esc(p.otRefs)} <span aria-hidden="true">→</span> ${esc(nt)}</p>` +
      `<p>${esc(p.summary)}</p>` +
      `<a class="ring-more" href="#${esc(p.id)}">${esc(UI.read_catalog)}</a>` +
      `<a class="ring-share" data-pl="${esc(p.id)}" href="${esc(permalink(p.id))}">${esc(UI.share_pattern || "Share this pattern")}</a></div>`;
  }

  // Tell the map page which pattern is pinned, so its Show all button knows a selection exists.
  let lastPin = null;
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
    host.querySelectorAll(".ln-glow").forEach((n) => n.remove());
    host.querySelectorAll(".ln").forEach((g) => {
      const on = !!id && g.dataset.p === id;
      g.classList.toggle("on", on);
      // The soft glow is only ever visible on the active line, so it is made on demand
      // instead of shipping a third stroked path for every line in the ring.
      if (on && !g.querySelector(".ln-glow")) {
        const vis = g.querySelector(".ln-vis");
        if (vis) {
          const gl = document.createElementNS("http://www.w3.org/2000/svg", "path");
          gl.setAttribute("class", "ln-glow");
          gl.setAttribute("d", vis.getAttribute("d"));
          g.insertBefore(gl, g.querySelector(".ln-case"));
        }
      }
    });
    if (els.list) els.list.querySelectorAll(".ring-item").forEach((b) => b.classList.toggle("on", !!id && b.dataset.p === id));
    renderDetail();
  }

  // Taps come faster than frames. Record the choice at once, but rebuild the wheel at most once
  // per frame (and keep the URL update off the tap path), so a burst of taps cannot pile up
  // full SVG rebuilds and repaints on a phone.
  let frame = 0, urlTimer = 0;
  function scheduleRender() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); setTimeout(verify, 250); });
  }
  const MU = () => window.MAP_URL || null;
  function permalink(id) { const U = MU(); return U ? U.permalink(id) : "#" + id; }
  // The address bar follows the wheel: a pinned pattern shows its permalink, otherwise the book
  // shows as ?ring=. replaceState only; nothing reloads.
  function writeUrl() {
    try {
      const U = MU();
      if (state.pin && U) { history.replaceState(null, "", U.permalink(state.pin)); return; }
      const atRoot = !U || location.pathname === U.root;
      const sp = new URLSearchParams(atRoot ? location.search : "");
      sp.delete("pattern");
      sp.set("ring", BOOKS[state.sel].key || BOOKS[state.sel].abbr);
      history.replaceState(null, "", (U ? U.root : location.pathname) + "?" + sp.toString() + (atRoot ? location.hash : ""));
    } catch (e) { /* non-critical */ }
  }
  function scheduleUrl() { clearTimeout(urlTimer); urlTimer = setTimeout(writeUrl, 250); }
  function setPin(id) { state.pin = id; applyActive(); scheduleUrl(); }
  function select(i, keepPin) {
    state.sel = ((i % N) + N) % N;
    if (!keepPin) { state.pin = null; state.hover = null; emitPin(); }
    scheduleRender();
    scheduleUrl();
  }

  function bind() {
    if (els.sel) {
      els.sel.addEventListener("change", () => select(parseInt(els.sel.value, 10)));
    }
    if (els.prev) els.prev.addEventListener("click", () => select(state.sel - 1));
    if (els.next) els.next.addEventListener("click", () => select(state.sel + 1));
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
    host.addEventListener("click", () => { setTimeout(verify, 120); }, true);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { if (entries.some((en) => en.isIntersecting)) verify(); }).observe(host);
    }
    host.addEventListener("click", (e) => {
      const g = e.target.closest && e.target.closest(".ln");
      if (g) { setPin(state.pin === g.dataset.p ? null : g.dataset.p); return; }
      const s = e.target.closest && e.target.closest(".slice-g");
      if (s) { select(parseInt(s.dataset.b, 10)); return; }
      if (state.pin) setPin(null);
    });
    if (els.list) {
      els.list.addEventListener("click", (e) => {
        const b = e.target.closest && e.target.closest(".ring-item");
        if (!b) return;
        setPin(state.pin === b.dataset.p ? null : b.dataset.p);
      });
      els.list.addEventListener("pointerover", (e) => {
        if (e.pointerType === "touch") return;
        const b = e.target.closest && e.target.closest(".ring-item");
        const id = b ? b.dataset.p : null;
        if (id !== state.hover) { state.hover = id; applyActive(); }
      });
      els.list.addEventListener("pointerleave", () => { if (state.hover) { state.hover = null; applyActive(); } });
    }
    const bm = document.getElementById("ring-mode-match"), ba = document.getElementById("ring-mode-all");
    if (bm) bm.addEventListener("click", () => { state.mode = "match"; applyFilter(); });
    if (ba) ba.addEventListener("click", () => { state.mode = "all"; applyFilter(); });
    const chip = document.getElementById("ring-chip");
    if (chip) chip.addEventListener("click", (e) => {
      if (e.target.closest && e.target.closest("#ring-chip-clear")) {
        const r = document.getElementById("reset-view");
        if (r) r.click();
      }
    });
    // Show all on the map page: let go of the pinned line (the page has already cleaned the address).
    window.addEventListener("map:reset", () => { state.pin = null; state.hover = null; applyActive(); });
    window.addEventListener("map:filter", (e) => { FILTER = e.detail; applyFilter(); setTimeout(verify, 120); });
    // Coming back to the installed app (or a restored tab) is a good moment to make sure the
    // wheel is really there and drawn at the current width.
    const heal = () => {
      if (document.visibilityState === "hidden") return;
      if (host.clientWidth !== lastW) { lastW = host.clientWidth; render(); }
      else verify();
    };
    document.addEventListener("visibilitychange", heal);
    window.addEventListener("pageshow", heal);
    let t, lastW = host.clientWidth;
    window.addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(() => { if (host.clientWidth !== lastW) { lastW = host.clientWidth; render(); } }, 120);
    });
  }

  function init() {
    const sp = new URLSearchParams(location.search);
    const fromUrl = bookFromParam(sp.get("ring"));
    if (fromUrl !== null) state.sel = fromUrl;
    // ?pattern=<id> (from a pattern page): open the wheel with that pattern pinned, on the book
    // the pattern is joined to, and show its permalink in the address bar.
    const U = MU();
    const want = (U && U.initialPattern) || sp.get("pattern");
    let deep = false;
    if (want && PATTERNS[want]) {
      const edges = RING.edges.filter((e) => e.p === want);
      const here = fromUrl !== null && edges.find((e) => e.a.b === fromUrl || e.z.b === fromUrl);
      if (here) state.sel = fromUrl;
      else if (edges.length) state.sel = edges[0].a.b;
      state.pin = want;
      deep = true;
    }
    bind();
    render();
    if (deep) {
      writeUrl();
      setTimeout(() => {
        const sec = host.closest("section") || host;
        sec.scrollIntoView({ behavior: "auto", block: "start" });
      }, 120);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
