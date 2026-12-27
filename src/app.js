(function () {
  "use strict";

  const MAP = window.MAP;
  if (!MAP) return;
  // UI strings for this page's language (set at build time from i18n/*.json).
  const UI = MAP.ui || {};
  const fmt = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : "{" + k + "}"));

  // Address helpers shared with the Typewheel. root is this language's map folder
  // (/, /es/ or /da/, including a GitHub Pages subpath). A pattern address is not a
  // different site root: /pattern/<id>/ still belongs to the map that was loaded.
  function mapRootFromPath(path) {
    let p = path || location.pathname;
    p = p.replace(/index\.html$/, "");
    p = p.replace(/pattern\/[^/]+\/?$/, "");
    if (!p.endsWith("/")) p += "/";
    return p;
  }
  const ROOT_PATH = mapRootFromPath();
  const MAP_URL = window.MAP_URL = {
    root: ROOT_PATH,
    initialPattern: new URLSearchParams(location.search).get("pattern"),
    permalink: (id) => ROOT_PATH + "pattern/" + encodeURIComponent(id) + "/",
    hashUrl: (id) => {
      const sp = new URLSearchParams(location.pathname === ROOT_PATH ? location.search : "");
      sp.delete("pattern");
      const q = sp.toString();
      return ROOT_PATH + (q ? "?" + q : "") + "#" + id;
    },
  };

  // Inline Scripture links. A reference shown on the page (in the reader's language) becomes a
  // quiet link to the same passage on ESV.org (English) or BibleGateway (Spanish RVA, Danish
  // DN1933), the destinations the catalog's "See in Scripture" links already use. Links are
  // built from each pattern's English references (refEn in the boot data), split on ";" in step
  // with the displayed text, so localized book names never reach the Bible sites.
  const SCRIPTURE = MAP.scripture || null;
  const REF_BOOKS = SCRIPTURE ? SCRIPTURE.books.map(([a, n]) => [a.toLowerCase(), n]) : [];
  const REF_NUMS = /^\d+(?::\d+)?(?:\s*[-\u2013]\s*\d+(?::\d+)?)?(?:\s*,\s*\d+(?::\d+)?(?:\s*[-\u2013]\s*\d+)?)*(?=$|[\s(])/;
  const REF_CONT = /^\d+(?::\d+)?(?:\s*[-\u2013]\s*\d+(?::\d+)?)?(?:\s*,\s*\d+(?::\d+)?(?:\s*[-\u2013]\s*\d+)?)*$/;

  function refBook(seg) {
    const low = seg.toLowerCase();
    for (const [alias, name] of REF_BOOKS) {
      if (low.startsWith(alias) && !/[a-z]/.test(low.charAt(alias.length))) return { name: name, len: alias.length };
    }
    return null;
  }

  function scriptureHref(ref) {
    const enc = encodeURIComponent(ref).replace(/%20/g, "+");
    return SCRIPTURE.href.replace("{ref}", enc);
  }

  function refLink(shown, ref) {
    const aria = fmt(SCRIPTURE.aria || "{chapter}", { chapter: shown.trim() });
    return '<a class="ref-link" href="' + escapeXml(scriptureHref(ref)) + '" target="_blank" rel="noopener noreferrer"' +
      (aria ? ' aria-label="' + escapeXml(aria) + '"' : "") + ">" + escapeXml(shown) +
      '<span class="ref-ext" aria-hidden="true">\u2197</span></a>';
  }

  // HTML for a displayed reference string with each passage linked. en is the same
  // reference in English. Text that is not a reference (notes, "Inference") stays plain.
  function scriptureHtml(shown, en) {
    shown = String(shown == null ? "" : shown);
    if (!SCRIPTURE || !shown) return escapeXml(shown);
    en = String(en == null ? shown : en);
    const ds = shown.split(";"), es = en.split(";");
    if (ds.length !== es.length) return escapeXml(shown);
    let book = null;
    return ds.map((d, i) => {
      const e = es[i];
      const et = e.trim();
      if (!et) return escapeXml(d);
      let ref = null, cut = 0;
      const b = refBook(et);
      if (b) {
        const rest = et.slice(b.len);
        const m = REF_NUMS.exec(rest.trim());
        const gap = rest.length - rest.trim().length;
        if (m) { book = b.name; ref = b.name + " " + m[0]; cut = b.len + gap + m[0].length; }
        else if (!rest.trim()) { book = b.name; ref = b.name; cut = et.length; }
      } else if (book && REF_CONT.test(et)) {
        ref = book + " " + et; cut = et.length;
      }
      if (!ref) return escapeXml(d);
      ref = ref.replace(/\s*[\u2013-]\s*/g, "-").replace(/\s*,\s*/g, ", ");
      // Same passage in the displayed text: keep its leading spaces, link the reference
      // itself, and leave any trailing note outside the link.
      const dl = (d.match(/^\s*/) || [""])[0];
      const body = d.slice(dl.length);
      // The displayed text may name the book differently ("1 Mos", "Hechos"), so find the end
      // of the reference in the displayed text itself: right after its last chapter/verse numbers.
      let end;
      if (/\d/.test(et)) {
        const runs = body.match(/\d+(?::\d+)?(?:\s*[\u2013-]\s*\d+(?::\d+)?)?(?:\s*,\s*\d+(?::\d+)?(?:\s*[\u2013-]\s*\d+(?::\d+)?)?)*/g);
        const last = runs ? runs[runs.length - 1] : null;
        end = last ? body.lastIndexOf(last) + last.length : body.replace(/\s+$/, "").length;
      } else {
        end = body.replace(/\s+$/, "").length;
      }
      const tail = body.slice(end);
      if (tail && !/^[\s(]/.test(tail)) return escapeXml(d);
      return escapeXml(dl) + refLink(body.slice(0, end), ref) + escapeXml(body.slice(end));
    }).join(";");
  }
  window.SCRIPTURE_LINKS = { html: scriptureHtml, ready: !!SCRIPTURE };

  // A tap on a Scripture link opens Scripture only; it never also triggers the card or row.
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a.ref-link");
    if (a) e.stopPropagation();
  }, true);

  const CONF_CLASS = {
    explicit: "explicit",
    strong: "strong",
    suggestive: "suggestive",
  };

  const state = {
    query: "",
    mapSel: "overview",
    threadSel: "all",
    confSel: "all",
    diagMode: "overview", // overview timeline | patterns | fulfillment
    fulGroup: "book", // fulfillment grouping: book | theme
    selectedId: (location.hash || "").replace(/^#/, "") || "word-creation",
    clusterId: null,
    picked: false, // a pattern was opened by the reader (map node, catalog entry, link)
    ringPin: null, // pattern pinned in the Typewheel (set by radial.js)
    shown: 0,
  };

  // Patterns that belong to each overview (cluster) node, from the data (overviewClusters,
  // computed at build time from data/map.json), so later books need no edits here.
  const OVERVIEW_PATTERNS = MAP.overviewClusters || {};

  function clusterLabel(id) {
    const n = (MAP.overviewNodes || []).find((x) => x.id === id);
    return n ? n.label : id;
  }

  function applyCluster(id) {
    if (!OVERVIEW_PATTERNS[id] || !OVERVIEW_PATTERNS[id].length) return;
    state.clusterId = id;
    state.threadSel = "all";
    const threadSel = $("#thread-sel");
    if (threadSel) threadSel.value = "all";
    draw();
  }

  function syncThreadRows() {
    $$(".thread-row").forEach((btn) => {
      const on = btn.getAttribute("data-thread") === state.threadSel && state.threadSel !== "all";
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function searchBlob(p) {
    return [
      p.title, p.summary || "", p.otRefs, p.otNote || "", p.ntRefs, p.ntNote || "",
      p.confidenceNote || "", MAP.confidence[p.confidence].label, p.canon,
      p.mapLabel, (p.notes || []).join(" "), p.leadsToChrist || "",
      p.threads.map((id) => threadLabel(id)).join(" "),
    ].join(" ").toLowerCase();
  }

  function threadLabel(id) {
    const t = MAP.threads.find((x) => x.id === id);
    return t ? t.label : id;
  }

  // Line strength and line type live on the Typewheel pills. The catalog and the map
  // read the same object, so one control narrows every view.
  function linesDefault() {
    const L = window.MAP_LINES;
    if (!L) return true;
    const strAll = !L.str || Object.keys(L.str).every((k) => L.str[k] !== false);
    const kindAll = !L.kind || Object.keys(L.kind).every((k) => L.kind[k] !== false);
    return strAll && kindAll;
  }
  function lineAllowed(p) {
    const L = window.MAP_LINES;
    if (!L) return true;
    if (L.str && L.str[p.confidence] === false) return false;
    const kind = p.kind || "t";
    if (L.kind && L.kind[kind] === false) return false;
    return true;
  }

  function seedLinesFromUrl() {
    const sp = new URLSearchParams(location.search);
    const str = sp.get("str");
    const kind = sp.get("kind");
    if (str == null && kind == null) return;
    const baseStr = { explicit: true, strong: true, suggestive: true };
    const baseKind = { t: true, l: true };
    if (str != null) {
      const on = new Set(str.split(",").filter(Boolean));
      Object.keys(baseStr).forEach((k) => { baseStr[k] = on.has(k); });
    }
    if (kind != null) {
      const on = new Set(kind.split(",").filter(Boolean));
      Object.keys(baseKind).forEach((k) => { baseKind[k] = on.has(k); });
    }
    window.MAP_LINES = { str: baseStr, kind: baseKind };
  }

  function visiblePatterns() {
    const q = state.query.trim().toLowerCase();
    return MAP.patterns.filter((p) => {
      if (state.mapSel !== "overview" && p.era !== state.mapSel) return false;
      if (state.threadSel !== "all" && p.threads.indexOf(state.threadSel) === -1) return false;
      if (state.clusterId) {
        const allow = OVERVIEW_PATTERNS[state.clusterId];
        if (allow && allow.indexOf(p.id) === -1) return false;
      }
      if (!lineAllowed(p)) return false;
      if (q && searchBlob(p).indexOf(q) === -1) return false;
      return true;
    }).slice().sort((a, b) => a.order - b.order);
  }

  function showOverview() {
    return (
      state.mapSel === "overview" &&
      state.threadSel === "all" &&
      state.confSel === "all" &&
      state.query.trim() === "" &&
      !state.clusterId &&
      linesDefault()
    );
  }

  function wrapText(text, maxChars) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? line + " " + w : w;
      if (next.length > maxChars && line) {
        lines.push(line);
        line = w;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }

  function roundedRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    return `M${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x + rr} Q${x},${y + h} ${x},${y + h - rr} V${y + rr} Q${x},${y} ${x + rr},${y} Z`;
  }

  function mid(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  function layoutOverview(width) {
    const narrow = width < 640;
    const nodes = MAP.overviewNodes;
    const pos = {};
    let vbW, vbH;
    if (narrow) {
      vbW = Math.max(320, width);
      const x = vbW / 2;
      const top = 36;
      const gap = 108;
      nodes.forEach((n, i) => {
        pos[n.id] = { x: x, y: top + i * gap, w: Math.min(260, vbW - 48), h: 64 };
      });
      vbH = top + (nodes.length - 1) * gap + 50;
    } else {
      // Preferred spots for the current overview; unknown ids fall through
      // to a 3-column grid below, so later days cannot crash this layout.
      vbW = 900;
      const W = {
        "ov-word": [450, 50],
        "ov-sabbath": [200, 200],
        "ov-adam": [700, 200],
        "ov-gospel": [450, 350],
        "ov-covering": [160, 520],
        "ov-eden": [450, 520],
        "ov-enoch": [740, 520],
        "ov-noah": [450, 690],
        "ov-covenant": [450, 830],
        "ov-nations": [450, 970],
        "ov-call": [450, 1110],
        "ov-melchizedek": [450, 1250],
        "ov-abraham": [450, 1390],
      };
      const nw = 210, nh = 64;
      let maxY = 0;
      nodes.forEach((n) => {
        if (W[n.id]) {
          const [x, y] = W[n.id];
          pos[n.id] = { x, y, w: nw, h: nh };
          if (y > maxY) maxY = y;
        }
      });
      const extra = nodes.filter((n) => !pos[n.id]);
      const cols = [200, 450, 700];
      const rowH = 140;
      const baseY = maxY;
      extra.forEach((n, i) => {
        const y = baseY + rowH + Math.floor(i / 3) * rowH;
        pos[n.id] = { x: cols[i % 3], y, w: nw, h: nh };
        if (y > maxY) maxY = y;
      });
      if (!maxY) {
        nodes.forEach((n, i) => {
          const y = 50 + Math.floor(i / 3) * rowH;
          pos[n.id] = { x: cols[i % 3], y, w: nw, h: nh };
          if (y > maxY) maxY = y;
        });
      }
      vbH = maxY + 80;
    }
    return {
      kind: "overview",
      nodes: nodes.map((n) => ({ ...n, ...pos[n.id], conf: null })),
      edges: MAP.overviewEdges,
      vbW,
      vbH,
    };
  }

  function layoutPatterns(items, width) {
    const vbW = Math.max(320, width);
    const nodeW = Math.min(280, vbW - 48);
    const gap = 108;
    const top = 36;
    const x = vbW / 2;
    const nodes = items.map((p, i) => ({
      id: p.id,
      label: p.mapLabel,
      detail: p.ntRefs ? p.otShort + " → " + p.ntShort : p.otShort,
      conf: p.confidence,
      x,
      y: top + i * gap,
      w: nodeW,
      h: 64,
    }));
    const ids = new Set(items.map((p) => p.id));
    const edges = MAP.storyEdges
      .filter((e) => ids.has(e.from) && ids.has(e.to))
      .map((e) => ({ from: e.from, to: e.to, label: e.label, dashed: !!e.dashed }));
    return {
      kind: "patterns",
      nodes,
      edges,
      vbW,
      vbH: top + Math.max(items.length - 1, 0) * gap + 50,
    };
  }

  function layoutFulfillment(items, width) {
    const vbW = Math.max(340, width);
    const top = 28;
    const otW = Math.min(150, (vbW - 80) / 2);
    const ntW = otW;
    // Edge labels sit between the two cards when there is room; on a narrow screen they go in a
    // gap under the pair instead, so they never cover a card.
    const gapW = vbW * 0.44 - otW;
    const widest = items.reduce((m, p) => Math.max(m, p.ntRefs ? labelWidth(MAP.confidence[p.confidence].label) : 0), 0);
    const inline = gapW >= widest + 16;
    const rowH = inline ? 86 : 108;
    const nodes = [];
    const edges = [];
    items.forEach((p, i) => {
      const y = top + i * rowH;
      const otX = vbW * 0.28;
      const ntX = vbW * 0.72;
      nodes.push({
        id: p.id + "-ot",
        label: p.otShort,
        detail: p.mapLabel,
        conf: p.confidence,
        x: otX,
        y,
        w: otW,
        h: 58,
        patternId: p.id,
      });
      nodes.push({
        id: p.id + "-nt",
        label: p.ntShort,
        detail: p.ntRefs ? p.ntRefs : (p.ntNote || ""),
        conf: p.confidence,
        x: ntX,
        y,
        w: ntW,
        h: 58,
        kind: "terminal",
        patternId: p.id,
      });
      edges.push({
        from: p.id + "-ot",
        to: p.id + "-nt",
        label: p.ntRefs ? MAP.confidence[p.confidence].label : undefined,
        labelAt: inline ? undefined : { x: vbW / 2, y: y + 29 + 17 },
        dashed: p.confidence === "suggestive" || !p.ntRefs,
      });
    });
    return {
      kind: "fulfillment",
      nodes,
      edges,
      vbW,
      vbH: top + Math.max(items.length - 1, 0) * rowH + 48,
    };
  }

  // Rough width of an 11px italic edge label (checked against the real width after drawing).
  function labelWidth(s) { return String(s).length * 5.9 + 8; }

  function edgePath(a, b) {
    const x1 = a.x;
    const y1 = a.y + a.h / 2;
    const x2 = b.x;
    const y2 = b.y - b.h / 2;
    const sameCol = Math.abs(a.x - b.x) < 8;
    if (sameCol && b.y > a.y) {
      return `M${x1},${a.y + a.h / 2} L${x2},${b.y - b.h / 2}`;
    }
    // If roughly same row (fulfillment)
    if (Math.abs(a.y - b.y) < 8) {
      return `M${a.x + a.w / 2},${a.y} L${b.x - b.w / 2},${b.y}`;
    }
    const dy = Math.max(24, (y2 - y1) / 2);
    return `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
  }

  function renderDiagram(layout) {
    const { nodes, edges, vbW, vbH } = layout;
    const pos = {};
    nodes.forEach((n) => { pos[n.id] = n; });

    const edgeEls = edges.map((e) => {
      const a = pos[e.from];
      const b = pos[e.to];
      if (!a || !b) return "";
      const d = edgePath(a, b);
      const cls = "edge" + (e.dashed ? " dashed" : "");
      let label = "";
      if (e.label) {
        // The spot is settled after drawing (placeEdgeLabels), once the real text width is known.
        const fixed = e.labelAt ? ` data-fixed="1"` : "";
        const mx = e.labelAt ? e.labelAt.x : (a.x + b.x) / 2;
        const my = e.labelAt ? e.labelAt.y : (a.y + b.y) / 2;
        label = `<text class="edge-label" text-anchor="middle" x="${mx}" y="${my}"${fixed}>${escapeXml(e.label)}</text>`;
      }
      return `<path class="${cls}" d="${d}" />${label}`;
    }).join("");

    const nodeEls = nodes.map((n) => {
      const left = n.x - n.w / 2;
      const top = n.y - n.h / 2;
      const conf = n.conf || "";
      const selected = n.id === state.selectedId || n.patternId === state.selectedId;
      const cls = "node" + (selected ? " is-selected" : "");
      const lines = wrapText(n.label, n.w > 180 ? 22 : 16);
      const hasDetail = n.detail && n.detail !== n.label;
      const startY = hasDetail
        ? n.y - (lines.length === 1 ? 6 : 10)
        : n.y + 1;
      const text = lines.map((ln, i) =>
        `<text class="label" text-anchor="middle" x="${n.x}" y="${startY + i * 15}">${escapeXml(ln)}</text>`
      ).join("");
      const detail = hasDetail
        ? `<text class="detail" text-anchor="middle" x="${n.x}" y="${startY + lines.length * 15 + 2}">${escapeXml(truncate(n.detail, 32))}</text>`
        : "";
      let clickId = n.patternId || "";
      if (!clickId && n.id.startsWith("ov-")) clickId = OVERVIEW_PATTERNS[n.id] ? n.id : "";
      else if (!clickId) clickId = n.id;
      const tab = clickId ? `tabindex="0" role="button" data-id="${escapeXml(clickId)}"` : `data-id="${escapeXml(n.id)}"`;
      const dotClass = "node-dot" + (conf ? " " + conf : "");
      const dot = `<circle class="${dotClass}" cx="${left + 10}" cy="${top + 10}" r="3.2" />`;
      return `<g class="${cls}" ${tab}>
        <title>${escapeXml(hasDetail ? n.label + " — " + n.detail : n.label)}</title>
        <path class="node-shape" d="${roundedRect(left, top, n.w, n.h, 8)}" />
        ${dot}${text}${detail}
      </g>`;
    }).join("");

    return `<svg viewBox="0 0 ${vbW} ${vbH}" role="img" aria-label="${escapeXml(UI.map_aria || "Typology map")}">
      <g>${edgeEls}</g>
      <g>${nodeEls}</g>
    </svg>`;
  }

  // Put each edge label where it touches no card: try points along its line, middle first, and
  // keep the first spot whose box clears every card (with a little air) and stays inside the drawing.
  function placeEdgeLabels(svg, layout) {
    const vb = svg.viewBox.baseVal;
    const boxes = layout.nodes.map((n) => ({ l: n.x - n.w / 2 - 4, r: n.x + n.w / 2 + 4, t: n.y - n.h / 2 - 4, b: n.y + n.h / 2 + 4 }));
    const ts = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
    $$("text.edge-label", svg).forEach((label) => {
      if (label.getAttribute("data-fixed")) { label.setAttribute("y", String(parseFloat(label.getAttribute("y")) + 4)); return; }
      const path = label.previousElementSibling;
      if (!path || !path.getTotalLength) return;
      const w = label.getComputedTextLength() + 12;
      const h = 18;
      const len = path.getTotalLength();
      let best = null;
      for (const t of ts) {
        const pt = path.getPointAtLength(len * t);
        const box = { l: pt.x - w / 2, r: pt.x + w / 2, t: pt.y - h / 2, b: pt.y + h / 2 };
        const inside = box.l >= 2 && box.r <= vb.width - 2;
        const clear = !boxes.some((n) => box.l < n.r && box.r > n.l && box.t < n.b && box.b > n.t);
        if (inside && clear) { best = pt; break; }
        if (!best && t === 0.5) best = pt;
      }
      label.setAttribute("x", String(best.x));
      label.setAttribute("y", String(best.y + 4));
      // The next label keeps clear of this one.
      boxes.push({ l: best.x - w / 2, r: best.x + w / 2, t: best.y - h / 2, b: best.y + h / 2 });
    });
  }

  function escapeXml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function truncate(s, n) {
    s = String(s);
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }

  let diagramArmed = false;

  function linkedRef(shown, en) {
    if (window.SCRIPTURE_LINKS && window.SCRIPTURE_LINKS.ready) {
      return window.SCRIPTURE_LINKS.html(shown || "", en || shown || "");
    }
    return escapeXml(shown || "");
  }

  function patternBodyHtml(p, withTitle) {
    const L = MAP.labels || {};
    const conf = MAP.confidence[p.confidence] || { label: p.confidence };
    const badge = '<span class="badge badge-' + escapeXml(p.confidence) + '">' + escapeXml(conf.label) + "</span>";
    const threadNames = (p.threads || []).map(threadLabel).join("; ");
    const era = (MAP.eras && MAP.eras[p.era]) || p.era || "";
    const en = p.refEn || [];
    const ntShown = p.ntRefs || L.p_no_nt || "";
    const ntHtml = p.ntRefs ? linkedRef(p.ntRefs, en[1]) : escapeXml(ntShown);
    let leads = "";
    if (p.leadsToChrist) {
      leads = '<div class="leads"><h4 class="leads-h">' + escapeXml(L.p_leads || "") + "</h4><p>" +
        escapeXml(p.leadsToChrist) + "</p></div>";
    }
    const quotes = (p.quotes || []).map((q) =>
      '<blockquote class="quote">' + escapeXml(q.text || "") + "<cite>" + escapeXml(q.cite || "") + "</cite></blockquote>"
    ).join("");
    const notes = p.notes && p.notes.length ? '<p class="notes">' + escapeXml(p.notes.join(" ")) + "</p>" : "";
    const row = (lab, val) => '<div class="prop-label">' + escapeXml(lab) + '</div><div class="prop-val">' + val + "</div>";
    const head = withTitle
      ? '<div class="ring-study-h"><h3>' + escapeXml(p.title || "") + "</h3>" + badge + "</div>"
      : "";
    return head + '<p class="summary">' + escapeXml(p.summary || "") + "</p>" + leads + '<div class="props">' +
      (withTitle ? "" : row(L.p_confidence || "", badge)) +
      row(L.p_why || "", escapeXml(p.confidenceNote || "")) +
      row(L.p_ot || "", linkedRef(p.otRefs || "", en[0])) +
      row(L.p_ot_note || "", escapeXml(p.otNote || "")) +
      row(L.p_nt || "", ntHtml) +
      row(L.p_nt_note || "", escapeXml(p.ntNote || "")) +
      row(L.p_threads || "", escapeXml(threadNames)) +
      row(L.p_canon || "", escapeXml(p.canon || "")) +
      row(L.p_era || "", escapeXml(era)) +
      "</div>" + quotes + notes +
      '<p class="pattern-share"><a href="pattern/' + encodeURIComponent(p.id) + '/" data-pl="' + escapeXml(p.id) + '">' +
      escapeXml(L.share_pattern || UI.share_pattern || "") + "</a></p>";
  }

  function fillPattern(el) {
    if (!el || el.dataset.filled === "1") return;
    const p = (typeof PATTERNS_BY_ID !== "undefined" && PATTERNS_BY_ID[el.id]) || MAP.patterns.find((x) => x.id === el.id);
    if (!p || p.summary == null) {
      if (window.DETAIL_ERROR && !el.querySelector(".pattern-body")) {
        const d = document.createElement("div");
        d.className = "pattern-body";
        d.innerHTML = '<p class="summary">' + escapeXml(UI.detail_error || "") + "</p>";
        el.appendChild(d);
      }
      return;
    }
    const body = document.createElement("div");
    body.className = "pattern-body";
    body.innerHTML = patternBodyHtml(p);
    el.appendChild(body);
    el.dataset.filled = "1";
  }

  let detailPromise = null;
  function loadDetails() {
    if (window.DETAIL_READY) return Promise.resolve();
    if (detailPromise) return detailPromise;
    const root = window.SITE_ROOT || "/";
    const url = new URL(MAP.detailUrl || ("generated/detail-" + (MAP.lang || "en") + ".json"), location.origin + root).href;
    detailPromise = fetch(url)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => {
        MAP.patterns.forEach((p) => {
          const d = data[p.id];
          if (d) Object.assign(p, d);
        });
        window.DETAIL_READY = true;
        document.querySelectorAll(".pattern[open]").forEach(fillPattern);
        window.dispatchEvent(new Event("details:ready"));
      })
      .catch(() => {
        detailPromise = null;
        window.DETAIL_ERROR = true;
        document.querySelectorAll(".pattern[open]").forEach(fillPattern);
      });
    return detailPromise;
  }

  function applyCatalogFilter(items) {
    const ids = new Set(items.map((p) => p.id));
    let shown = 0;
    $$(".pattern").forEach((el) => {
      const on = ids.has(el.id);
      el.hidden = !on;
      if (on) shown += 1;
    });
    $$(".canon-group").forEach((g) => {
      const any = $$( ".pattern", g).some((p) => !p.hidden);
      g.hidden = !any;
    });
    const count = $("#catalog-count");
    if (count) {
      const total = MAP.patterns.length;
      count.textContent = shown === total
        ? fmt(total === 1 ? UI.count_one : UI.count_other, { n: total })
        : fmt(UI.count_some, { shown: shown, total: total });
    }
    const empty = $("#catalog-empty");
    if (empty) empty.hidden = shown !== 0;
  }

  function openPattern(id, scroll) {
    const p = MAP.patterns.find((x) => x.id === id);
    if (!p) return;
    state.selectedId = id;
    state.picked = true;
    if (location.hash !== "#" + id || location.pathname !== ROOT_PATH) {
      history.replaceState(null, "", MAP_URL.hashUrl(id));
    }
    $$(".pattern").forEach((el) => {
      if (el.id === id) el.open = true;
      else if (scroll) el.open = false;
    });
    const opened = document.getElementById(id);
    if (opened) {
      if (p.summary == null) loadDetails().then(() => fillPattern(opened));
      else fillPattern(opened);
    }
    if (scroll && opened) opened.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    draw();
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // ---- Map: epoch timeline, thread highways, Shadow -> Substance ------------------------------
  const BOOKS = (MAP.radial && MAP.radial.books) || [];
  const PATTERNS_BY_ID = {};
  MAP.patterns.forEach((p) => { PATTERNS_BY_ID[p.id] = p; });
  const CONFS = ["explicit", "strong", "suggestive"];

  function bookName(i) { return BOOKS[i] ? BOOKS[i].name : ""; }
  function bookAbbr(i) { return BOOKS[i] ? (BOOKS[i].ref || BOOKS[i].abbr) : ""; }
  function countText(n) { return fmt(n === 1 ? UI.count_one : UI.count_other, { n: n }); }
  function clusterPatterns(id) {
    return (OVERVIEW_PATTERNS[id] || []).map((pid) => PATTERNS_BY_ID[pid]).filter(Boolean);
  }

  // Chapter range shown on an era card: the node's own reference when its detail opens with one
  // (already localized, e.g. "Lev 1–4"), otherwise the span of its patterns' chapters.
  function eraRange(n) {
    const first = String(n.detail || "").split(";")[0].trim();
    if (/^[^\d:;,]+\s\d+(?::\d+(?:[–-]\d+)?)?(?:[–-]\d+)?$/.test(first) && first.length <= 24) {
      return first.replace(/:\d+(?:[–-]\d+)?$/, "");
    }
    if (n.book == null || !n.ch) return "";
    const [a, b] = n.ch;
    return bookAbbr(n.book) + " " + (a === b ? a : a + "\u2013" + b);
  }

  // The era's chapter range as a Scripture link (e.g. "Gen 1-3"), using the node's book and the
  // chapters the card shows.
  function eraRangeHtml(n, range) {
    if (!SCRIPTURE || n.book == null || !MAP.booksEn || !MAP.booksEn[n.book]) return escapeXml(range);
    const m = /(\d+)(?:\s*[\u2013-]\s*(\d+))?\s*$/.exec(range);
    if (!m) return escapeXml(range);
    const ref = MAP.booksEn[n.book] + " " + m[1] + (m[2] && m[2] !== m[1] ? "-" + m[2] : "");
    return refLink(range, ref);
  }

  function bookRangeHtml(b) {
    const bk = BOOKS[b];
    if (!SCRIPTURE || !bk || !MAP.booksEn || !MAP.booksEn[b] || b < 0) return "";
    const n = bk.ch || 1;
    const shown = bookAbbr(b) + " " + (n === 1 ? "1" : "1\u2013" + n);
    const ref = MAP.booksEn[b] + " " + (n === 1 ? "1" : "1-" + n);
    return '<span class="book-band-read">' + refLink(shown, ref) + "</span>";
  }

  function confCounts(ps) {
    const c = { explicit: 0, strong: 0, suggestive: 0 };
    ps.forEach((p) => { if (c[p.confidence] != null) c[p.confidence] += 1; });
    return c;
  }

  function confBar(ps) {
    const c = confCounts(ps);
    const total = ps.length || 1;
    const label = CONFS.map((k) => c[k] + " " + MAP.confidence[k].short).join(", ");
    return '<span class="conf-bar" role="img" aria-label="' + escapeXml(label) + '" title="' + escapeXml(label) + '">' +
      CONFS.map((k) => (c[k] ? '<i class="' + k + '" style="flex:' + c[k] + ' 0 0"></i>' : "")).join("") +
      (ps.length ? "" : '<i class="none" style="flex:1"></i>') + "</span>";
  }

  // The timeline is the Map's default view: whole overview, no cluster, search or confidence
  // filter, and the Overview mode chosen. A theme thread keeps the timeline and lights a highway.
  function timelineShown() {
    return (
      state.diagMode === "overview" &&
      state.mapSel === "overview" &&
      !state.clusterId &&
      state.confSel === "all" &&
      linesDefault() &&
      state.query.trim() === ""
    );
  }

  function bookSlug(i) {
    return "map-book-" + String((MAP.booksEn && MAP.booksEn[i]) || i).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  }

  // Book bands in canonical order, each with its era nodes in overview order.
  function timelineBands() {
    const bands = [];
    const byBook = {};
    (MAP.overviewNodes || []).forEach((n) => {
      const b = n.book == null ? -1 : n.book;
      if (!byBook[b]) { byBook[b] = { book: b, nodes: [] }; bands.push(byBook[b]); }
      byBook[b].nodes.push(n);
    });
    return bands;
  }

  function eraCard(n, thread) {
    const ps = clusterPatterns(n.id);
    const range = eraRange(n);
    const inThread = thread ? ps.filter((p) => p.threads.indexOf(thread) !== -1).length : 0;
    const match = !thread || inThread > 0;
    const cls = "era-card" + (thread ? (match ? " is-match" : " is-dim") : "") +
      (state.clusterId === n.id ? " is-selected" : "");
    const badge = thread && inThread
      ? '<span class="era-badge">' + escapeXml(fmt(UI.tl_in_thread || "{n} in {thread}", { n: inThread, thread: threadLabel(thread) })) + "</span>"
      : "";
    const rangeHtml = range ? eraRangeHtml(n, range) : "";
    const meta = [rangeHtml, escapeXml(countText(ps.length))].filter(Boolean).join(" \u00b7 ");
    // The card is a div holding a real button (the title) and, when there is one, a Scripture
    // link, so no link sits inside a button. A tap anywhere on the card still opens the era.
    return '<div class="' + cls + '" data-era="' + escapeXml(n.id) + '">' +
      '<button type="button" class="era-open"><span class="era-title">' + escapeXml(n.label) + "</span></button>" +
      '<span class="era-meta">' + meta + "</span>" +
      confBar(ps) + badge + "</div>";
  }

  function renderTimeline(wrap) {
    const thread = state.threadSel !== "all" ? state.threadSel : null;
    const bands = timelineBands();
    const jump = bands.length > 1
      ? '<nav class="book-jump" aria-label="' + escapeXml(UI.tl_jump || "Jump to a book") + '"><span class="book-jump-label">' +
        escapeXml(UI.tl_jump || "Jump to a book") + "</span>" +
        bands.map((bd, i) => (i ? '<span class="book-jump-sep" aria-hidden="true">\u00b7</span>' : "") +
          '<button type="button" class="book-jump-btn" data-jump="' + bookSlug(bd.book) + '">' + escapeXml(bookName(bd.book)) + "</button>").join("") +
        "</nav>"
      : "";
    const chips = '<div class="highway-bar" role="group" aria-label="' + escapeXml(UI.tl_highway || "Thread highway") + '">' +
      '<span class="highway-label">' + escapeXml(UI.tl_highway || "Thread highway") + "</span>" +
      '<button type="button" class="chip chip-all" data-highway="all" aria-pressed="' + String(!thread) + '">' + escapeXml(UI.tl_all || "All") + "</button>" +
      MAP.threads.map((t) => '<button type="button" class="chip" data-highway="' + escapeXml(t.id) + '" aria-pressed="' + String(thread === t.id) + '">' +
        escapeXml(t.label) + "</button>").join("") + "</div>";
    const body = bands.map((bd) => {
      const ps = bd.nodes.flatMap((n) => clusterPatterns(n.id));
      const hit = thread ? ps.filter((p) => p.threads.indexOf(thread) !== -1).length : 0;
      const meta = countText(ps.length) + (thread ? " \u00b7 " + fmt(UI.tl_in_thread || "{n} in {thread}", { n: hit, thread: threadLabel(thread) }) : "");
      return '<section class="book-band' + (thread && !hit ? " is-dim" : "") + '" id="' + bookSlug(bd.book) + '" aria-labelledby="' + bookSlug(bd.book) + '-h">' +
        '<header class="book-band-h"><h3 id="' + bookSlug(bd.book) + '-h">' + escapeXml(bookName(bd.book) || UI.overview || "") + "</h3>" +
        '<span class="book-band-meta">' + escapeXml(meta) + bookRangeHtml(bd.book) + "</span></header>" +
        '<div class="snake">' + bd.nodes.map((n) => eraCard(n, thread)).join("") + "</div></section>";
    }).join("");
    wrap.innerHTML = '<div class="timeline' + (thread ? " has-highway" : "") + '">' + jump + chips +
      '<div class="timeline-body"><svg class="highway" aria-hidden="true" focusable="false"></svg>' +
      '<svg class="flow" aria-hidden="true" focusable="false"></svg>' + body + "</div></div>";
    placeSnake(wrap);
    drawTimelineLines(wrap);
  }

  // Snake (boustrophedon) rows inside each book band: odd rows run right to left, so the
  // arrow to the next era is always a short step sideways or straight down.
  function placeSnake(wrap) {
    const body = $(".timeline-body", wrap);
    if (!body) return;
    const w = body.clientWidth;
    const cols = w >= 860 ? 3 : w >= 560 ? 2 : 1;
    $$(".snake", body).forEach((sn) => {
      sn.style.setProperty("--cols", String(cols));
      $$(".era-card", sn).forEach((card, i) => {
        const row = Math.floor(i / cols);
        let col = i % cols;
        if (cols > 1 && row % 2 === 1) col = cols - 1 - col;
        card.style.gridColumn = String(col + 1);
        card.style.gridRow = String(row + 1);
      });
    });
  }

  // Connector arrows between consecutive eras, and the golden highway through the eras that
  // carry the active thread. Both are measured from the rendered cards, so they follow any
  // layout (snake on wide screens, single column on narrow ones) and any future book.
  function drawTimelineLines(wrap) {
    const tl = $(".timeline", wrap);
    if (!tl) return;
    const body = $(".timeline-body", tl);
    const flow = $("svg.flow", body);
    const high = $("svg.highway", body);
    const base = body.getBoundingClientRect();
    const cards = $$(".era-card", body);
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left - base.left, r: r.right - base.left, t: r.top - base.top, b: r.bottom - base.top,
        cx: (r.left + r.right) / 2 - base.left, cy: (r.top + r.bottom) / 2 - base.top };
    };
    const W = body.clientWidth, H = body.clientHeight;
    [flow, high].forEach((s) => { s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("width", W); s.setAttribute("height", H); });
    const boxes = cards.map(box);
    const bands = $$(".book-band", body).map((el) => {
      const r = el.getBoundingClientRect();
      const hd = $(".book-band-h", el).getBoundingClientRect();
      return { t: r.top - base.top, b: r.bottom - base.top, headB: hd.bottom - base.top };
    });

    // Rows of cards (cards on one visual row share a centre line), top to bottom.
    const rows = [];
    boxes.forEach((bx, i) => {
      const row = rows.find((rw) => Math.abs(rw.cy - bx.cy) < 6);
      if (row) row.cards.push(i); else rows.push({ cy: bx.cy, cards: [i] });
    });
    rows.sort((a, b) => a.cy - b.cy);
    const rowOf = {};
    rows.forEach((rw, ri) => {
      rw.t = Math.min(...rw.cards.map((i) => boxes[i].t));
      rw.b = Math.max(...rw.cards.map((i) => boxes[i].b));
      rw.cards.forEach((i) => { rowOf[i] = ri; });
    });
    // Horizontal lane in the gap under a row: midway to whatever comes next below it
    // (the next row, or the next book heading), so lines never run through a heading.
    const laneBelow = (ri) => {
      const rw = rows[ri];
      let next = ri + 1 < rows.length ? rows[ri + 1].t : H;
      bands.forEach((bd) => { if (bd.t > rw.b + 1 && bd.t < next) next = bd.t; });
      return (rw.b + next) / 2;
    };
    const laneAbove = (ri) => {
      const rw = rows[ri];
      let prev = ri > 0 ? rows[ri - 1].b : 0;
      bands.forEach((bd) => { if (bd.headB < rw.t - 1 && bd.headB > prev) prev = bd.headB; });
      return (prev + rw.t) / 2;
    };
    // A vertical channel beside a card: the middle of the gap to its neighbour on that side,
    // or just outside the card at the edge of the grid.
    const channel = (i, side) => {
      const bx = boxes[i];
      const mates = rows[rowOf[i]].cards.map((j) => boxes[j]);
      if (side === "left") {
        const lefts = mates.filter((m) => m.r <= bx.l + 1).map((m) => m.r);
        return lefts.length ? (Math.max(...lefts) + bx.l) / 2 : Math.max(3, bx.l - 12);
      }
      const rights = mates.filter((m) => m.l >= bx.r - 1).map((m) => m.l);
      return rights.length ? (bx.r + Math.min(...rights)) / 2 : Math.min(W - 3, bx.r + 12);
    };
    const between = (a, b, x) => x > Math.min(a, b) && x < Math.max(a, b);

    const link = (a, b) => {
      const sameRow = Math.abs(a.cy - b.cy) < 6;
      if (sameRow) {
        if (b.l >= a.r) return { d: "M" + a.r + "," + a.cy + " L" + (b.l - 7) + "," + b.cy, tip: [b.l - 1, b.cy, 0] };
        return { d: "M" + a.l + "," + a.cy + " L" + (b.r + 7) + "," + b.cy, tip: [b.r + 1, b.cy, 180] };
      }
      if (Math.abs(a.cx - b.cx) < 6) return { d: "M" + a.cx + "," + a.b + " L" + b.cx + "," + (b.t - 7), tip: [b.cx, b.t - 1, 90] };
      const my = (a.b + b.t) / 2;
      return { d: "M" + a.cx + "," + a.b + " C" + a.cx + "," + my + " " + b.cx + "," + my + " " + b.cx + "," + (b.t - 7), tip: [b.cx, b.t - 1, 90] };
    };
    const arrow = (x, y, deg) => '<path class="flow-tip" d="M-7,-4.5 L0,0 L-7,4.5 Z" transform="translate(' + x + "," + y + ") rotate(" + deg + ')"/>';

    let f = "";
    for (let i = 1; i < cards.length; i++) {
      const L = link(boxes[i - 1], boxes[i]);
      f += '<path class="flow-line" d="' + L.d + '"/>' + arrow(L.tip[0], L.tip[1], L.tip[2]);
    }
    flow.innerHTML = f;

    // Highway: an orthogonal gold path that runs only through the gaps between cards and
    // visits every era of the thread in canonical order. Each era is left and entered through
    // ports chosen from its neighbours in the thread: along the row it uses the side that faces
    // the neighbouring era (right to left on reversed snake rows, left to right otherwise);
    // down to a later row it leaves through the bottom and arrives through the top.
    const orth = (pts) => {
      const out = [];
      pts.forEach((p) => {
        const q = out[out.length - 1];
        if (q && Math.abs(q[0] - p[0]) < 0.5 && Math.abs(q[1] - p[1]) < 0.5) return;
        out.push(p);
      });
      // drop collinear middle points, but keep a reversal (where the line touches a card and
      // turns back), so an era is never cut off by shortcutting past its port
      const slim = out.filter((p, i) => {
        if (i === 0 || i === out.length - 1) return true;
        const a = out[i - 1], b = out[i + 1];
        if (Math.abs(a[0] - p[0]) < 0.5 && Math.abs(b[0] - p[0]) < 0.5) return (p[1] - a[1]) * (b[1] - p[1]) < 0;
        if (Math.abs(a[1] - p[1]) < 0.5 && Math.abs(b[1] - p[1]) < 0.5) return (p[0] - a[0]) * (b[0] - p[0]) < 0;
        return true;
      });
      return slim;
    };
    const rounded = (pts) => {
      const p = orth(pts);
      if (p.length < 2) return "";
      let d = "M" + p[0][0] + "," + p[0][1];
      for (let i = 1; i < p.length - 1; i++) {
        const a = p[i - 1], c = p[i], b = p[i + 1];
        // a reversal (the line reaches a port and turns back) is drawn right up to the port
        const reversal = (Math.abs(a[0] - c[0]) < 0.5 && Math.abs(b[0] - c[0]) < 0.5 && (c[1] - a[1]) * (b[1] - c[1]) < 0) ||
          (Math.abs(a[1] - c[1]) < 0.5 && Math.abs(b[1] - c[1]) < 0.5 && (c[0] - a[0]) * (b[0] - c[0]) < 0);
        if (reversal) { d += " L" + c[0] + "," + c[1]; continue; }
        const r1 = Math.min(10, Math.hypot(c[0] - a[0], c[1] - a[1]) / 2);
        const r2 = Math.min(10, Math.hypot(b[0] - c[0], b[1] - c[1]) / 2);
        const u1 = [c[0] - Math.sign(c[0] - a[0]) * r1, c[1] - Math.sign(c[1] - a[1]) * r1];
        const u2 = [c[0] + Math.sign(b[0] - c[0]) * r2, c[1] + Math.sign(b[1] - c[1]) * r2];
        d += " L" + u1[0] + "," + u1[1] + " Q" + c[0] + "," + c[1] + " " + u2[0] + "," + u2[1];
      }
      d += " L" + p[p.length - 1][0] + "," + p[p.length - 1][1];
      return d;
    };

    const thread = state.threadSel !== "all" ? state.threadSel : null;
    let h = "";
    if (thread) {
      const hits = cards.map((c, i) => i).filter((i) => cards[i].classList.contains("is-match"));
      const pts = [];
      const stops = [];
      // Two eras on one row with another card between them are joined underneath the row.
      const blockedBetween = (j, i) => {
        const a = boxes[j], b = boxes[i];
        return rows[rowOf[j]].cards.some((m) => m !== i && m !== j &&
          boxes[m].l < Math.max(a.r, b.r) && boxes[m].r > Math.min(a.l, b.l) && between(a.cx, b.cx, boxes[m].cx));
      };
      // Port of era k (index in hits) on the side of its neighbour n (index in hits), or null.
      const portFor = (k, n) => {
        if (n < 0 || n >= hits.length) return null;
        const i = hits[k], j = hits[n], b = boxes[i], o = boxes[j];
        if (rowOf[i] === rowOf[j]) {
          if (blockedBetween(i, j)) return [b.cx, b.b, "bottom"];
          return o.cx > b.cx ? [b.r, b.cy, "right"] : [b.l, b.cy, "left"];
        }
        return rowOf[j] > rowOf[i] ? [b.cx, b.b, "bottom"] : [b.cx, b.t, "top"];
      };
      // A vertical channel that is clear of every card between y0 and y1 (below the lane under
      // the row of a and above the lane over the row of b), preferring one near both eras.
      const clearChannel = (y0, y1, a, b) => {
        const xs = [];
        const inSpan = boxes.filter((bx) => bx.b > y0 && bx.t < y1);
        const edges = [...new Set(inSpan.map((bx) => Math.round(bx.l)))].sort((p, q) => p - q);
        edges.forEach((l) => {
          const lefts = inSpan.filter((bx) => bx.r <= l + 1).map((bx) => bx.r);
          xs.push(lefts.length ? (Math.max(...lefts) + l) / 2 : Math.max(3, l - 12));
        });
        const rights = inSpan.map((bx) => bx.r);
        if (rights.length) xs.push(Math.min(W - 3, Math.max(...rights) + 12));
        const clear = xs.filter((x) => !inSpan.some((bx) => x > bx.l - 2 && x < bx.r + 2));
        const pool = clear.length ? clear : [Math.max(3, Math.min(...boxes.map((bx) => bx.l)) - 12)];
        pool.sort((p, q) => (Math.abs(p - a.cx) + Math.abs(p - b.cx)) - (Math.abs(q - a.cx) + Math.abs(q - b.cx)));
        return pool[0];
      };
      hits.forEach((i, k) => {
        const b = boxes[i];
        const entry = portFor(k, k - 1), exit = portFor(k, k + 1);
        if (k > 0) {
          const j = hits[k - 1], a = boxes[j];
          const ra = rowOf[j], rb = rowOf[i];
          const out = portFor(k - 1, k);
          if (k === 1) pts.push([out[0], out[1]]);
          if (ra === rb) {
            if (out[2] !== "bottom") {
              pts.push([entry[0], entry[1]]);
            } else {
              const lane = laneBelow(ra);
              pts.push([out[0], out[1]], [a.cx, lane], [b.cx, lane], [entry[0], entry[1]]);
            }
          } else {
            const lane = laneBelow(ra);
            pts.push([a.cx, a.b], [a.cx, lane]);
            if (rb === ra + 1) {
              pts.push([b.cx, lane]);
            } else {
              const top = laneAbove(rb);
              const gx = clearChannel(lane, top, a, b);
              pts.push([gx, lane], [gx, top], [b.cx, top]);
            }
            pts.push([b.cx, b.t]);
          }
          stops.push([out[0], out[1]], [entry[0], entry[1]]);
        }
        // Passing through this era from its entry port to its exit port (hidden behind the card).
        if (entry && exit && (Math.abs(entry[0] - exit[0]) > 0.5 || Math.abs(entry[1] - exit[1]) > 0.5)) {
          pts.push([entry[0], entry[1]], [exit[0], exit[1]]);
        } else if (entry && exit) {
          pts.push([entry[0], entry[1]]);
        }
      });
      if (hits.length === 1) {
        const b = boxes[hits[0]];
        stops.push([b.cx, b.b]);
      }
      const d = rounded(pts);
      h = (d ? '<path class="highway-glow" d="' + d + '"/><path class="highway-line" d="' + d + '"/>' : "") +
        stops.map((p) => '<circle class="highway-stop" cx="' + p[0] + '" cy="' + p[1] + '" r="4"/>').join("");
    }
    high.innerHTML = h;
  }

  // ---- Shadow -> Substance ----------------------------------------------------------------
  function fulChip(p) {
    const sel = selectionId() === p.id && hasSelection();
    const conf = MAP.confidence[p.confidence] ? MAP.confidence[p.confidence].short : "";
    return '<button type="button" class="shadow-chip ' + escapeXml(p.confidence) + (sel ? " is-selected" : "") + '" data-id="' + escapeXml(p.id) + '"' +
      ' aria-pressed="' + String(!!sel) + '" title="' + escapeXml(p.title + (conf ? " \u2014 " + conf : "")) + '">' +
      '<i class="chip-dot" aria-hidden="true"></i><span class="shadow-ot">' + escapeXml(p.otShort) + "</span>" +
      '<span class="shadow-name">' + escapeXml(p.mapLabel || p.title) + "</span></button>";
  }

  function shadowWord(n) { return fmt(n === 1 ? (UI.ful_shadow_one || "{n} shadow") : (UI.ful_shadow_other || "{n} shadows"), { n: n }); }

  function renderFulfillment(wrap, items) {
    const byTheme = state.fulGroup === "theme";
    const groups = [];
    const index = {};
    const add = (key, label, sub, p) => {
      if (!index[key]) { index[key] = { key: key, label: label, sub: sub, items: [] }; groups.push(index[key]); }
      if (index[key].items.indexOf(p) === -1) index[key].items.push(p);
    };
    if (byTheme) {
      MAP.threads.forEach((t) => {
        items.forEach((p) => { if (p.threads.indexOf(t.id) !== -1) add("t-" + t.id, t.label, "", p); });
      });
    } else {
      const NONE = "none";
      items.forEach((p) => {
        const bs = p.ntBooks || [];
        if (!bs.length) { add(NONE, UI.ful_no_nt || "No New Testament citation yet", "", p); return; }
        bs.forEach((b) => add("b-" + b, bookName(b), BOOKS[b] && BOOKS[b].t === "OT" ? (UI.ful_ot_cited || "") : "", p));
      });
      // New Testament books first, in canonical order; Old Testament books cited alongside
      // New Testament passages follow Revelation in a separate trailing group; then patterns
      // with no New Testament citation yet.
      const rank = (g) => {
        if (g.key === NONE) return 2;
        const b = BOOKS[Number(g.key.slice(2))];
        return b && b.t === "OT" ? 1 : 0;
      };
      groups.sort((a, b) => rank(a) - rank(b) || Number(a.key.slice(2)) - Number(b.key.slice(2)));
      groups.forEach((g) => { g.otCited = rank(g) === 1; });
    }
    const toggle = '<div class="ful-bar"><div class="seg ful-group" role="group" aria-label="' + escapeXml(UI.ful_group_label || "Group by") + '">' +
      '<button type="button" data-group="book" aria-pressed="' + String(!byTheme) + '">' + escapeXml(UI.ful_by_book || "By New Testament book") + "</button>" +
      '<button type="button" data-group="theme" aria-pressed="' + String(byTheme) + '">' + escapeXml(UI.ful_by_theme || "By theme of Christ") + "</button>" +
      "</div></div>";
    const otLabel = UI.ful_ot_group || "Old Testament cross-references cited alongside the New Testament";
    const firstOt = !byTheme && groups.findIndex((g) => g.otCited);
    const jump = '<nav class="ful-jump" aria-label="' + escapeXml(UI.tl_jump || "Jump to") + '">' +
      groups.map((g, i) => (i === firstOt && firstOt > 0 ? '<span class="ful-ot-divider" role="presentation">' + escapeXml(otLabel) + "</span>" : "") +
        '<button type="button" class="book-jump-btn" data-jump="ful-' + escapeXml(g.key) + '">' + escapeXml(g.label) +
        ' <span class="ful-jump-n">' + g.items.length + "</span></button>").join("") + "</nav>";
    const html = groups.map((g, i) => {
      const otBooks = [];
      g.items.forEach((p) => { if (p.book != null && otBooks.indexOf(p.book) === -1) otBooks.push(p.book); });
      otBooks.sort((a, b) => a - b);
      const from = otBooks.map(bookName).join(", ");
      const divider = (i === firstOt && firstOt > 0) ? '<h3 class="ful-ot-heading">' + escapeXml(otLabel) + "</h3>" : "";
      return divider + '<section class="ful-group-card' + (g.otCited ? " is-ot-cited" : "") + '" id="ful-' + escapeXml(g.key) + '" aria-labelledby="ful-' + escapeXml(g.key) + '-h">' +
        '<div class="ful-shadows"><p class="ful-side-label">' + escapeXml(UI.ful_shadows || "Old Testament shadows") +
        (from ? ' \u00b7 ' + escapeXml(from) : "") + '</p><div class="shadow-list">' + g.items.map(fulChip).join("") + "</div></div>" +
        '<div class="ful-arrow" aria-hidden="true"><svg viewBox="0 0 40 24"><path d="M2,12 H32 M25,5 L33,12 L25,19"/></svg></div>' +
        '<div class="ful-target"><h3 id="ful-' + escapeXml(g.key) + '-h">' + escapeXml(g.label) + "</h3>" +
        '<p class="ful-count">' + escapeXml(shadowWord(g.items.length)) + (g.sub ? ' \u00b7 ' + escapeXml(g.sub) : "") + "</p></div></section>";
    }).join("");
    wrap.innerHTML = '<div class="fulfillment">' + toggle + jump + '<div class="ful-groups">' + html + "</div></div>";
  }

  function scrollMapIntoView() {
    const sec = $("#the-map");
    if (sec) sec.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  }

  function bindMapViews(wrap) {
    $$(".era-card[data-era]", wrap).forEach((b) => b.addEventListener("click", () => {
      const id = b.getAttribute("data-era");
      applyCluster(id);
      scrollMapIntoView();
    }));
    $$("[data-jump]", wrap).forEach((b) => b.addEventListener("click", () => scrollToBand(b.getAttribute("data-jump"))));
    $$("[data-highway]", wrap).forEach((b) => b.addEventListener("click", () => {
      setThread(b.getAttribute("data-highway"));
      draw();
      const again = $('.chip[data-highway="' + state.threadSel + '"]', $("#diagram"));
      if (again) again.focus({ preventScroll: true });
    }));
    $$(".ful-group [data-group]", wrap).forEach((b) => b.addEventListener("click", () => {
      state.fulGroup = b.getAttribute("data-group");
      draw();
    }));
    $$(".shadow-chip[data-id]", wrap).forEach((b) => {
      const id = b.getAttribute("data-id");
      b.addEventListener("click", () => {
        if (selectionId() === id && hasSelection()) clearSelection();
        else openPattern(id, true);
      });
    });
  }

  function scrollToBand(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    const h = el.querySelector("h3");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }

  function setThread(id) {
    state.threadSel = id;
    const threadSel = $("#thread-sel");
    if (threadSel) threadSel.value = id;
  }

  function mapCaption() {
    if (timelineShown()) {
      if (state.threadSel !== "all") return fmt(UI.cap_highway || UI.cap_overview, { thread: threadLabel(state.threadSel) });
      return UI.cap_overview;
    }
    if (state.diagMode === "fulfillment") {
      return UI.cap_fulfillment;
    }
    return UI.cap_patterns;
  }

  // Tell the Book ring which patterns the map currently shows. The ring reads
  // window.MAP_VISIBLE on start-up and listens for "map:filter" afterwards.
  function publishFilter(items) {
    const parts = [];
    const q = state.query.trim();
    if (q) parts.push("\u201c" + q + "\u201d");
    if (state.mapSel !== "overview" && MAP.eras && MAP.eras[state.mapSel]) parts.push(MAP.eras[state.mapSel]);
    if (state.threadSel !== "all") parts.push(threadLabel(state.threadSel));
    if (state.clusterId) parts.push(clusterLabel(state.clusterId));
    if (state.confSel !== "all" && MAP.confidence[state.confSel]) parts.push(MAP.confidence[state.confSel].label);
    const detail = {
      ids: items.map((p) => p.id),
      active: !showOverview(),
      onlyQuery: !!q && parts.length === 1,
      parts: parts,
    };
    window.MAP_VISIBLE = detail.ids;
    window.MAP_FILTER = detail;
    window.dispatchEvent(new CustomEvent("map:filter", { detail: detail }));
  }

  // ---- Selection and reset ------------------------------------------------------------------
  // "Selection" is a pattern the reader opened (map node, catalog entry, link) or pinned in the
  // Typewheel. "Filters" are the search box, the three menus and an overview cluster. The
  // Show all button appears whenever either is active and puts the whole map back.
  function hasSelection() { return !!(state.picked || state.ringPin); }
  function selectionId() { return state.picked ? state.selectedId : state.ringPin; }

  function updateResetBars() {
    const filtered = !showOverview();
    const active = filtered || hasSelection();
    $$("[data-reset-bar]").forEach((bar) => {
      bar.hidden = !active;
      const note = $("[data-reset-note]", bar);
      if (note) {
        note.textContent = filtered
          ? fmt(UI.count_some, { shown: state.shown, total: MAP.patterns.length })
          : (UI.sel_note || "");
      }
    });
  }

  // Take the pattern address (?pattern=, #id, permalink path) out of the address bar.
  function clearAddress() {
    try {
      const sp = new URLSearchParams(location.pathname === ROOT_PATH ? location.search : "");
      sp.delete("pattern");
      const q = sp.toString();
      history.replaceState(null, "", ROOT_PATH + (q ? "?" + q : ""));
    } catch (e) { /* non-critical */ }
    MAP_URL.initialPattern = null;
  }

  function dropSelection() {
    state.picked = false;
    state.ringPin = null;
    state.selectedId = "";
    $$(".pattern").forEach((el) => { el.open = false; });
    // The Typewheel owns the address bar. map:reset clears a pinned connection there.
    window.dispatchEvent(new CustomEvent("map:reset"));
  }

  function syncWheelUrl(push) {
    if (window.TYPEWHEEL) window.TYPEWHEEL.syncUrl(!!push);
  }

  function clearSelection() {
    dropSelection();
    draw();
    syncWheelUrl(true);
  }

  function resetAll() {
    state.query = "";
    state.mapSel = "overview";
    state.threadSel = "all";
    state.confSel = "all";
    state.clusterId = null;
    state.diagMode = "overview";
    const q = $("#q"), mapSel = $("#map-sel"), threadSel = $("#thread-sel"), confSel = $("#conf-sel");
    if (q) q.value = "";
    if (mapSel) mapSel.value = "overview";
    if (threadSel) threadSel.value = "all";
    if (confSel) confSel.value = "all";
    $$("#diag-mode button").forEach((x) =>
      x.setAttribute("aria-pressed", String(x.getAttribute("data-mode") === "overview"))
    );
    dropSelection();
    window.MAP_EDGES = { mode: "shared" };
    draw();
    syncWheelUrl(true);
  }

  function draw() {
    const items = visiblePatterns();
    state.shown = items.length;
    applyCatalogFilter(items);
    updateResetBars();
    publishFilter(items);
    const wrap = $("#diagram");
    const cap = $("#map-caption");
    const modeWrap = $("#diag-mode");
    if (cap) cap.textContent = mapCaption();
    if (modeWrap) {
      modeWrap.hidden = false;
      const cur = timelineShown() ? "overview" : (state.diagMode === "fulfillment" ? "fulfillment" : "patterns");
      $$("button", modeWrap).forEach((x) => x.setAttribute("aria-pressed", String(x.getAttribute("data-mode") === cur)));
    }

    if (!wrap) return;
    if (!diagramArmed) return;
    if (timelineShown()) {
      wrap.classList.add("is-html");
      renderTimeline(wrap);
      bindMapViews(wrap);
      syncThreadRows();
      return;
    }
    if (state.diagMode === "fulfillment") {
      wrap.classList.add("is-html");
      if (!items.length) wrap.innerHTML = "<p class='empty'>" + escapeXml(UI.no_match || "") + "</p>";
      else { renderFulfillment(wrap, items); bindMapViews(wrap); }
      syncThreadRows();
      return;
    }
    wrap.classList.remove("is-html");
    const width = Math.max(300, wrap.clientWidth - 8);
    let layout;
    // The overview is now the HTML timeline; Pattern map lists the patterns.
    if (state.diagMode === "fulfillment") layout = layoutFulfillment(items, width);
    else layout = layoutPatterns(items, width);

    if (!layout.nodes.length) {
      wrap.innerHTML = "<p class='empty'>" + escapeXml(UI.no_match || "") + "</p>";
      return;
    }
    wrap.innerHTML = renderDiagram(layout);
    placeEdgeLabels(wrap.querySelector("svg"), layout);
    $$(".node[data-id]", wrap).forEach((g) => {
      const id = g.getAttribute("data-id");
      if (id && id.indexOf("ov-") === 0) {
        const go = () => applyCluster(id);
        g.addEventListener("click", go);
        g.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            go();
          }
        });
        return;
      }
      if (!MAP.patterns.some((p) => p.id === id)) return;
      const go = () => (selectionId() === id ? clearSelection() : openPattern(id, true));
      g.addEventListener("click", go);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      });
    });
    syncThreadRows();
  }

  function bind() {
    const q = $("#q");
    const mapSel = $("#map-sel");
    const threadSel = $("#thread-sel");
    const confSel = $("#conf-sel");
    let qTimer = 0;
    if (q) q.addEventListener("input", () => {
      state.query = q.value;
      state.clusterId = null;
      if (state.query.trim() && !window.DETAIL_READY) loadDetails().then(() => draw());
      draw();
      clearTimeout(qTimer);
      qTimer = setTimeout(() => syncWheelUrl(true), 350);
    });
    if (mapSel) mapSel.addEventListener("change", () => {
      state.mapSel = mapSel.value; state.clusterId = null; draw(); syncWheelUrl(true);
    });
    if (threadSel) threadSel.addEventListener("change", () => {
      state.threadSel = threadSel.value; state.clusterId = null;
      if (state.threadSel !== "all") state.diagMode = "overview";
      draw();
      syncWheelUrl(true);
    });
    if (confSel) confSel.addEventListener("change", () => { state.confSel = confSel.value; state.clusterId = null; draw(); syncWheelUrl(true); });

    $$("#diag-mode button").forEach((b) => {
      b.addEventListener("click", () => {
        state.diagMode = b.getAttribute("data-mode");
        if (state.diagMode === "overview") {
          // Back to the whole timeline, keeping any thread highway.
          state.clusterId = null;
          state.mapSel = "overview";
          if (mapSel) mapSel.value = "overview";
        }
        draw();
      });
    });

    $$("#reset-view, [data-reset-all]").forEach((b) => b.addEventListener("click", resetAll));

    // Escape: close the selected pattern first; with nothing selected, put the whole map back.
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target;
      if (t && t.closest && t.closest("input, select, textarea, .install-panel")) return;
      if (hasSelection()) clearSelection();
      else if (!showOverview()) resetAll();
    });
    window.addEventListener("ring:pin", (e) => {
      state.ringPin = (e.detail && e.detail.id) || null;
      updateResetBars();
    });
    window.addEventListener("ring:lines", () => { draw(); });

    $$(".thread-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-thread");
        state.clusterId = null;
        setThread(id);
        state.diagMode = "overview";
        state.mapSel = "overview";
        if (mapSel) mapSel.value = "overview";
        draw();
        scrollMapIntoView();
      });
    });

    $$(".pattern").forEach((el) => {
      // Only a reader opening an entry changes the address; entries opened by the page itself
      // (first paint, a link from a pattern page) leave it alone.
      const sum = el.querySelector("summary");
      if (sum) sum.addEventListener("click", () => { el._byUser = true; });
      el.addEventListener("toggle", () => {
        const byUser = el._byUser;
        el._byUser = false;
        if (el.open && byUser) {
          state.selectedId = el.id;
          state.picked = true;
          if (location.hash !== "#" + el.id || location.pathname !== ROOT_PATH) history.replaceState(null, "", MAP_URL.hashUrl(el.id));
          if (!el.dataset.filled) loadDetails().then(() => fillPattern(el));
          draw();
        }
      });
    });

    window.addEventListener("hashchange", () => {
      // A section link (#about, #catalog) should land on this map, keeping the
      // wheel's query (book, filters, open connection) instead of dropping it.
      if (location.pathname !== ROOT_PATH) {
        try { history.replaceState(null, "", ROOT_PATH + location.search + location.hash); } catch (e) { /* non-critical */ }
      }
      const id = location.hash.replace(/^#/, "");
      if (id && MAP.patterns.some((x) => x.id === id)) openPattern(id, true);
    });

    const back = $("#back-top");
    if (back) {
      // Phones and tablets: keep the floating arrow from covering the wheel, its controls,
      // or the List-view book rows while the Typewheel section is on screen.
      const ringSec = document.getElementById("book-ring");
      const onScroll = () => {
        let overRing = false;
        if (ringSec && window.matchMedia("(max-width: 999px)").matches) {
          const r = ringSec.getBoundingClientRect();
          overRing = r.top < window.innerHeight && r.bottom > window.innerHeight * 0.5;
        }
        back.hidden = window.scrollY < 600 || overRing;
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
      back.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }));
    }

    let t;
    window.addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(draw, 120);
    });
  }

  function shareUrl(url, title, a) {
    const label = a.textContent;
    const done = () => { a.textContent = UI.link_copied || "Link copied"; setTimeout(() => { a.textContent = label; }, 2000); };
    const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) { navigator.share({ title: title, url: url }).catch(() => {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, () => { location.href = url; });
      return;
    }
    location.href = url;
  }

  function bindShare() {
    // Links on this page are relative to the page's own address; make them absolute paths now so
    // they keep working after the address bar shows a pattern permalink.
    $$(".lang a, a[data-abs]").forEach((a) => {
      try { a.setAttribute("href", new URL(a.getAttribute("href"), location.href).pathname); } catch (e) { /* keep */ }
    });
    // Keep the open connection and the filters when the reader changes language.
    document.addEventListener("click", (e) => {
      const lang = e.target.closest && e.target.closest(".lang a");
      if (!lang || lang.getAttribute("aria-current")) return;
      try {
        const dest = new URL(lang.href, location.origin);
        dest.search = location.search;
        if (dest.searchParams.get("pattern") || location.hash === "#book-ring") dest.hash = "#book-ring";
        lang.href = dest.pathname + dest.search + dest.hash;
      } catch (err) { /* keep the href */ }
    }, true);
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[data-pl]");
      if (!a) return;
      e.preventDefault();
      const p = MAP.patterns.find((x) => x.id === a.dataset.pl);
      shareUrl(location.origin + MAP_URL.permalink(a.dataset.pl), p && p.title, a);
    });
  }

  window.MAP_QUERY = {
    read() {
      return { q: state.query.trim(), map: state.mapSel, thread: state.threadSel };
    },
    applyFromLocation() {
      const sp = new URLSearchParams(location.search);
      const era = sp.get("era") || "overview";
      const thread = sp.get("thread") || "all";
      state.query = sp.get("q") || "";
      state.mapSel = era !== "overview" && MAP.eras && MAP.eras[era] ? era : "overview";
      state.threadSel = MAP.threads.some((t) => t.id === thread) ? thread : "all";
      state.clusterId = null;
      const qEl = $("#q"), mapSel = $("#map-sel"), threadSel = $("#thread-sel");
      if (qEl) qEl.value = state.query;
      if (mapSel) mapSel.value = state.mapSel;
      if (threadSel) threadSel.value = state.threadSel;
    },
  };
  window.PATTERN_STUDY = { html: (p) => patternBodyHtml(p, true) };
  window.loadPatternDetails = loadDetails;

  function init() {
    bind();
    bindShare();
    seedLinesFromUrl();
    window.MAP_QUERY.applyFromLocation();
    const fromLink = MAP.patterns.some((x) => x.id === MAP_URL.initialPattern) ? MAP_URL.initialPattern : "";
    const id = location.hash.replace(/^#/, "");
    if (id && MAP.patterns.some((x) => x.id === id)) state.picked = true;
    if (fromLink) { state.selectedId = fromLink; state.picked = true; } // the wheel opens it; the catalog stays put
    // Only a pattern id opens a pattern. A section anchor (#the-map, #catalog, #about ...) names a
    // page section, not a pattern, so the map is still drawn and the browser's own jump stands.
    if (id && MAP.patterns.some((x) => x.id === id) && document.getElementById(id)) {
      openPattern(id, false);
      // Open without jumping on first paint; user landed with a hash, so scroll once.
      requestAnimationFrame(() => openPattern(id, true));
    } else {
      if (!fromLink) {
        const first = document.getElementById(state.selectedId);
        if (first && first.tagName === "DETAILS") first.open = true;
      }
      draw();
    }
    // The map diagram and the pattern prose are not needed for the first paint of the wheel.
    const arm = () => { diagramArmed = true; draw(); };
    const diagram = document.getElementById("diagram");
    if (diagram && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((ents) => {
        if (ents.some((e) => e.isIntersecting)) { io.disconnect(); arm(); }
      }, { rootMargin: "240px" });
      io.observe(diagram);
    }
    const later = () => { if (!diagramArmed) arm(); loadDetails(); };
    if ("requestIdleCallback" in window) requestIdleCallback(later, { timeout: 1200 });
    else setTimeout(later, 300);
  }

  // Privacy-friendly counts (GoatCounter). No-ops if the script is blocked, still loading, or offline.
  function trackEvent(path, title) {
    const send = () => {
      try {
        if (window.goatcounter && typeof window.goatcounter.count === "function") {
          window.goatcounter.count({ path: path, title: title, event: true });
          return true;
        }
      } catch (_) {}
      return false;
    };
    if (send()) return;
    let n = 0;
    const t = setInterval(() => {
      if (send() || ++n >= 25) clearInterval(t);
    }, 200);
  }

  // ---- Installable app (PWA): service worker + "Get the app" button ----------------------
  function setupApp() {
    // Resolve the worker URL now. A pinned pattern rewrites the address to /pattern/<id>/
    // before the load event, and a relative "sw.js" would then 404 under that path.
    const here = (window.MAP_URL && window.MAP_URL.root) || location.pathname.replace(/[^/]*$/, "");
    const site = MAP.lang === "en" ? here : here.replace(/(?:es|da)\/$/, "");
    window.SITE_ROOT = site;
    // Freeze root-relative links (favicon, manifest) before the address bar moves.
    document.querySelectorAll("link[href]").forEach((el) => {
      const href = el.getAttribute("href");
      if (!href || /^(?:[a-z]+:|\/\/|#)/i.test(href)) return;
      try { el.href = new URL(href, location.href).href; } catch (e) {}
    });
    const swUrl = new URL("sw.js", location.origin + site).href;
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register(swUrl, { scope: site, updateViaCache: "none" })
          .then((reg) => { try { reg.update(); } catch (_) {} })
          .catch(() => {});
      });
    }
    const isStandalone = () =>
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
    if (isStandalone()) trackEvent("app-launch", "App opened (installed)");
    const box = document.getElementById("install");
    const btn = document.getElementById("install-btn");
    const panel = document.getElementById("install-panel");
    if (!box || !btn || !panel) return;
    if (isStandalone()) return; // already running as the installed app
    const ua = navigator.userAgent || "";
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/.test(ua);
    // Show only the steps that fit this device (all three if we can't tell).
    const device = isIOS ? "ios" : isAndroid ? "android" : "desktop";
    panel.querySelectorAll("[data-for]").forEach((el) => { el.hidden = el.getAttribute("data-for") !== device; });
    let deferred = null;
    const setOpen = (open) => {
      panel.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    };
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; });
    window.addEventListener("appinstalled", () => { deferred = null; box.hidden = true; trackEvent("app-installed", "App installed"); });
    btn.addEventListener("click", () => {
      trackEvent("install-button-click", "Get the app clicked");
      if (deferred) {
        const ev = deferred; deferred = null;
        ev.prompt();
        ev.userChoice.then(() => setOpen(false)).catch(() => {});
      } else {
        setOpen(panel.hidden); // iPhone Safari, or a browser with no install prompt: show the steps
      }
    });
    const closeBtn = document.getElementById("install-close");
    if (closeBtn) closeBtn.addEventListener("click", () => { setOpen(false); btn.focus(); });
    box.hidden = false;
  }
  setupApp();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
