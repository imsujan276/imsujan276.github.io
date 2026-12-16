/* Page viewer shared by all the PDF tools: one or two pages at a time, with
   arrows, page number, small pages, zoom, full screen and download.
   Pages are drawn with pdf.js (Apache 2.0). Everything stays in the browser.
   Pinch to zoom comes from js/pinch-zoom.js, loaded before this file.

   var v = PdfViewer(element, options);
   v.open(blob, { title, download: { href, name } })  show a PDF
   v.refresh()                                        options changed, draw again
   v.close()                                          hide it

   options (all optional):
     rotation(n)  extra degrees to turn page n, for a live preview
     marked(n)    true if page n should be highlighted in the small pages
     action       { label(n), run(n) }: a button about the page on screen      */
(function () {
  "use strict";

  var VENDOR = "/js/vendor/pdfjs/";
  var lib = null;
  var ICON = {
    prev: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    book: "M12 6v14M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1z",
    out: "M5 12h14",
    "in": "M12 5v14M5 12h14",
    full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
    save: "M12 4v11M7 11l5 5 5-5M5 20h14"
  };
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function load() {
    if (!lib) {
      lib = import(VENDOR + "pdf.min.mjs").then(function (m) {
        m.GlobalWorkerOptions.workerSrc = VENDOR + "pdf.worker.min.mjs";
        return m;
      });
      lib.catch(function () { lib = null; });   // allow another try, for example when back online
    }
    return lib;
  }

  // Opens a PDF safely: scripts inside the file are never run.
  function read(source) {
    return Promise.all([load(), source.arrayBuffer ? source.arrayBuffer() : source.slice().buffer]).then(function (r) {
      return r[0].getDocument({
        data: new Uint8Array(r[1]), isEvalSupported: false, standardFontDataUrl: VENDOR + "standard_fonts/"
      }).promise;
    });
  }

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  function PdfViewer(host, opt) {
    opt = opt || {};
    var doc = null, at = 1, zoom = 1, two = false, job = 0, opening = 0, seen = null;

    host.hidden = true;
    host.classList.add("pv");
    host.tabIndex = 0;
    host.setAttribute("role", "region");
    host.setAttribute("aria-label", "PDF pages");

    var title = el("p", "pv-title", host);
    var main = el("div", "pv-main", host);
    var thumbs = el("div", "pv-thumbs", main);
    thumbs.hidden = true;
    var stage = el("div", "pv-stage", main);
    var spread = el("div", "pv-spread", stage);

    function button(name, label, parent, run, cls) {
      var b = el("button", "pv-btn " + (cls || ""), parent);
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.title = label;
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[name] + '"/></svg>';
      b.addEventListener("click", run);
      return b;
    }

    var prevBig = button("prev", "Previous page", main, function () { step(-1); }, "pv-side pv-side--prev");
    var nextBig = button("next", "Next page", main, function () { step(1); }, "pv-side pv-side--next");

    var bar = el("div", "pv-bar", host);
    var bThumb = button("grid", "Show all pages", bar, function () { showThumbs(thumbs.hidden); });
    var bTwo = button("book", "Two pages side by side", bar, function () {
      two = !two;
      bTwo.setAttribute("aria-pressed", two ? "true" : "false");
      draw(0);
    }, "pv-two");
    el("span", "pv-sep", bar);
    button("prev", "Previous page", bar, function () { step(-1); });
    var count = el("label", "pv-count", bar);
    var box = el("input", "", count);
    box.type = "text";
    box.inputMode = "numeric";
    box.setAttribute("aria-label", "Page number");
    var total = el("span", "", count);
    button("next", "Next page", bar, function () { step(1); });
    el("span", "pv-sep", bar);
    button("out", "Zoom out", bar, function () { setZoom(zoom / 1.3); });
    button("in", "Zoom in", bar, function () { setZoom(zoom * 1.3); });
    var bFull = button("full", "Full screen", bar, full, "pv-full");
    var save = el("a", "pv-btn pv-save", bar);
    save.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON.save + '"/></svg>';
    save.setAttribute("aria-label", "Download");
    save.title = "Download";
    save.hidden = true;
    if (!host.requestFullscreen) bFull.hidden = true;      // iPhones have no full screen for pages

    var act = null;
    if (opt.action) {
      act = el("button", "btn btn--sm btn--ghost pv-act", host);
      act.type = "button";
      act.addEventListener("click", function () { opt.action.run(at); refresh(); });
    }

    // Which pages are on screen when page n is shown. In a pair, page 1 is the cover.
    function group(n) {
      if (!two || n === 1) return [n];
      var left = n % 2 ? n - 1 : n;
      return left < doc.numPages ? [left, left + 1] : [left];
    }

    function viewport(pg, n, scale) {
      var extra = opt.rotation ? opt.rotation(n) || 0 : 0;
      return pg.getViewport({ scale: scale, rotation: (pg.rotate + extra) % 360 });
    }

    function paint(pg, n, scale) {
      var one = viewport(pg, n, 1);
      var r = Math.min(scale * Math.min(window.devicePixelRatio || 1, 2), Math.sqrt(14e6 / (one.width * one.height)));
      var vp = viewport(pg, n, r), c = document.createElement("canvas");
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      c.style.width = one.width * scale + "px";
      c.style.height = one.height * scale + "px";
      return pg.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise.then(function () { return c; });
    }

    // Draw the current page. `way` is -1 or 1 when turning, so the page slides in from that side.
    function draw(way) {
      if (!doc) return Promise.resolve();
      var mine = ++job, list = group(at), d = doc;
      labels();
      return Promise.all(list.map(function (n) { return d.getPage(n); })).then(function (pgs) {
        if (mine !== job) return;
        var w = 0, h = 0;
        pgs.forEach(function (p, i) {
          var v = viewport(p, list[i], 1);
          w += v.width;
          h = Math.max(h, v.height);
        });
        var roomW = stage.clientWidth - (stage.clientWidth < 560 ? 20 : 120), roomH = stage.clientHeight - 36;
        var scale = Math.max(Math.min(roomW / w, roomH / h), 0.05) * zoom;
        return Promise.all(pgs.map(function (p, i) { return paint(p, list[i], scale); })).then(function (cs) {
          if (mine !== job) return;
          spread.textContent = "";
          cs.forEach(function (c) { spread.appendChild(c); });
          spread.classList.remove("pv-from-left", "pv-from-right");
          if (way && !calm) {
            void spread.offsetWidth;      // restart the animation
            spread.classList.add(way > 0 ? "pv-from-right" : "pv-from-left");
          }
        });
      }).catch(function () { /* a page that can't be drawn is left out */ });
    }

    function labels() {
      var list = group(at), last = list[list.length - 1];
      box.value = list.join("-");
      box.size = Math.max(box.value.length, 2);
      total.textContent = "/ " + doc.numPages;
      prevBig.disabled = list[0] === 1;
      nextBig.disabled = last === doc.numPages;
      bar.querySelectorAll('[aria-label="Previous page"]')[0].disabled = prevBig.disabled;
      bar.querySelectorAll('[aria-label="Next page"]')[0].disabled = nextBig.disabled;
      if (act) act.textContent = opt.action.label(at) || "";
      if (act) act.hidden = !act.textContent;
      Array.prototype.forEach.call(thumbs.children, function (t, i) {
        t.classList.toggle("is-on", list.indexOf(i + 1) !== -1);
        t.classList.toggle("is-marked", !!(opt.marked && opt.marked(i + 1)));
      });
    }

    function go(n, way) {
      if (!doc) return;
      n = Math.max(1, Math.min(doc.numPages, n));
      way = way || (n > at ? 1 : n < at ? -1 : 0);
      at = n;
      stage.scrollTop = 0;
      draw(way);
      var t = thumbs.children[n - 1];
      if (t && !thumbs.hidden) thumbs.scrollTop = t.offsetTop - thumbs.clientHeight / 2 + t.offsetHeight / 2;
    }

    function step(d) {
      if (!doc) return;
      var list = group(at);
      var n = d > 0 ? list[list.length - 1] + 1 : list[0] - 1;
      if (n >= 1 && n <= doc.numPages) go(n, d);
    }

    function setZoom(z) {
      zoom = Math.max(1, Math.min(5, z));
      if (zoom < 1.05) zoom = 1;
      host.classList.toggle("pv--zoomed", zoom > 1);
      return draw(0);
    }

    function full() {
      if (document.fullscreenElement) document.exitFullscreen();
      else host.requestFullscreen().catch(function () { /* refused by the browser */ });
    }

    // Small pages are drawn only when they scroll into view.
    function showThumbs(on) {
      thumbs.hidden = !on;
      bThumb.setAttribute("aria-pressed", on ? "true" : "false");
      if (on && !thumbs.children.length) {
        for (var i = 1; i <= doc.numPages; i++) (function (n) {
          var b = el("button", "pv-thumb", thumbs);
          b.type = "button";
          b.setAttribute("aria-label", "Go to page " + n);
          el("span", "pv-thumb__img", b);
          el("span", "", b).textContent = n;
          b.addEventListener("click", function () { go(n); });
          b.drawThumb = function () {
            var d = doc;
            d.getPage(n).then(function (pg) {
              var v = viewport(pg, n, 1);
              return paint(pg, n, Math.min(96 / v.width, 124 / v.height)).then(function (c) {
                if (d === doc) b.firstChild.replaceChildren(c);
              });
            }).catch(function () { /* stays blank */ });
          };
        })(i);
        seen = new IntersectionObserver(function (list) {
          list.forEach(function (en) {
            if (!en.isIntersecting) return;
            seen.unobserve(en.target);
            en.target.drawThumb();
          });
        }, { root: thumbs, rootMargin: "200px" });
        Array.prototype.forEach.call(thumbs.children, function (t) { seen.observe(t); });
      }
      go(at);
    }

    function clearThumbs() {
      if (seen) seen.disconnect();
      seen = null;
      thumbs.textContent = "";
    }

    function refresh() {
      if (!doc) return;
      draw(0);
      if (opt.rotation && seen) {
        Array.prototype.forEach.call(thumbs.children, function (t) { seen.unobserve(t); seen.observe(t); });
      }
    }

    function open(source, info) {
      info = info || {};
      var mine = ++opening;
      return read(source).then(function (d) {
        if (mine !== opening) { d.destroy(); return null; }
        if (doc) doc.destroy();
        clearThumbs();
        doc = d;
        at = 1;
        zoom = 1;
        host.classList.remove("pv--zoomed");
        title.textContent = info.title || "";
        title.hidden = !info.title;
        save.hidden = !info.download;
        if (info.download) {
          save.href = info.download.href;
          save.setAttribute("download", info.download.name);
        }
        host.hidden = false;
        host.classList.toggle("pv--single", d.numPages === 1);
        if (!thumbs.hidden) showThumbs(true);
        return draw(0).then(function () { return d.numPages; });
      });
    }

    function close() {
      opening++;
      job++;
      if (doc) doc.destroy();
      doc = null;
      clearThumbs();
      spread.textContent = "";
      host.hidden = true;
    }

    box.addEventListener("focus", function () { box.value = at; box.select(); });
    box.addEventListener("change", function () { var n = parseInt(box.value, 10); if (n) go(n); else labels(); });
    box.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); box.blur(); } });
    box.addEventListener("blur", function () { if (doc) labels(); });

    host.addEventListener("keydown", function (e) {
      if (!doc || e.target === box) return;
      var d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (d) { e.preventDefault(); step(d); }
      else if (e.key === "Home") { e.preventDefault(); go(1); }
      else if (e.key === "End") { e.preventDefault(); go(doc.numPages); }
      else if (e.key === "+" || e.key === "=") setZoom(zoom * 1.3);
      else if (e.key === "-") setZoom(zoom / 1.3);
    });

    // Swipe to turn the page, unless the page is zoomed in and being moved around.
    var from = null;
    stage.addEventListener("touchstart", function (e) {
      from = e.touches.length === 1 && zoom === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
    }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (!from) return;
      var dx = e.changedTouches[0].clientX - from[0], dy = e.changedTouches[0].clientY - from[1];
      from = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });

    // Pinch to zoom, double tap, and trackpad pinch (js/pinch-zoom.js).
    if (window.PinchZoom) {
      window.PinchZoom(stage, {
        zoom: function () { return zoom; },
        zoomTo: setZoom,
        min: 1,
        max: 5,
        live: function () { return doc ? spread : null; },
        content: function () { return doc && spread.firstChild ? spread : null; },
        scrollBy: function (dx, dy) { stage.scrollLeft += dx; stage.scrollTop += dy; },
        doubleTap: true
      });
    }

    // With a mouse, drag a zoomed-in page to move it around.
    stage.addEventListener("mousedown", function (e) {
      if (zoom === 1 || e.button !== 0) return;
      e.preventDefault();
      var x = e.clientX, y = e.clientY, l = stage.scrollLeft, t = stage.scrollTop;
      stage.classList.add("is-dragging");
      var move = function (ev) { stage.scrollLeft = l - (ev.clientX - x); stage.scrollTop = t - (ev.clientY - y); };
      var up = function () {
        stage.classList.remove("is-dragging");
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
      };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    });

    var timer, width = 0;
    function resized() {
      if (!doc || stage.clientWidth === width) return;
      width = stage.clientWidth;
      clearTimeout(timer);
      timer = setTimeout(function () { draw(0); }, 120);
    }
    window.addEventListener("resize", resized);
    document.addEventListener("fullscreenchange", function () { width = 0; setTimeout(resized, 60); });

    return { open: open, close: close, refresh: refresh, go: go, page: function () { return at; },
      isOpen: function () { return !!doc; } };
  }

  PdfViewer.load = load;
  PdfViewer.read = read;
  window.PdfViewer = PdfViewer;
})();
