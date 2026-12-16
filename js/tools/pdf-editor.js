/* PDF editor. Pages are shown with pdf.js (Apache 2.0); the saved file is
   written with pdf-lib (MIT). Everything runs in the browser.

   Positions are kept in page units (1/72 inch) measured from the top-left of
   the page as it is shown, so they do not depend on zoom. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var root = $("pdfed");
  if (!root) return;

  var VENDOR = "/js/vendor/pdfjs/";
  var pagesEl = $("e-pages"), errEl = $("e-error"), hintEl = $("e-hint");
  var colorEl = $("e-color"), sizeEl = $("e-size"), fontEl = $("e-font"), boldEl = $("e-bold");

  var pdfjs = null, doc = null, bytes = null, fileName = "";
  var pages = [];        // [{ id, src, w, h, objs: [] }] in the order shown
  var views = {};        // page id -> its elements
  var images = {};       // image id -> { url, bytes, type, w, h }
  var tool = "select", sel = null, editing = null;
  var scale = 1, fit = 1, zoom = 1, nextId = 1;
  var past = [], future = [], dirty = false, signing = false;

  // Last used settings for each kind of object.
  var pref = {
    text: { color: "#111111", size: 14, font: "sans", bold: false },
    draw: { color: "#1d4ed8", size: 2 },
    rect: { color: "#dc2626", size: 2 },
    highlight: { color: "#ffe45c" },
    cover: { color: "#ffffff" }
  };
  var HINT = {
    select: "Tap something you added to move it, resize it or remove it.",
    text: "Tap the page where you want to write.",
    edit: "Tap a line of text in the PDF to change it.",
    draw: "Draw on the page.",
    highlight: "Drag across the words you want to highlight.",
    rect: "Drag to draw a box.",
    cover: "Drag over the part you want to hide. It is hidden from view, not deleted."
  };
  var LINE = 1.2, BASE = 0.9465;   // line height, and baseline position, for Arial/Helvetica

  function fail(msg) { errEl.textContent = msg || ""; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function family(o) {
    return o.font === "serif" ? '"Times New Roman", Times, "Noto Serif Devanagari", serif'
      : 'Arial, Helvetica, "Noto Sans Devanagari", sans-serif';
  }
  function cssFont(o, px) { return (o.bold ? "700 " : "400 ") + px + "px " + family(o); }

  // Undo ---------------------------------------------------------------------

  function snap() {
    return JSON.stringify(pages.map(function (p) { return { id: p.id, src: p.src, w: p.w, h: p.h, objs: p.objs }; }));
  }
  function remember(state) {
    past.push(state || snap());
    if (past.length > 100) past.shift();
    future = [];
    dirty = true;
    buttons();
  }
  function restore(from, to) {
    if (!from.length) return;
    finishText();
    to.push(snap());
    pages = JSON.parse(from.pop());
    sel = null;
    layout();
  }
  function buttons() {
    $("e-undo").disabled = !past.length;
    $("e-redo").disabled = !future.length;
    $("e-remove").disabled = !sel;
  }

  // Opening a file ------------------------------------------------------------

  function loadPdfJs() {
    if (pdfjs) return Promise.resolve(pdfjs);
    return window.PdfViewer.load().then(function (lib) { return (pdfjs = lib); });
  }

  function openFile(file) {
    if (!file) return;
    fail("");
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      fail("Please choose a PDF file.");
      return;
    }
    $("e-drop").classList.add("is-busy");
    var data;
    file.arrayBuffer().then(function (buf) {
      data = new Uint8Array(buf);
      // Check first that the file can also be saved again.
      return window.PDFLib.PDFDocument.load(data.slice(), { updateMetadata: false });
    }).then(loadPdfJs).then(function (lib) {
      return lib.getDocument({
        data: data.slice(), isEvalSupported: false, standardFontDataUrl: VENDOR + "standard_fonts/"
      }).promise;
    }).then(function (d) {
      var list = [];
      var chain = Promise.resolve();
      for (var i = 1; i <= d.numPages; i++) (function (n) {
        chain = chain.then(function () { return d.getPage(n); }).then(function (pg) {
          var v = pg.getViewport({ scale: 1 });
          list.push({ id: "p" + nextId++, src: n - 1, w: v.width, h: v.height, objs: [] });
        });
      })(i);
      return chain.then(function () { start(d, data, file.name, list); });
    }).catch(function (e) {
      var locked = e && (/encrypt/i.test(e.message || "") || e.name === "PasswordException");
      fail(locked ? "This PDF is protected with a password, so it can't be edited here."
        : "This file couldn't be opened. It may be damaged, or not really a PDF.");
    }).then(function () { $("e-drop").classList.remove("is-busy"); });
  }

  function start(d, data, name, list) {
    closeDoc();
    doc = d;
    bytes = data;
    fileName = name;
    pages = list;
    $("e-drop").hidden = true;
    $("e-work").hidden = false;
    zoom = 1;
    setTool("text");
    measureView();
    layout();
  }

  function closeDoc() {
    if (doc) doc.destroy();
    Object.keys(images).forEach(function (k) { URL.revokeObjectURL(images[k].url); });
    if (seen) seen.disconnect();
    doc = bytes = null;
    pages = [];
    views = {};
    images = {};
    past = [];
    future = [];
    sel = editing = null;
    dirty = false;
    pagesEl.textContent = "";
    $("e-work").hidden = true;
    $("e-drop").hidden = false;
    $("e-file").value = "";
  }

  // Showing pages --------------------------------------------------------------

  // Pages are drawn only when they come near the screen, to save memory.
  var seen = "IntersectionObserver" in window ? new IntersectionObserver(function (list) {
    list.forEach(function (en) {
      var v = views[en.target.dataset.id];
      if (!v) return;
      v.near = en.isIntersecting;
      if (v.near) paint(v); else { v.canvas.width = v.canvas.height = 0; v.drawn = 0; }
    });
  }, { rootMargin: "900px 0px" }) : null;

  function paint(v) {
    if (!doc || v.busy || v.drawn === scale) return;
    v.busy = true;
    var want = scale, mine = doc;
    doc.getPage(v.page.src + 1).then(function (pg) {
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
      // Very large pages would need more memory than phones allow.
      var r = Math.min(want * ratio, Math.sqrt(16e6 / (v.page.w * v.page.h)));
      var vp = pg.getViewport({ scale: r });
      var c = document.createElement("canvas");
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      return pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise.then(function () {
        if (mine !== doc || !v.near) return;
        v.canvas.width = c.width;
        v.canvas.height = c.height;
        v.canvas.getContext("2d").drawImage(c, 0, 0);
        v.ratio = r;
        v.drawn = want;
      });
    }).catch(function () { /* the page stays blank */ }).then(function () {
      v.busy = false;
      if (v.near && mine === doc && v.drawn !== scale) paint(v);
    });
  }

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  function makeView(p) {
    var v = { page: p, near: !seen };
    v.root = el("section", "pdfed-page");
    v.root.dataset.id = p.id;
    var head = el("div", "pdfed-page__head", v.root);
    v.title = el("span", "", head);
    [["up", "Move up", "↑"], ["down", "Move down", "↓"], ["del", "Delete page", "Delete page"]].forEach(function (b) {
      var btn = el("button", "copy-btn", head);
      btn.type = "button";
      btn.textContent = b[2];
      btn.setAttribute("aria-label", b[1]);
      btn.addEventListener("click", function () { pageAction(b[0], v.page); });
      v[b[0]] = btn;
    });
    v.sheet = el("div", "pdfed-sheet", v.root);
    v.canvas = el("canvas", "", v.sheet);
    v.canvas.width = v.canvas.height = 0;
    v.lines = el("div", "pdfed-lines", v.sheet);
    v.objs = el("div", "pdfed-objs", v.sheet);
    v.sheet.addEventListener("pointerdown", function (e) { sheetDown(e, v); });
    return v;
  }

  function pageAction(what, p) {
    var i = pages.indexOf(p);
    if (i < 0) return;
    finishText();
    if (what === "del") {
      if (pages.length === 1) { fail("A PDF needs at least one page."); return; }
      remember();
      pages.splice(i, 1);
      sel = null;
    } else {
      var j = what === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= pages.length) return;
      remember();
      pages.splice(i, 1);
      pages.splice(j, 0, p);
    }
    fail("");
    layout();
    var v = views[p.id];
    if (v && what !== "del") v.root.scrollIntoView({ block: "nearest" });
  }

  // Room for a whole page under the toolbar. Measured when a PDF opens and when
  // the window gets wider or narrower, not on every height change, because a
  // phone's address bar coming and going would otherwise change the zoom.
  var viewH = 0;
  function measureView() {
    var bar = document.querySelector(".pdfed-bar"), nav = document.querySelector(".nav");
    // Toolbar, site menu (it comes back when scrolling up), the page's own title line and a gap.
    viewH = window.innerHeight - (bar ? bar.offsetHeight : 0) - (nav ? nav.offsetHeight : 0) - 64;
  }

  function layout() {
    var widest = Math.max.apply(null, pages.map(function (p) { return p.w; }));
    var tallest = Math.max.apply(null, pages.map(function (p) { return p.h; }));
    var room = pagesEl.clientWidth - 2;
    // At 100% a whole page fits on screen; never so small that it is hard to use.
    var byW = room / widest, byH = viewH > 0 ? viewH / tallest : byW;
    fit = room > 0 ? Math.min(byW, Math.max(byH, Math.min(byW, 360 / widest)), 1.5) : 1;
    scale = fit * zoom;
    $("e-zoom").textContent = Math.round(scale * 100) + "%";

    var keep = {};
    pages.forEach(function (p, i) {
      var v = views[p.id] || (views[p.id] = makeView(p));
      v.page = p;
      keep[p.id] = true;
      v.title.textContent = "Page " + (i + 1) + " of " + pages.length;
      v.up.disabled = i === 0;
      v.down.disabled = i === pages.length - 1;
      v.del.disabled = pages.length === 1;
      v.sheet.style.width = p.w * scale + "px";
      v.sheet.style.height = p.h * scale + "px";
      if (pagesEl.children[i] !== v.root) pagesEl.insertBefore(v.root, pagesEl.children[i] || null);
      if (seen) seen.observe(v.root);
      drawObjects(v);
      v.lines.textContent = "";
      v.linesAt = 0;
      if (tool === "edit") showLines(v);
      if (v.near) paint(v);
    });
    Object.keys(views).forEach(function (id) {
      if (keep[id]) return;
      if (seen) seen.unobserve(views[id].root);
      views[id].root.remove();
      delete views[id];
    });
    buttons();
  }

  // Objects on a page ------------------------------------------------------------

  var measure = document.createElement("canvas").getContext("2d");
  function textSize(o) {
    measure.font = cssFont(o, 100);
    var lines = o.text.split("\n"), w = 0;
    lines.forEach(function (l) { w = Math.max(w, measure.measureText(l).width); });
    return { w: Math.max(w * o.size / 100, o.size * 0.5), h: lines.length * o.size * LINE };
  }

  // A smooth line through the points, as an SVG path.
  function strokePath(pts, dx, dy) {
    var f = function (p) { return +(p[0] + dx).toFixed(2) + " " + +(p[1] + dy).toFixed(2); };
    if (pts.length === 1) return "M" + f(pts[0]) + "L" + f([pts[0][0] + 0.01, pts[0][1]]);
    var d = "M" + f(pts[0]);
    for (var i = 1; i < pts.length - 1; i++) {
      d += "Q" + f(pts[i]) + " " + f([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
    }
    return d + "L" + f(pts[pts.length - 1]);
  }

  function place(box, o) {
    if (o.type === "text") { var s = textSize(o); o.w = s.w; o.h = s.h; }
    box.style.left = o.x * scale + "px";
    box.style.top = o.y * scale + "px";
    box.style.width = o.w * scale + "px";
    box.style.height = o.h * scale + "px";
    if (o.type === "text") {
      var t = box.firstChild;
      t.style.font = cssFont(o, o.size * scale);
      t.style.lineHeight = LINE;
      t.style.color = o.color;
      // A little spare room, so the last letter is never cut off while typing.
      t.style.width = (o.w + o.size) * scale + "px";
      t.style.height = o.h * scale + "px";
    }
  }

  function drawObjects(v) {
    v.objs.textContent = "";
    v.page.objs.forEach(function (o) {
      var box = el("div", "pdfed-obj pdfed-obj--" + o.type, v.objs);
      box.dataset.id = o.id;
      if (o.type === "text") {
        var t = el("textarea", "", box);
        t.value = o.text;
        t.readOnly = true;
        t.tabIndex = -1;
        t.spellcheck = false;
        t.setAttribute("aria-label", "Text on the page");
        t.addEventListener("input", function () { o.text = t.value; place(box, o); });
        t.addEventListener("blur", function () { if (editing === o.id) finishText(); });
      } else if (o.type === "image") {
        var im = el("img", "", box);
        im.alt = "";
        im.draggable = false;
        im.src = images[o.img].url;
      } else if (o.type === "draw") {
        box.innerHTML = '<svg viewBox="0 0 ' + o.w + " " + o.h + '" preserveAspectRatio="none"><path d="' +
          strokePath(o.pts, 0, 0) + '" fill="none" stroke="' + o.color + '" stroke-width="' + o.size +
          '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      } else if (o.type === "rect") {
        box.style.border = Math.max(o.size * scale, 1) + "px solid " + o.color;
      } else {
        box.style.background = o.color;
      }
      place(box, o);
      if (sel === o.id) {
        box.classList.add("is-selected");
        if (o.type !== "draw") {
          var h = el("span", "pdfed-handle", box);
          h.dataset.handle = "1";
        }
      }
    });
  }

  function find(id) {
    for (var i = 0; i < pages.length; i++) {
      for (var j = 0; j < pages[i].objs.length; j++) {
        if (pages[i].objs[j].id === id) return { page: pages[i], obj: pages[i].objs[j], at: j, view: views[pages[i].id] };
      }
    }
    return null;
  }

  function select(id) {
    var before = sel && find(sel);
    sel = id;
    if (before) drawObjects(before.view);
    var now = id && find(id);
    if (now) {
      drawObjects(now.view);
      var o = now.obj;
      if (o.color) colorEl.value = o.color;
      if (o.size) sizeEl.value = Math.round(o.size);
      if (o.type === "text") { fontEl.value = o.font; boldEl.checked = o.bold; }
    }
    props();
    buttons();
  }

  function removeSelected() {
    var f = sel && find(sel);
    if (!f) return;
    editing = null;
    remember();
    // A changed line is a cover plus its new text: remove both together.
    f.page.objs = f.page.objs.filter(function (o) { return o.id !== f.obj.id && !(f.obj.pair && o.pair === f.obj.pair); });
    sel = null;
    drawObjects(f.view);
    props();
    buttons();
  }

  // Typing --------------------------------------------------------------------

  var textBefore = null;   // state to go back to if the typing is undone
  function editText(id, state) {
    finishText();
    select(id);
    var f = find(id);
    var box = f.view.objs.querySelector('[data-id="' + id + '"]'), t = box.firstChild;
    textBefore = { state: state || snap(), text: f.obj.text, isNew: !!state };
    editing = id;
    box.classList.add("is-editing");
    t.readOnly = false;
    t.focus({ preventScroll: true });
    t.setSelectionRange(t.value.length, t.value.length);
  }

  function finishText() {
    if (!editing) return;
    var f = find(editing), b = textBefore;
    editing = null;
    textBefore = null;
    if (!f) return;
    var empty = !f.obj.text.trim();
    if (empty && b.isNew && !f.obj.pair) {
      // Nothing was typed: leave no trace.
      f.page.objs.splice(f.at, 1);
      if (sel === f.obj.id) sel = null;
    } else if (b.isNew || b.text !== f.obj.text) {
      remember(b.state);
    }
    drawObjects(f.view);
    props();
    buttons();
  }

  // Changing words that are already in the PDF ------------------------------------

  function showLines(v) {
    if (v.linesAt === scale) return;
    v.linesAt = scale;
    v.lines.textContent = "";
    (v.found ? Promise.resolve(v.found) : readLines(v)).then(function (found) {
      v.found = found;
      if (tool !== "edit" || v.linesAt !== scale) return;
      v.lines.textContent = "";
      var changed = v.page.objs.map(function (o) { return o.line; });
      found.forEach(function (l) {
        if (changed.indexOf(lineKey(l)) !== -1) return;   // already changed
        var b = el("button", "pdfed-line", v.lines);
        b.type = "button";
        b.setAttribute("aria-label", "Change: " + l.text);
        b.style.left = l.x * scale + "px";
        b.style.top = (l.base - l.size * 0.95) * scale + "px";
        b.style.width = l.w * scale + "px";
        b.style.height = l.size * 1.25 * scale + "px";
        b.addEventListener("click", function () { changeLine(v, l); });
      });
      if (!found.length && pages.length === 1) {
        hintEl.textContent = "No words found on this page. It may be a scan, which is a picture. Use Cover and Text instead.";
      }
    });
  }

  function lineKey(l) { return Math.round(l.x) + "/" + Math.round(l.base); }

  // Join the small pieces of text a PDF is made of into lines.
  function readLines(v) {
    return doc.getPage(v.page.src + 1).then(function (pg) {
      var vp = pg.getViewport({ scale: 1 });
      return pg.getTextContent().then(function (tc) {
        var bits = [];
        tc.items.forEach(function (it) {
          if (!it.str || !it.str.trim()) return;
          var m = pdfjs.Util.transform(vp.transform, it.transform);
          if (Math.abs(Math.atan2(m[1], m[0])) > 0.02) return;   // only level text
          var style = tc.styles[it.fontName] || {};
          bits.push({ x: m[4], base: m[5], w: it.width, size: Math.hypot(m[2], m[3]), text: it.str,
            serif: /(^|[^-])serif/i.test(style.fontFamily || "") && !/sans/i.test(style.fontFamily || "") });
        });
        bits.sort(function (a, b) { return Math.abs(a.base - b.base) > 2 ? a.base - b.base : a.x - b.x; });
        var lines = [];
        bits.forEach(function (b) {
          var l = lines[lines.length - 1];
          var gap = l ? b.x - (l.x + l.w) : 0;
          if (l && Math.abs(l.base - b.base) < b.size * 0.25 && Math.abs(l.size - b.size) < b.size * 0.2 &&
            gap < b.size * 0.8 && gap > -b.size) {
            l.text += (gap > b.size * 0.15 && !/\s$/.test(l.text) && !/^\s/.test(b.text) ? " " : "") + b.text;
            l.w = Math.max(l.w, b.x + b.w - l.x);
          } else lines.push({ x: b.x, base: b.base, w: b.w, size: b.size, text: b.text, serif: b.serif });
        });
        return lines.filter(function (l) { return l.size > 2 && l.w > 1; });
      });
    }).catch(function () { return []; });
  }

  // The paper colour around a line, and the ink colour in it.
  function sample(v, x, y, w, h) {
    var out = { paper: "#ffffff", ink: "#111111" };
    if (!v.drawn) return out;
    var r = v.ratio, c = v.canvas;
    var X = clamp(Math.floor(x * r), 0, c.width - 1), Y = clamp(Math.floor(y * r), 0, c.height - 1);
    var W = clamp(Math.ceil(w * r), 1, c.width - X), H = clamp(Math.ceil(h * r), 1, c.height - Y);
    var px = c.getContext("2d").getImageData(X, Y, W, H).data, count = {}, best = null;
    var hex = function (i) {
      return "#" + [px[i], px[i + 1], px[i + 2]].map(function (n) { return ("0" + n.toString(16)).slice(-2); }).join("");
    };
    var i, k;
    for (i = 0; i < px.length; i += 4) {
      k = hex(i);
      count[k] = (count[k] || 0) + 1;
      if (!best || count[k] > count[best]) best = k;
    }
    out.paper = best;
    var p = [1, 3, 5].map(function (n) { return parseInt(best.slice(n, n + 2), 16); }), far = 90;
    for (i = 0; i < px.length; i += 4) {
      var dist = Math.abs(px[i] - p[0]) + Math.abs(px[i + 1] - p[1]) + Math.abs(px[i + 2] - p[2]);
      if (dist > far) { far = dist; out.ink = hex(i); }
    }
    return out;
  }

  function changeLine(v, l) {
    finishText();
    var before = snap(), pair = "c" + nextId++;
    var box = { x: l.x - 1, y: l.base - l.size * 0.95, w: l.w + 2, h: l.size * 1.22 };
    var col = sample(v, box.x, box.y, box.w, box.h);
    v.page.objs.push({ id: "o" + nextId++, type: "cover", pair: pair, line: lineKey(l), x: box.x, y: box.y, w: box.w, h: box.h, color: col.paper });
    var t = { id: "o" + nextId++, type: "text", pair: pair, x: l.x, y: l.base - l.size * BASE, text: l.text,
      size: l.size, color: col.ink, font: l.serif ? "serif" : "sans", bold: false };
    v.page.objs.push(t);
    setTool("select");
    editText(t.id, before);
  }

  // Pointer: drawing, moving, resizing -----------------------------------------

  function point(e, v) {
    var r = v.sheet.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / scale, 0, v.page.w), clamp((e.clientY - r.top) / scale, 0, v.page.h)];
  }

  var dragging = null;   // the drag in progress, so a pinch can cancel it

  function drag(e, target, move, end) {
    var id = e.pointerId, start = snap();
    try { target.setPointerCapture(id); } catch (x) { /* not supported for this pointer */ }
    var onMove = function (ev) { if (ev.pointerId === id) move(ev); };
    var stop = function () {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onEnd);
      target.removeEventListener("pointercancel", onEnd);
      dragging = null;
    };
    var onEnd = function (ev) {
      if (ev.pointerId !== id) return;
      stop();
      end(ev);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onEnd);
    target.addEventListener("pointercancel", onEnd);
    // A second finger means a pinch: undo whatever the first finger started.
    dragging = {
      cancel: function () {
        stop();
        try { target.releasePointerCapture(id); } catch (x) { /* already released */ }
        Array.prototype.forEach.call(pagesEl.querySelectorAll(".pdfed-live"), function (n) { n.remove(); });
        pages = JSON.parse(start);
        layout();
      }
    };
  }

  function sheetDown(e, v) {
    if (e.button > 0) return;
    var box = e.target.closest && e.target.closest(".pdfed-obj");
    if (box && editing === box.dataset.id) return;              // typing: leave the caret alone
    if (tool === "edit") { if (editing) finishText(); return; }
    if (box && (tool === "select" || (tool === "text" && box.classList.contains("pdfed-obj--text")))) {
      objectDown(e, v, box);
      return;
    }
    if (tool === "select") { finishText(); select(null); return; }
    e.preventDefault();

    var p = point(e, v), before;
    if (tool === "text") {
      if (editing) { finishText(); select(null); return; }      // a tap outside ends typing
      before = snap();
      var s = pref.text;
      var o = { id: "o" + nextId++, type: "text", x: p[0], y: Math.max(p[1] - s.size * 0.6, 0), text: "",
        size: s.size, color: s.color, font: s.font, bold: s.bold };
      v.page.objs.push(o);
      drawObjects(v);
      editText(o.id, before);
      return;
    }

    finishText();
    select(null);
    before = snap();
    if (tool === "draw") {
      var pts = [p], live = el("div", "pdfed-live", v.sheet), d = pref.draw;
      var redraw = function () {
        live.innerHTML = '<svg viewBox="0 0 ' + v.page.w + " " + v.page.h + '"><path d="' + strokePath(pts, 0, 0) +
          '" fill="none" stroke="' + d.color + '" stroke-width="' + d.size + '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      };
      redraw();
      drag(e, v.sheet, function (ev) {
        (ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev]).concat(ev).forEach(function (c) {
          var q = point(c, v), l = pts[pts.length - 1];
          if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.7) pts.push(q);
        });
        redraw();
      }, function () {
        live.remove();
        var half = d.size / 2 + 1;
        var xs = pts.map(function (q) { return q[0]; }), ys = pts.map(function (q) { return q[1]; });
        var x = Math.min.apply(null, xs) - half, y = Math.min.apply(null, ys) - half;
        v.page.objs.push({ id: "o" + nextId++, type: "draw", x: x, y: y,
          w: Math.max.apply(null, xs) + half - x, h: Math.max.apply(null, ys) + half - y,
          pts: pts.map(function (q) { return [+(q[0] - x).toFixed(2), +(q[1] - y).toFixed(2)]; }), color: d.color, size: d.size });
        remember(before);
        drawObjects(v);
      });
      return;
    }

    // Highlight, box and cover are all dragged out as a rectangle.
    var r = { id: "o" + nextId++, type: tool, x: p[0], y: p[1], w: 0, h: 0, color: pref[tool].color };
    if (tool === "rect") r.size = pref.rect.size;
    v.page.objs.push(r);
    drawObjects(v);
    drag(e, v.sheet, function (ev) {
      var q = point(ev, v);
      r.x = Math.min(p[0], q[0]);
      r.y = Math.min(p[1], q[1]);
      r.w = Math.abs(p[0] - q[0]);
      r.h = Math.abs(p[1] - q[1]);
      place(v.objs.lastChild, r);
    }, function () {
      if (r.w < 3 || r.h < 3) v.page.objs.pop(); else remember(before);
      drawObjects(v);
    });
  }

  function objectDown(e, v, box) {
    e.preventDefault();
    var id = box.dataset.id, handle = e.target.dataset.handle, was = sel === id;
    if (editing) finishText();
    if (!was) select(id);
    var f = find(id);
    if (!f) return;
    var o = f.obj, p = point(e, v), from = JSON.parse(JSON.stringify(o)), before = snap(), moved = false;
    root.focus && document.activeElement && document.activeElement.blur && document.activeElement.blur();
    drag(e, v.sheet, function (ev) {
      var q = point(ev, v), dx = q[0] - p[0], dy = q[1] - p[1];
      if (!moved && Math.hypot(dx, dy) * scale < 4) return;
      moved = true;
      if (!handle) {
        o.x = clamp(from.x + dx, 4 - o.w, v.page.w - 4);
        o.y = clamp(from.y + dy, 4 - o.h, v.page.h - 4);
      } else if (o.type === "text") {
        o.size = clamp(from.size * (from.h + dy) / from.h, 4, 200);
        sizeEl.value = Math.round(o.size);
      } else if (o.type === "image") {
        var k = Math.max((from.w + dx) / from.w, 12 / from.w);
        o.w = from.w * k;
        o.h = from.h * k;
      } else {
        o.w = Math.max(from.w + dx, 4);
        o.h = Math.max(from.h + dy, 4);
      }
      var now = v.objs.querySelector('[data-id="' + id + '"]');
      if (now) place(now, o);
    }, function () {
      if (moved) remember(before);
      else if (o.type === "text" && (was || tool === "text")) editText(id);   // tap again to type
    });
  }

  // Tools and settings ------------------------------------------------------------

  function kind() {
    var f = sel && find(sel);
    return f ? f.obj.type : tool === "select" || tool === "edit" ? null : tool;
  }

  function props() {
    var k = kind();
    var s = sel ? find(sel) : null, from = s ? s.obj : pref[k];
    root.classList.toggle("is-text", k === "text");
    colorEl.disabled = !from || !from.color;
    sizeEl.disabled = !from || !from.size;
  }

  function setTool(t) {
    if (editing) finishText();
    tool = t;
    select(null);
    var s = pref[t];
    if (s) {
      colorEl.value = s.color;
      if (s.size) sizeEl.value = s.size;
    }
    root.dataset.tool = t;
    Array.prototype.forEach.call(root.querySelectorAll(".pdfed-tool"), function (b) {
      b.setAttribute("aria-pressed", b.dataset.tool === t ? "true" : "false");
    });
    hintEl.textContent = HINT[t];
    pages.forEach(function (p) {
      var v = views[p.id];
      if (!v) return;
      if (t === "edit") showLines(v); else { v.lines.textContent = ""; v.linesAt = 0; }
    });
    props();
  }

  // A setting changes the selected object, or the next one to be added.
  function setting(name, value) {
    var f = sel && find(sel), k = kind();
    if (f) {
      if (f.obj[name] === undefined || f.obj[name] === value) return;
      if (editing === f.obj.id) {
        // Keep typing: the change becomes part of the same undo step.
        textBefore.text = null;
      } else remember();
      f.obj[name] = value;
      if (name === "size" && f.obj.type === "draw") f.obj.size = value;
      var box = f.view.objs.querySelector('[data-id="' + f.obj.id + '"]');
      if (editing === f.obj.id) place(box, f.obj); else drawObjects(f.view);
    }
    if (k && pref[k] && pref[k][name] !== undefined) pref[k][name] = value;
  }

  colorEl.addEventListener("change", function () { setting("color", colorEl.value); });
  sizeEl.addEventListener("input", function () {
    var n = parseFloat(sizeEl.value);
    if (n >= 1 && n <= 200) setting("size", n);
  });
  fontEl.addEventListener("change", function () { setting("font", fontEl.value); });
  boldEl.addEventListener("change", function () { setting("bold", boldEl.checked); });

  // Choosing a setting must not end typing before it is applied.
  root.querySelector(".pdfed-props").addEventListener("mousedown", function (e) {
    if (editing && /^(LABEL|SPAN|DIV)$/.test(e.target.tagName)) e.preventDefault();
  });

  // Pictures and signature ----------------------------------------------------------

  // The page most in view, so a new picture lands where the person is looking.
  function currentView() {
    var mid = window.innerHeight / 2, best = null, dist = Infinity;
    pages.forEach(function (p) {
      var r = views[p.id].sheet.getBoundingClientRect();
      var d = r.top > mid ? r.top - mid : r.bottom < mid ? mid - r.bottom : 0;
      if (d < dist) { dist = d; best = views[p.id]; }
    });
    return best;
  }

  function addCanvas(c, type, share) {
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) { if (b) resolve(b); else reject(new Error("no image")); }, type, 0.92);
    }).then(function (blob) {
      return blob.arrayBuffer().then(function (buf) {
        var id = "i" + nextId++;
        images[id] = { url: URL.createObjectURL(blob), bytes: new Uint8Array(buf), type: type };
        var v = currentView(), p = v.page;
        var k = Math.min(p.w * share / c.width, p.h * share / c.height);
        var w = c.width * k, h = c.height * k;
        var r = v.sheet.getBoundingClientRect();
        var y = clamp((window.innerHeight / 2 - r.top) / scale - h / 2, 0, Math.max(p.h - h, 0));
        remember();
        var o = { id: "o" + nextId++, type: "image", img: id, x: (p.w - w) / 2, y: y, w: w, h: h };
        p.objs.push(o);
        setTool("select");
        select(o.id);
      });
    });
  }

  function addPicture(file) {
    if (!file) return;
    fail("");
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function () {
      var w = im.naturalWidth || 600, h = im.naturalHeight || 600;
      var k = Math.min(1, 2400 / Math.max(w, h));
      var c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      addCanvas(c, file.type === "image/jpeg" ? "image/jpeg" : "image/png", signing ? 0.3 : 0.5)
        .catch(function () { fail("That picture couldn't be added."); });
      signing = false;
    };
    im.onerror = function () { URL.revokeObjectURL(url); fail("That file couldn't be opened as a picture."); };
    im.src = url;
  }

  var pad = $("e-pad"), ink = pad.getContext("2d"), inked = false;
  function clearPad() {
    ink.clearRect(0, 0, pad.width, pad.height);
    inked = false;
    $("e-sign-ok").disabled = true;
  }
  pad.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    var at = function (ev) {
      var r = pad.getBoundingClientRect();
      return [(ev.clientX - r.left) * pad.width / r.width, (ev.clientY - r.top) * pad.height / r.height];
    };
    var last = at(e);
    ink.lineWidth = 7;
    ink.lineCap = ink.lineJoin = "round";
    ink.strokeStyle = "#12245b";
    var line = function (q) {
      ink.beginPath();
      ink.moveTo(last[0], last[1]);
      ink.lineTo(q[0], q[1]);
      ink.stroke();
      last = q;
    };
    line([last[0] + 0.1, last[1]]);
    inked = true;
    $("e-sign-ok").disabled = false;
    drag(e, pad, function (ev) { line(at(ev)); }, function () {});
  });

  function addSignature() {
    if (!inked) return;
    // Cut away the empty space around the signature.
    var d = ink.getImageData(0, 0, pad.width, pad.height).data;
    var x0 = pad.width, y0 = pad.height, x1 = 0, y1 = 0;
    for (var y = 0; y < pad.height; y++) {
      for (var x = 0; x < pad.width; x++) {
        if (d[(y * pad.width + x) * 4 + 3]) {
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
    }
    var c = document.createElement("canvas");
    c.width = x1 - x0 + 9;
    c.height = y1 - y0 + 9;
    c.getContext("2d").drawImage(pad, 4 - x0, 4 - y0);
    $("e-sign").close();
    addCanvas(c, "image/png", 0.3).catch(function () { fail("The signature couldn't be added."); });
  }

  // Saving ------------------------------------------------------------------------

  function rgb(hex) {
    var n = [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; });
    return window.PDFLib.rgb(n[0], n[1], n[2]);
  }

  // Letters the standard PDF fonts don't have (Nepali, for example) are saved as a sharp picture.
  function textPicture(o) {
    var k = 5, s = textSize(o), c = document.createElement("canvas"), room = o.size * 0.3;
    c.width = Math.ceil((s.w + room * 2) * k);
    c.height = Math.ceil((s.h + room * 2) * k);
    var x = c.getContext("2d");
    x.scale(k, k);
    x.font = cssFont(o, o.size);
    x.fillStyle = o.color;
    o.text.split("\n").forEach(function (l, i) { x.fillText(l, room, room + o.size * (i * LINE + BASE)); });
    return new Promise(function (resolve) { c.toBlob(resolve, "image/png"); })
      .then(function (b) { return b.arrayBuffer(); })
      .then(function (b) { return { bytes: b, x: o.x - room, y: o.y - room, w: c.width / k, h: c.height / k }; });
  }

  function buildPdf() {
    var L = window.PDFLib, out, fonts = {}, embedded = {};
    var inOrder = pages.every(function (p, i) { return !i || pages[i - 1].src < p.src; });

    return L.PDFDocument.load(bytes.slice(), { updateMetadata: false }).then(function (src) {
      if (inOrder) {
        // Keep the original file, with its links and form boxes, and drop the deleted pages.
        var keep = {};
        pages.forEach(function (p) { keep[p.src] = true; });
        for (var i = src.getPageCount() - 1; i >= 0; i--) if (!keep[i]) src.removePage(i);
        out = src;
        return;
      }
      return L.PDFDocument.create().then(function (n) {
        out = n;
        return n.copyPages(src, pages.map(function (p) { return p.src; }));
      }).then(function (list) { list.forEach(function (p) { out.addPage(p); }); });
    }).then(function () {
      var chain = Promise.resolve();
      pages.forEach(function (p, i) {
        if (p.objs.length) chain = chain.then(function () { return stamp(out.getPage(i), p); });
      });
      return chain;
    }).then(function () { return out.save(); });

    function font(o) {
      var F = L.StandardFonts;
      var name = o.font === "serif" ? (o.bold ? F.TimesRomanBold : F.TimesRoman) : (o.bold ? F.HelveticaBold : F.Helvetica);
      return fonts[name] || (fonts[name] = out.embedFont(name));
    }

    function stamp(page, p) {
      return doc.getPage(p.src + 1).then(function (pg) {
        // Work in the page as it is seen, whatever its rotation or crop.
        var m = pg.getViewport({ scale: 1 }).transform, H = p.h;
        var det = m[0] * m[3] - m[1] * m[2];
        var a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
        var e = (m[2] * m[5] - m[3] * m[4]) / det, f = (m[1] * m[4] - m[0] * m[5]) / det;
        page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(a, b, -c, -d, c * H + e, d * H + f));
        var chain = Promise.resolve();
        p.objs.forEach(function (o) { chain = chain.then(function () { return one(page, o, H); }); });
        return chain.then(function () { page.pushOperators(L.popGraphicsState()); });
      });
    }

    function one(page, o, H) {
      var base = { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h };
      if (o.type === "cover" || o.type === "highlight") {
        base.color = rgb(o.color);
        if (o.type === "highlight") base.blendMode = L.BlendMode.Multiply;
        page.drawRectangle(base);
        return;
      }
      if (o.type === "rect") {
        // The line is drawn inside the edges, as it is on screen.
        var s = Math.min(o.size, o.w, o.h);
        page.drawRectangle({ x: o.x + s / 2, y: base.y + s / 2, width: o.w - s, height: o.h - s, borderColor: rgb(o.color), borderWidth: s });
        return;
      }
      if (o.type === "draw") {
        page.drawSvgPath(strokePath(o.pts, o.x, o.y), { x: 0, y: H, borderColor: rgb(o.color), borderWidth: o.size,
          borderLineCap: L.LineCapStyle.Round });
        return;
      }
      if (o.type === "image") {
        var im = images[o.img];
        embedded[o.img] = embedded[o.img] || (im.type === "image/jpeg" ? out.embedJpg(im.bytes) : out.embedPng(im.bytes));
        return embedded[o.img].then(function (pic) { page.drawImage(pic, base); });
      }
      if (!o.text.trim()) return;
      return font(o).then(function (ft) {
        var lines = o.text.replace(/\t/g, "    ").split("\n");
        try { lines.forEach(function (l) { ft.encodeText(l); }); } catch (x) {
          return textPicture(o).then(function (t) {
            return out.embedPng(t.bytes).then(function (pic) {
              page.drawImage(pic, { x: t.x, y: H - t.y - t.h, width: t.w, height: t.h });
            });
          });
        }
        lines.forEach(function (l, i) {
          if (l) page.drawText(l, { x: o.x, y: H - o.y - o.size * (i * LINE + BASE), size: o.size, font: ft, color: rgb(o.color) });
        });
      });
    }
  }

  function save() {
    finishText();
    fail("");
    var btn = $("e-save");
    btn.disabled = true;
    btn.textContent = "Saving…";
    buildPdf().then(function (data) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
      a.download = fileName.replace(/\.pdf$/i, "") + "-edited.pdf";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      dirty = false;
      hintEl.textContent = "Saved as " + a.download + ". You can keep editing and save again.";
    }).catch(function (e) {
      fail("The PDF couldn't be saved. " + (e && e.message ? "(" + e.message + ")" : ""));
    }).then(function () {
      btn.disabled = false;
      btn.textContent = "Save PDF";
    });
  }

  // Preview: the finished file in the same viewer as the other PDF tools.
  var viewer = window.PdfViewer($("e-view")), shown = null;
  $("e-show").addEventListener("click", function () {
    finishText();
    fail("");
    var btn = this;
    btn.disabled = true;
    buildPdf().then(function (data) {
      if (shown) URL.revokeObjectURL(shown);
      var blob = new Blob([data], { type: "application/pdf" }), name = fileName.replace(/\.pdf$/i, "") + "-edited.pdf";
      shown = URL.createObjectURL(blob);
      $("e-preview").showModal();
      return viewer.open(blob, { title: name, download: { href: shown, name: name } });
    }).catch(function () { $("e-preview").close(); fail("The preview couldn't be made."); })
      .then(function () { btn.disabled = false; });
  });
  $("e-back").addEventListener("click", function () { $("e-preview").close(); });
  $("e-preview").addEventListener("close", function () { viewer.close(); });

  // Events ------------------------------------------------------------------------

  var drop = $("e-drop");
  $("e-file").addEventListener("change", function () { openFile(this.files[0]); });
  ["dragenter", "dragover"].forEach(function (n) {
    drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
  });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("is-over");
    openFile(e.dataTransfer.files[0]);
  });

  root.querySelector(".pdfed-tools").addEventListener("click", function (e) {
    var b = e.target.closest(".pdfed-tool");
    if (!b) return;
    fail("");
    if (b.dataset.tool === "image") { finishText(); signing = false; $("e-pic").click(); return; }
    if (b.dataset.tool === "sign") { finishText(); clearPad(); $("e-sign").showModal(); return; }
    setTool(b.dataset.tool);
  });
  $("e-pic").addEventListener("change", function () { addPicture(this.files[0]); this.value = ""; });
  $("e-sign-ok").addEventListener("click", addSignature);
  $("e-sign-clear").addEventListener("click", clearPad);
  $("e-sign-cancel").addEventListener("click", function () { $("e-sign").close(); });
  $("e-sign-pic").addEventListener("click", function () { $("e-sign").close(); signing = true; $("e-pic").click(); });

  $("e-undo").addEventListener("click", function () { restore(past, future); });
  $("e-redo").addEventListener("click", function () { restore(future, past); });
  $("e-remove").addEventListener("click", removeSelected);
  $("e-save").addEventListener("click", save);
  function setZoom(z) { finishText(); zoom = clamp(z, 0.5, 4); layout(); }

  // Two fingers zoom and move the pages (js/pinch-zoom.js) instead of writing.
  var touches = {};
  pagesEl.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "touch") return;
    touches[e.pointerId] = true;
    if (Object.keys(touches).length < 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (dragging) dragging.cancel();
    finishText();
  }, true);
  ["pointerup", "pointercancel"].forEach(function (t) {
    window.addEventListener(t, function (e) { delete touches[e.pointerId]; }, true);
  });
  if (window.PinchZoom) {
    window.PinchZoom(pagesEl, {
      zoom: function () { return zoom; },
      zoomTo: setZoom,
      min: 0.5,
      max: 4,
      live: function () { return doc ? pagesEl : null; },
      content: function (x, y) {
        var hit = document.elementFromPoint(x, y);
        var page = hit && hit.closest && hit.closest(".pdfed-page");
        return page && pagesEl.contains(page) ? page : pagesEl.querySelector(".pdfed-page");
      },
      scrollBy: function (dx, dy) { pagesEl.scrollLeft += dx; window.scrollBy(0, dy); }
    });
  }
  $("e-in").addEventListener("click", function () { setZoom(zoom * 1.25); });
  $("e-out").addEventListener("click", function () { setZoom(zoom / 1.25); });
  $("e-close").addEventListener("click", function () {
    if (dirty && !window.confirm("Close this PDF? Changes you haven't saved will be lost.")) return;
    closeDoc();
  });

  document.addEventListener("keydown", function (e) {
    if (!doc || $("e-sign").open || $("e-preview").open) return;
    if (e.key === "Escape") { finishText(); select(null); return; }
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.readOnly;
    if (typing) return;
    var mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) restore(future, past); else restore(past, future); return; }
    if (mod && k === "y") { e.preventDefault(); restore(future, past); return; }
    var f = sel && find(sel);
    if (!f) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeSelected(); return; }
    var step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    remember();
    f.obj.x += step[0] * (e.shiftKey ? 10 : 1);
    f.obj.y += step[1] * (e.shiftKey ? 10 : 1);
    drawObjects(f.view);
  });

  var wide = window.innerWidth, timer;
  window.addEventListener("resize", function () {
    if (!doc || window.innerWidth === wide) return;   // phones resize when the keyboard opens
    wide = window.innerWidth;
    clearTimeout(timer);
    timer = setTimeout(function () { finishText(); measureView(); layout(); }, 150);
  });
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
})();
