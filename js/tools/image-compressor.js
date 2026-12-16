/* Image compressor: decode each image, optionally scale it down, and re-encode it
   with the browser's own JPEG / WebP / PNG encoder via canvas.toBlob. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("ic-file");
  if (!fileEl) return;

  var drop = $("ic-drop");
  var formatEl = $("ic-format");
  var qualityEl = $("ic-quality");
  var maxwEl = $("ic-maxw");
  var resultsEl = $("ic-results");
  var errorEl = $("ic-error");
  var noteEl = $("ic-format-note");
  var picked = window.PickedList(drop, {
    results: $("ic-stats"),
    max: 10,
    onRemove: function (item) {
      items = items.filter(function (x) { return x !== item; });
      run();
    }
  });

  var EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  var NAME = { "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP" };

  var items = [];   // { blob, name }
  var MAX_FILES = 10;
  var ready = [];   // finished files, for the ZIP
  var urls = [];    // object URLs from the last run, revoked on the next one
  var runId = 0;
  var timer = null;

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

  function baseName(name) {
    return String(name || "image").replace(/\.[^.]+$/, "") || "image";
  }

  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("decode"));
      };
      img.src = url;
    });
  }

  function encode(canvas, type, q) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error("encode"));
      }, type, q);
    });
  }

  function objectUrl(blob) {
    var u = URL.createObjectURL(blob);
    urls.push(u);
    return u;
  }

  function revokeAll() {
    urls.forEach(function (u) { URL.revokeObjectURL(u); });
    urls = [];
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function link(href, filename, label, ghost) {
    var a = el("a", "btn btn--sm" + (ghost ? " btn--ghost" : ""), label);
    a.href = href;
    a.download = filename;
    return a;
  }

  // Fit a thumbnail inside 160 x 120 using width/height attributes, so it stays
  // small even before any stylesheet rules apply.
  function sizeThumb(img, w, h) {
    var s = Math.min(160 / w, 120 / h, 1);
    img.width = Math.max(1, Math.round(w * s));
    img.height = Math.max(1, Math.round(h * s));
  }

  function settings() {
    var type = formatEl.value;
    var q = parseInt(qualityEl.value, 10) / 100;
    var raw = maxwEl.value.trim();
    var maxw = raw === "" ? 0 : parseInt(raw, 10);
    var err = "";
    if (raw !== "" && (!(maxw >= 16) || maxw > 10000)) {
      err = "Max width must be a whole number between 16 and 10000 pixels, or empty for no limit.";
    }
    return { type: type, q: q, maxw: maxw, err: err };
  }

  function updateNote() {
    var type = formatEl.value;
    qualityEl.disabled = type === "image/png";
    if (type === "image/png") {
      noteEl.textContent = "PNG from the browser is lossless, so the quality slider does not apply and the file may not get smaller. Use it mainly together with a max width.";
    } else if (!webpOK) {
      noteEl.textContent = "Your browser cannot create WebP files, so that option is turned off. JPEG works everywhere.";
    } else {
      noteEl.textContent = "Lower quality gives a smaller file. Check the preview for blur or blockiness.";
    }
    $("ic-quality-val").textContent = qualityEl.value;
  }

  function setTotals(count, before, after) {
    $("ic-count").textContent = count ? String(count) : "-";
    $("ic-before").textContent = count ? fmtBytes(before) : "-";
    $("ic-after").textContent = count ? fmtBytes(after) : "-";
    if (count && before > 0) {
      var pct = (1 - after / before) * 100;
      $("ic-saved").textContent = pct >= 0 ? pct.toFixed(1) + "%" : "none";
    } else {
      $("ic-saved").textContent = "-";
    }
  }

  function renderError(item, message) {
    var box = el("div", "img-result");
    var body = el("div", "img-result__body");
    body.appendChild(el("p", "img-result__name", item.name));
    body.appendChild(el("p", "img-result__warn", message));
    box.appendChild(body);
    resultsEl.appendChild(box);
  }

  function processOne(item, s, id) {
    return loadImage(item.blob).then(function (img) {
      if (id !== runId) return null;
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) throw new Error("size");
      var tw = w, th = h;
      if (s.maxw && w > s.maxw) {
        tw = s.maxw;
        th = Math.max(1, Math.round(h * s.maxw / w));
      }
      var c = document.createElement("canvas");
      c.width = tw;
      c.height = th;
      var ctx = c.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (s.type === "image/jpeg") {
        // JPEG has no transparency; without a fill, transparent pixels turn black.
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, tw, th);
      }
      ctx.drawImage(img, 0, 0, tw, th);
      return encode(c, s.type, s.q).then(function (out) {
        c.width = c.height = 0;
        return { w: w, h: h, tw: tw, th: th, out: out };
      });
    });
  }

  function renderResult(item, r) {
    var out = r.out;
    var before = item.blob.size;
    var after = out.size;
    var outType = EXT[out.type] ? out.type : "image/png";
    var fname = baseName(item.name) + "-compressed" + EXT[outType];
    var outUrl = objectUrl(out);

    var box = el("div", "img-result");
    var pair = el("div", "img-result__pair");
    [["Before", objectUrl(item.blob)], ["After", outUrl]].forEach(function (p) {
      var fig = el("a", "img-result__fig");
      fig.href = p[1];
      fig.target = "_blank";
      fig.title = "Open in a new tab to look closely";
      var thumb = el("img", "img-result__thumb");
      thumb.alt = p[0] + ": " + item.name;
      thumb.src = p[1];
      sizeThumb(thumb, r.tw, r.th);
      fig.appendChild(thumb);
      fig.appendChild(el("span", null, p[0]));
      pair.appendChild(fig);
    });
    box.appendChild(pair);

    var body = el("div", "img-result__body");
    body.appendChild(el("p", "img-result__name", item.name));

    var dims = r.w + " × " + r.h + (r.tw !== r.w ? " → " + r.tw + " × " + r.th : "") + " px";
    var meta = el("p", "img-result__meta",
      dims + " · " + fmtBytes(before) + " → " + fmtBytes(after) + " (" + NAME[outType] + ") · ");
    var pct = (1 - after / before) * 100;
    meta.appendChild(el("strong", null,
      after < before ? pct.toFixed(1) + "% smaller" : "no saving"));
    body.appendChild(meta);

    var actions = el("div", "tool__actions");
    if (after >= before) {
      body.appendChild(el("p", "img-result__warn",
        (after > before
          ? "The re-encoded file is " + fmtBytes(after - before) + " larger than the original"
          : "The re-encoded file is no smaller than the original") +
        ", so keep the original. Try a lower quality, a max width, or JPEG/WebP instead of PNG."));
      actions.appendChild(link(objectUrl(item.blob), item.name, "Download original"));
      actions.appendChild(link(outUrl, fname, "Download re-encoded anyway", true));
    } else {
      actions.appendChild(link(outUrl, fname, "Download"));
    }
    var rm = el("button", "btn btn--sm btn--ghost", "Remove");
    rm.type = "button";
    rm.setAttribute("aria-label", "Remove " + item.name);
    rm.addEventListener("click", function () {
      items = items.filter(function (x) { return x !== item; });
      run();
    });
    actions.appendChild(rm);
    body.appendChild(actions);
    box.appendChild(body);
    resultsEl.appendChild(box);
    // If compressing didn't help, the ZIP gets the original.
    ready.push(after >= before ? { name: item.name, blob: item.blob } : { name: fname, blob: out });
    $("ic-zip").hidden = ready.length < 2;
    return { before: before, after: Math.min(after, before) };
  }

  function run() {
    picked.render(items);
    var id = ++runId;
    var s = settings();
    errorEl.textContent = s.err;
    revokeAll();
    ready = [];
    $("ic-zip").hidden = true;
    resultsEl.textContent = "";
    if (s.err || !items.length) { setTotals(0, 0, 0); return; }

    var before = 0, after = 0, done = 0;
    // One image at a time keeps memory use down with large photos.
    var chain = Promise.resolve();
    items.forEach(function (item) {
      chain = chain.then(function () {
        if (id !== runId) return;
        return processOne(item, s, id).then(function (r) {
          if (!r || id !== runId) return;
          var t = renderResult(item, r);
          before += t.before;
          after += t.after;
          done++;
          setTotals(done, before, after);
        }, function (e) {
          if (id !== runId) return;
          renderError(item, e && e.message === "encode"
            ? "This image is too large for your browser to re-encode. Try a max width."
            : "This file could not be read as an image. Use a JPG, PNG or WebP file.");
        });
      });
    });
  }

  function schedule() {
    updateNote();
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  }

  function addFiles(list) {
    var added = [];
    var skipped = 0;
    Array.prototype.forEach.call(list, function (f) {
      if (f && /^image\//.test(f.type)) added.push({ blob: f, name: f.name || "image" });
      else skipped++;
    });
    if (!added.length) {
      errorEl.textContent = "Those files are not images. Choose JPG, PNG or WebP files.";
      return;
    }
    // New files join the ones already here, up to the limit.
    var over = items.length + added.length - MAX_FILES;
    items = items.concat(added).slice(0, MAX_FILES);
    fileEl.value = "";
    run();
    var notes = [];
    if (over > 0) notes.push("You can compress up to " + MAX_FILES + " pictures at a time, so " + over + (over === 1 ? " was" : " were") + " left out.");
    if (skipped) notes.push(skipped + (skipped === 1 ? " file is" : " files are") + " not a picture.");
    if (notes.length) errorEl.textContent = notes.join(" ");
  }

  if (!webpOK) {
    var opt = formatEl.querySelector('option[value="image/webp"]');
    if (opt) {
      opt.disabled = true;
      opt.textContent = "WebP (not supported by this browser)";
    }
    if (formatEl.value === "image/webp") formatEl.value = "image/jpeg";
  }

  fileEl.addEventListener("change", function () {
    if (fileEl.files && fileEl.files.length) addFiles(fileEl.files);
  });

  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) {
      e.preventDefault();
      drop.classList.add("is-over");
    });
  });
  drop.addEventListener("dragleave", function (e) {
    if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over");
  });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("is-over");
    if (e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  });

  document.addEventListener("paste", function (e) {
    var files = [];
    var list = (e.clipboardData && e.clipboardData.items) || [];
    Array.prototype.forEach.call(list, function (it) {
      if (it.kind === "file" && /^image\//.test(it.type)) {
        var f = it.getAsFile();
        if (f) files.push(f);
      }
    });
    if (files.length) addFiles(files);
  });

  $("ic-zip").addEventListener("click", function () { window.downloadZip(ready, "compressed-pictures.zip"); });
  $("ic-clear").addEventListener("click", function () {
    runId++;
    ready = [];
    $("ic-zip").hidden = true;
    items = [];
    fileEl.value = "";
    revokeAll();
    resultsEl.textContent = "";
    errorEl.textContent = "";
    setTotals(0, 0, 0);
    picked.render(items);
  });

  formatEl.addEventListener("change", schedule);
  qualityEl.addEventListener("input", schedule);
  maxwEl.addEventListener("input", schedule);

  updateNote();
  setTotals(0, 0, 0);
})();
