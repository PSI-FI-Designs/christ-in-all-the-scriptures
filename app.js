(function () {
  "use strict";

  const MAP = window.MAP;
  if (!MAP) return;
  // UI strings for this page's language (set at build time from i18n/*.json).
  const UI = MAP.ui || {};
  const fmt = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? v[k] : "{" + k + "}"));

  // Address helpers shared with the Typewheel. root is this page's own folder (/, /es/ or /da/),
  // read before anything changes the address bar, so permalinks work under any site path.
  const ROOT_PATH = location.pathname.replace(/[^/]*$/, "");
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
    diagMode: "patterns",
    selectedId: (location.hash || "").replace(/^#/, "") || "word-creation",
    clusterId: null,
    picked: false, // a pattern was opened by the reader (map node, catalog entry, link)
    ringPin: null, // pattern pinned in the Typewheel (set by radial.js)
    shown: 0,
  };

  // Patterns that belong to each overview (cluster) node. Groups follow
  // the node's own label and Bible references, so a click opens that
  // stretch of the study rather than a whole theme thread.
  const OVERVIEW_PATTERNS = {
    "ov-word": ["word-creation", "light-darkness"],
    "ov-sabbath": ["sabbath-rest"],
    "ov-adam": ["adam-type", "marriage-mystery", "bride-side"],
    "ov-gospel": ["proto-seed", "heel-head", "seed-of-woman", "satan-crushed"],
    "ov-covering": ["garments-christ", "skins-sacrifice", "curse-bearing", "thorns-sweat", "abel-blood"],
    "ov-eden": ["tree-of-life", "cherubim-veil"],
    "ov-enoch": ["enoch-taken", "enoch-prophecy", "enoch-caught-up"],
    "ov-noah": ["ark-baptism", "days-of-noah", "noah-herald", "pitch-atonement", "one-door", "flood-new-creation", "ark-rest-nisan", "dove-spirit"],
    "ov-covenant": ["rainbow-covenant", "shem-blessing", "shem-abram-line"],
    "ov-nations": ["table-of-nations", "babel-pentecost", "babel-name"],
    "ov-call": ["abram-gospel", "abram-faith-city", "land-better-country"],
    "ov-melchizedek": ["melchizedek-priest", "king-righteousness-peace", "greater-than-levi", "priest-forever", "bread-and-wine", "salem-zion"],
    "ov-faith": ["stars-offspring", "faith-counted", "covenant-pieces", "exodus-foretold", "hagar-sarah", "angel-of-the-lord", "named-before-birth", "father-of-many", "kings-from-you", "god-to-offspring", "circumcision-heart", "eighth-day", "isaac-promise"],
    "ov-mamre": ["lord-at-mamre", "nothing-too-hard", "friend-of-god", "abraham-intercedes", "judge-of-all-earth", "for-the-righteous", "days-of-lot", "lot-rescued", "lots-wife", "more-bearable-sodom", "moab-ammon-line", "promised-mother-guarded"],
    "ov-moriah": ["born-by-promise", "cast-out-slave-woman", "well-in-wilderness", "only-son-loved", "third-day-received-back", "isaac-carries-wood", "lamb-provided", "ram-in-his-place", "mount-of-the-lord", "faith-shown-offering", "oath-by-himself", "stranger-grave", "abrahamic-seed"],
    "ov-rebekah": ["bride-for-the-son", "i-will-go", "heir-of-all", "older-serves-younger", "birthright-despised", "oath-renewed-isaac", "with-you", "wells-room"],
    "ov-bethel": ["isaac-blesses-jacob", "esau-seeks-blessing", "jacobs-ladder", "bethel-gate-door", "promise-renewed-jacob", "judah-born"],
    "ov-peniel": ["god-of-bethel", "peniel-face-to-face"],
    "ov-shechem": ["esau-embraces-jacob", "jacobs-well", "kings-from-jacob", "rachel-bethlehem", "benjamin-right-hand"],
    "ov-joseph": ["joseph-hated-sold", "come-let-us-kill-him", "reign-over-us", "sold-for-silver-by-judah", "judah-tamar-perez"],
    "ov-joseph-egypt": ["lord-with-joseph", "joseph-ruler-egypt", "go-to-joseph", "bow-the-knee"],
    "ov-joseph-known": ["joseph-made-known", "judah-offers-himself", "god-sent-to-preserve-life", "i-am-joseph-whom-you-sold"],
    "ov-goshen": ["jacob-blessed-josephs-sons", "angel-redeemer-shepherd", "judah-scepter", "judah-colt-garments", "wait-for-your-salvation", "shepherd-stone-of-israel", "joseph-bones-faith", "god-will-visit-his-people"],
    "ov-exodus": ["pharaoh-decree-child-spared", "moses-hidden-by-faith", "moses-rejected-ruler-redeemer", "god-of-the-living", "angel-in-the-bush", "i-am-who-i-am", "moses-servant-christ-son", "israel-my-firstborn-son", "signs-that-they-may-believe"],
    "ov-exodus-redemption": ["i-will-redeem-you", "my-people-your-god", "moses-like-god-aaron-prophet", "jannes-jambres-opposed-moses", "nile-turned-to-blood"],
    "ov-exodus-plagues": ["finger-of-god", "pharaoh-raised-up", "darkness-light-for-israel", "moses-left-egypt-unafraid"],
    "ov-exodus-passover": ["egypt-israel-distinction", "christ-our-passover-lamb", "not-a-bone-broken", "firstborn-holy-to-the-lord"],
    "ov-exodus-sea": ["baptized-into-moses", "crossed-red-sea-by-faith", "song-of-moses-song-of-lamb", "my-salvation-sing", "lord-man-of-war", "lord-will-reign-forever"],
    "ov-exodus-manna": ["bread-from-heaven", "gathered-much-nothing-left-over", "daily-bread", "hidden-manna-jar", "rock-was-christ", "thirst-come-and-drink", "moses-hands-held-up"],
    "ov-exodus-sinai": ["kingdom-of-priests", "sinai-and-zion", "ten-words-fulfilled", "honor-father-and-mother", "you-shall-not-covet", "name-remembered-i-will-come", "servant-who-loves-his-master", "eye-for-eye", "thirty-shekels-for-a-slave"],
    "ov-exodus-covenant": ["restore-fourfold", "ruler-of-your-people", "not-acquit-the-wicked", "firstfruits-brought-to-the-lord", "angel-my-name-is-in-him", "we-will-do-the-better-covenant", "blood-of-the-covenant", "saw-god-ate-and-drank", "cloud-glory-six-days"],
    "ov-exodus-tabernacle": ["sanctuary-dwell-in-their-midst", "pattern-shown-on-the-mountain", "mercy-seat-propitiation", "throne-of-grace", "bread-of-the-presence", "golden-lampstand-light", "veil-most-holy-place", "bronze-altar-outside-the-gate", "gate-of-the-court-the-door"],
    "ov-exodus-priesthood": ["called-by-god-as-aaron", "names-on-shoulders-and-heart", "holy-to-the-lord-bears-guilt", "consecration-i-consecrate-myself", "daily-lambs-single-offering", "altar-of-incense-prayers", "ransom-for-his-life", "bronze-basin-washed", "holy-anointing-oil-christ"],
    "ov-exodus-calf": ["bezalel-filled-with-the-spirit", "sabbath-sign-lord-sanctifies", "tablets-of-stone-tablets-of-hearts", "golden-calf-sat-down-to-eat", "moses-blot-me-out", "tent-outside-the-camp", "mercy-on-whom-i-will", "show-me-your-glory-grace-and-truth", "moses-face-shone-veil"],
    "ov-exodus-finished": ["freewill-offerings-willing-hearts", "ransom-silver-bases-of-sanctuary", "as-the-lord-commanded-moses-finished", "aaron-perpetual-priesthood", "tabernacle-raised-first-day-first-month", "glory-fills-tabernacle-moses-cannot-enter", "cloud-fire-guides-all-journeys"],
    "ov-leviticus-offerings": ["burnt-offering-pleasing-aroma", "lay-his-hand-accepted-for-him", "blood-thrown-against-the-altar", "grain-offering-no-leaven", "peace-offering-he-is-our-peace", "anointed-priest-offers-for-himself", "sent-for-sin-sin-offering", "sin-offering-blood-before-the-veil", "sin-offering-burned-outside-the-camp"],
    "ov-leviticus-guilt": ["confesses-the-sin-faithful-to-forgive", "sin-offering-for-the-poor", "guilt-offering-servant-offering-for-guilt", "priest-eats-sin-offering-bears-iniquity", "thanksgiving-sacrifice-of-praise"],
    "ov-leviticus-ordination": ["aaron-offers-for-himself-and-the-people", "aaron-blesses-glory-appears", "fire-consumes-burnt-offering-accepted", "nadab-abihu-unauthorized-fire"],
    "ov-leviticus-clean": ["be-holy-for-i-am-holy", "clean-unclean-foods-shadow-of-christ", "leper-outside-the-camp-touched", "show-yourself-to-the-priest", "two-birds-one-killed-one-set-free", "woman-with-discharge-touches-his-garment"],
  };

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
      p.title, p.summary, p.otRefs, p.otNote, p.ntRefs, p.ntNote,
      p.confidenceNote, MAP.confidence[p.confidence].label, p.canon,
      p.mapLabel, p.notes.join(" "), p.leadsToChrist || "",
      p.threads.map((id) => threadLabel(id)).join(" "),
    ].join(" ").toLowerCase();
  }

  function threadLabel(id) {
    const t = MAP.threads.find((x) => x.id === id);
    return t ? t.label : id;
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
      if (state.confSel !== "all" && p.confidence !== state.confSel) return false;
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
      !state.clusterId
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
      extra.forEach((n, i) => {
        const y = maxY + rowH + Math.floor(i / 3) * rowH;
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
        detail: p.ntRefs ? p.ntRefs : p.ntNote,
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
    if (scroll) {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    }
    draw();
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function mapCaption() {
    if (showOverview()) {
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
    clearAddress();
    window.dispatchEvent(new CustomEvent("map:reset"));
  }

  function clearSelection() {
    dropSelection();
    draw();
  }

  function resetAll() {
    state.query = "";
    state.mapSel = "overview";
    state.threadSel = "all";
    state.confSel = "all";
    state.clusterId = null;
    state.diagMode = "patterns";
    const q = $("#q"), mapSel = $("#map-sel"), threadSel = $("#thread-sel"), confSel = $("#conf-sel");
    if (q) q.value = "";
    if (mapSel) mapSel.value = "overview";
    if (threadSel) threadSel.value = "all";
    if (confSel) confSel.value = "all";
    $$("#diag-mode button").forEach((x) =>
      x.setAttribute("aria-pressed", String(x.getAttribute("data-mode") === "patterns"))
    );
    dropSelection();
    draw();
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
    if (modeWrap) modeWrap.hidden = showOverview();

    if (!wrap) return;
    const width = Math.max(300, wrap.clientWidth - 8);
    let layout;
    if (showOverview()) layout = layoutOverview(width);
    else if (state.diagMode === "fulfillment") layout = layoutFulfillment(items, width);
    else layout = layoutPatterns(items, width);

    if (!layout.nodes.length) {
      wrap.innerHTML = "<p class='empty'>No patterns match these filters.</p>";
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
    if (q) q.addEventListener("input", () => { state.query = q.value; state.clusterId = null; draw(); });
    if (mapSel) mapSel.addEventListener("change", () => { state.mapSel = mapSel.value; state.clusterId = null; draw(); });
    if (threadSel) threadSel.addEventListener("change", () => { state.threadSel = threadSel.value; state.clusterId = null; draw(); });
    if (confSel) confSel.addEventListener("change", () => { state.confSel = confSel.value; state.clusterId = null; draw(); });

    $$("#diag-mode button").forEach((b) => {
      b.addEventListener("click", () => {
        state.diagMode = b.getAttribute("data-mode");
        $$("#diag-mode button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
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

    $$(".thread-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-thread");
        state.clusterId = null;
        state.threadSel = id;
        if (threadSel) threadSel.value = id;
        draw();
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
          draw();
        }
      });
    });

    window.addEventListener("hashchange", () => {
      // After a pattern is pinned in the wheel the address bar shows its permalink; a click on an
      // in-page link (#about, #catalog ...) should put the map's own address back.
      if (location.pathname !== ROOT_PATH) {
        try { history.replaceState(null, "", ROOT_PATH + location.hash); } catch (e) { /* non-critical */ }
      }
      const id = location.hash.replace(/^#/, "");
      if (id) openPattern(id, true);
    });

    const back = $("#back-top");
    if (back) {
      const onScroll = () => { back.hidden = window.scrollY < 600; };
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
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[data-pl]");
      if (!a) return;
      e.preventDefault();
      const p = MAP.patterns.find((x) => x.id === a.dataset.pl);
      shareUrl(location.origin + MAP_URL.permalink(a.dataset.pl), p && p.title, a);
    });
  }

  function init() {
    bind();
    bindShare();
    const fromLink = MAP.patterns.some((x) => x.id === MAP_URL.initialPattern) ? MAP_URL.initialPattern : "";
    const id = location.hash.replace(/^#/, "");
    if (id && MAP.patterns.some((x) => x.id === id)) state.picked = true;
    if (!id && fromLink) { state.selectedId = fromLink; state.picked = true; } // arrived from a pattern page: the wheel scrolls into view, the catalog stays put
    if (id && document.getElementById(id)) {
      openPattern(id, false);
      // Open without jumping on first paint; user landed with a hash, so scroll once.
      requestAnimationFrame(() => openPattern(id, true));
    } else {
      const first = document.getElementById(state.selectedId);
      if (first) first.open = true;
      draw();
    }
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
    const base = MAP.lang === "en" ? "" : "../";
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register(base + "sw.js", { scope: base || "./", updateViaCache: "none" })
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
