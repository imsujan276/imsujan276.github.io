/* Image resizer: up to 10 pictures at once, to new pixel sizes or a percentage,
   with crop / pad / stretch when the shape changes. Runs in the browser. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("ir-file");
  if (!fileEl) return;

  var drop = $("ir-drop"), wEl = $("ir-w"), hEl = $("ir-h"), pctEl = $("ir-pct"), lockEl = $("ir-lock");
  var modePx = $("ir-mode-px"), modePct = $("ir-mode-pct"), fitEl = $("ir-fit"), formatEl = $("ir-format");
  var qEl = $("ir-q"), bgEl = $("ir-bg"), errorEl = $("ir-error"), noteEl = $("ir-note"), listEl = $("ir-list");
  var picked = window.PickedList(drop, { results: $("ir-stats"), max: 10, onRemove: function (it) { drop1(it); } });

  var EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  var MAX_FILES = 10, MAX_SIDE = 10000, MAX_AREA = 50000000;

  var items = [];      // { id, img, blob, url, name, type, w, h, out, outUrl, row }
  var nextId = 1, runId = 0, timer = null;
  var lead = "w";      // which side the person typed last

  var webpOK = (function () {
    try {
      var c = document.createElement("canvas");
      c.width = c.height = 1;
      return c.toDataURL("image/webp").indexOf("data:image/webp") === 0;
    } catch (e) { return false; }
  })();

  function fmtBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("decode")); };
      img.src = url;
    });
  }

  function encode(canvas, type, q) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error("encode")); }, type, q);
    });
  }

  function outType(it) {
    if (formatEl.value !== "same") return formatEl.value;
    if (it.type === "image/jpeg" || it.type === "image/png") return it.type;
    return it.type === "image/webp" && webpOK ? "image/webp" : "image/png";
  }

  // What the person asked for: { pct } or { w, h } (one may be missing when shapes are kept).
  function wanted() {
    if (modePct.checked) {
      if (!pctEl.value.trim() && !pctEl.validity.badInput) return { wait: true };
      var p = parseFloat(pctEl.value);
      return p > 0 && p <= 1000 ? { pct: p } : { err: "Enter a percentage between 1 and 1000." };
    }
    var w = parseInt(wEl.value, 10), h = parseInt(hEl.value, 10);
    var bad = function (e, n) { return (e.value.trim() !== "" || e.validity.badInput) && !(n > 0); };
    if (bad(wEl, w) || bad(hEl, h)) return { err: "Use whole numbers of at least 1 for the size." };
    if (lockEl.checked) {
      var first = lead === "h" ? h : w, other = lead === "h" ? w : h;
      if (!first && !other) return { wait: true };
      return lead === "h" ? (h ? { h: h } : { w: w }) : (w ? { w: w } : { h: h });
    }
    return w && h ? { w: w, h: h } : { wait: true };
  }

  function sizeFor(it, t) {
    var w, h;
    if (t.pct) { w = it.w * t.pct / 100; h = it.h * t.pct / 100; }
    else if (t.w && t.h) { w = t.w; h = t.h; }
    else if (t.w) { w = t.w; h = t.w * it.h / it.w; }
    else { h = t.h; w = t.h * it.w / it.h; }
    return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)), exact: !!(t.w && t.h) };
  }

  function syncFields() {
    var pct = modePct.checked;
    pctEl.disabled = !pct;
    wEl.disabled = hEl.disabled = lockEl.disabled = pct;
    qEl.disabled = items.length > 0 && items.every(function (it) { return outType(it) === "image/png"; });
    $("ir-q-val").textContent = qEl.value;
    $("ir-clear").disabled = !items.length;
    // With several pictures of different shapes, the second side depends on each picture.
    var many = items.length > 1 && lockEl.checked && !pct;
    wEl.placeholder = many && lead === "h" ? "Worked out" : "e.g. 800";
    hEl.placeholder = many && lead === "w" ? "Worked out" : "e.g. 600";
  }

  function totals() {
    var done = items.filter(function (it) { return it.out; });
    var sum = function (f) { return items.reduce(function (t, it) { return t + f(it); }, 0); };
    $("ir-count").textContent = items.length || "-";
    $("ir-before").textContent = items.length ? fmtBytes(sum(function (it) { return it.blob.size; })) : "-";
    $("ir-after").textContent = items.length && done.length === items.length
      ? fmtBytes(sum(function (it) { return it.out.size; })) : "-";
    $("ir-zip").hidden = done.length < 2;
  }

  // One row per picture: what was chosen, and the result next to it.
  function makeRow(it) {
    var row = el("div", "img-result");
    var pair = el("div", "img-result__pair", row);
    it.after = null;
    [["Before", it.url], ["After", null]].forEach(function (p, i) {
      var fig = el("a", "img-result__fig", pair);
      fig.target = "_blank";
      fig.title = "Open in a new tab to look closely";
      var im = el("img", "img-result__thumb", fig);
      im.alt = p[0] + ": " + it.name;
      el("span", null, fig, p[0]);
      if (i) { it.after = { fig: fig, img: im }; fig.hidden = true; } else { fig.href = p[1]; im.src = p[1]; }
    });
    var body = el("div", "img-result__body", row);
    el("p", "img-result__name", body, it.name);
    it.meta = el("p", "img-result__meta", body);
    it.warn = el("p", "img-result__warn", body);
    var acts = el("div", "tool__actions", body);
    it.link = el("a", "btn btn--sm", acts, "Download");
    it.link.hidden = true;
    var rm = el("button", "btn btn--sm btn--ghost", acts, "Remove");
    rm.type = "button";
    rm.setAttribute("aria-label", "Remove " + it.name);
    rm.addEventListener("click", function () { drop1(it); });
    it.row = row;
    reset(it);
    listEl.appendChild(row);
  }

  function reset(it) {
    if (it.outUrl) URL.revokeObjectURL(it.outUrl);
    it.out = it.outUrl = null;
    it.after.fig.hidden = true;
    it.link.hidden = true;
    it.warn.textContent = "";
    it.meta.textContent = it.w + " × " + it.h + " px, " + fmtBytes(it.blob.size);
  }

  function drop1(it) {
    reset(it);
    URL.revokeObjectURL(it.url);
    it.row.remove();
    items = items.filter(function (x) { return x !== it; });
    errorEl.textContent = "";
    render();
  }

  function resize(it, s) {
    var type = outType(it), c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = s.w;
    c.height = s.h;
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "high";
    var changes = s.exact && Math.abs(s.w / s.h - it.w / it.h) > 0.005;
    var fit = changes ? fitEl.value : "stretch";
    if (type === "image/jpeg" || fit === "pad") {
      x.fillStyle = bgEl.value;
      x.fillRect(0, 0, s.w, s.h);
    }
    if (fit === "crop") {
      var k = Math.max(s.w / it.w, s.h / it.h), cw = s.w / k, ch = s.h / k;
      x.drawImage(it.img, (it.w - cw) / 2, (it.h - ch) / 2, cw, ch, 0, 0, s.w, s.h);
    } else if (fit === "pad") {
      var p = Math.min(s.w / it.w, s.h / it.h), dw = it.w * p, dh = it.h * p;
      x.drawImage(it.img, (s.w - dw) / 2, (s.h - dh) / 2, dw, dh);
    } else {
      x.drawImage(it.img, 0, 0, s.w, s.h);
    }
    return encode(c, type, parseInt(qEl.value, 10) / 100).then(function (b) {
      c.width = c.height = 0;
      return { blob: b, changes: changes, fit: fit };
    });
  }

  function render() {
    picked.render(items);
    var id = ++runId;
    syncFields();
    var t = wanted();
    errorEl.textContent = t.err && items.length ? t.err : "";
    items.forEach(reset);
    totals();
    noteEl.textContent = items.length && t.wait ? "Now type the new size above." : "";
    if (t.err || t.wait || !items.length) return;

    var notes = {};
    // One at a time, so large photos don't use too much memory.
    items.reduce(function (chain, it) {
      return chain.then(function () {
        if (id !== runId) return;
        var s = sizeFor(it, t);
        if (s.w > MAX_SIDE || s.h > MAX_SIDE || s.w * s.h > MAX_AREA) {
          it.warn.textContent = "That size is too large for a browser. Keep each side under " + MAX_SIDE + " pixels.";
          return;
        }
        return resize(it, s).then(function (r) {
          if (id !== runId) return;
          it.out = r.blob;
          it.outUrl = URL.createObjectURL(r.blob);
          it.outName = it.name.replace(/\.[^.]+$/, "") + "-" + s.w + "x" + s.h + (EXT[r.blob.type] || ".png");
          it.after.fig.hidden = false;
          it.after.fig.href = it.outUrl;
          it.after.img.src = it.outUrl;
          it.link.href = it.outUrl;
          it.link.download = it.outName;
          it.link.hidden = false;
          it.meta.textContent = it.w + " × " + it.h + " → " + s.w + " × " + s.h + " px · " +
            fmtBytes(it.blob.size) + " → " + fmtBytes(r.blob.size);
          if (s.w > it.w || s.h > it.h) it.warn.textContent = "This makes the picture bigger than it was, so it will look softer.";
          if (r.changes) notes[r.fit] = true;
          totals();
        }, function () {
          if (id === runId) it.warn.textContent = "Your browser couldn't make a picture this large. Try a smaller size.";
        });
      });
    }, Promise.resolve()).then(function () {
      if (id !== runId) return;
      noteEl.textContent = notes.crop ? "The shape changes, so the edges are cut to fill the new size."
        : notes.pad ? "The shape changes, so the gaps are filled with the background colour."
          : notes.stretch ? "The shape changes, so pictures are stretched and may look distorted." : "";
    });
  }

  function schedule() {
    syncFields();
    clearTimeout(timer);
    timer = setTimeout(render, 200);
  }

  function addFiles(list) {
    var problems = [], files = Array.prototype.filter.call(list, function (f) {
      if (/^image\//.test(f.type)) return true;
      problems.push((f.name || "One file") + " is not a picture.");
      return false;
    });
    var room = MAX_FILES - items.length;
    if (files.length > room) {
      problems.push("You can resize up to " + MAX_FILES + " pictures at a time, so " +
        (files.length - room) + (files.length - room === 1 ? " was" : " were") + " left out.");
      files = files.slice(0, Math.max(room, 0));
    }
    var wasEmpty = !items.length;
    Promise.all(files.map(function (f) {
      var url = URL.createObjectURL(f);
      return loadImage(url).then(function (img) {
        if (!img.naturalWidth || !img.naturalHeight) throw new Error("size");
        return { id: nextId++, img: img, blob: f, url: url, name: f.name || "picture.png", type: f.type,
          w: img.naturalWidth, h: img.naturalHeight };
      }).catch(function () {
        URL.revokeObjectURL(url);
        problems.push((f.name || "One file") + " couldn't be opened as a picture.");
        return null;
      });
    })).then(function (made) {
      made = made.filter(Boolean);
      made.forEach(function (it) { items.push(it); makeRow(it); });
      // With one picture, show its own size so it's easy to see what to change.
      if (wasEmpty && items.length === 1 && lockEl.checked && !wEl.value && !hEl.value) {
        wEl.value = items[0].w;
        hEl.value = items[0].h;
      } else if (items.length > 1 && lockEl.checked) {
        // Several shapes: only the side that was typed can be shown.
        var one = made.length && wEl.value === String(items[0].w) && hEl.value === String(items[0].h);
        if (one || (wasEmpty && !wEl.value)) wEl.value = hEl.value = "";
        else if (lead === "w") hEl.value = ""; else wEl.value = "";
      }
      render();
      if (problems.length) errorEl.textContent = problems.join(" ");
      fileEl.value = "";
    });
  }

  // Typing one side works out the other when the shape is kept.
  function typed(side) {
    lead = side;
    if (lockEl.checked) {
      var from = side === "w" ? wEl : hEl, to = side === "w" ? hEl : wEl, n = parseInt(from.value, 10);
      var it = items[0];
      to.value = items.length === 1 && n > 0
        ? Math.max(1, Math.round(side === "w" ? n * it.h / it.w : n * it.w / it.h)) : "";
    }
    schedule();
  }
  wEl.addEventListener("input", function () { typed("w"); });
  hEl.addEventListener("input", function () { typed("h"); });
  lockEl.addEventListener("change", function () {
    if (lockEl.checked) typed(wEl.value ? "w" : "h"); else schedule();
  });

  Array.prototype.forEach.call(document.querySelectorAll("#ir-presets [data-w]"), function (btn) {
    btn.addEventListener("click", function () {
      modePx.checked = true;
      lockEl.checked = false;
      wEl.value = btn.getAttribute("data-w");
      hEl.value = btn.getAttribute("data-h");
      schedule();
    });
  });

  [modePx, modePct, fitEl, formatEl, bgEl].forEach(function (e) { e.addEventListener("change", schedule); });
  [pctEl, qEl, bgEl].forEach(function (e) { e.addEventListener("input", schedule); });

  if (!webpOK) {
    var opt = formatEl.querySelector('option[value="image/webp"]');
    opt.disabled = true;
    opt.textContent = "WebP (not supported by this browser)";
  }

  fileEl.addEventListener("change", function () { if (fileEl.files.length) addFiles(fileEl.files); });
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
  });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("is-over");
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });
  document.addEventListener("paste", function (e) {
    var files = Array.prototype.filter.call((e.clipboardData && e.clipboardData.files) || [], function (f) {
      return /^image\//.test(f.type);
    });
    if (files.length) addFiles(files);
  });

  $("ir-clear").addEventListener("click", function () {
    items.slice().forEach(drop1);
    wEl.value = hEl.value = "";
    render();
  });
  $("ir-zip").addEventListener("click", function () {
    window.downloadZip(items.filter(function (it) { return it.out; }).map(function (it) {
      return { name: it.outName, blob: it.out };
    }), "resized-pictures.zip");
  });

  syncFields();
  totals();
})();
