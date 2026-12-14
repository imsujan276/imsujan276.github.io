/* JPG to PDF: place images one per page in a new PDF with pdf-lib (window.PDFLib).
   JPG and PNG are embedded directly; anything else the browser can decode is
   converted to PNG through a canvas first. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("img2pdf");
  if (!form) return;

  var drop = $("i-drop");
  var input = $("i-file");
  var list = $("i-list");
  var sizeEl = $("i-size");
  var orientEl = $("i-orient");
  var marginEl = $("i-margin");
  var errorEl = $("i-error");
  var statusEl = $("i-status");
  var runBtn = $("i-run");
  var clearBtn = $("i-clear");
  var result = $("i-result");
  var link = $("i-download");

  var items = [];   // { id, file, name, size, w, h, url }
  var nextId = 1;
  var busy = false;
  var pdfUrl = null;

  if (!window.PDFLib) {
    errorEl.textContent = "The PDF library did not load. Reload the page and try again.";
    return;
  }
  var PDFDocument = window.PDFLib.PDFDocument;

  var PT_PER_MM = 72 / 25.4;
  var SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
  // Many PDF readers do not accept pages larger than 14400 points (200 inches).
  var MAX_PT = 14400;

  function fmtSize(b) {
    if (b < 1024) return b + " B";
    if (b < 1024 * 1024) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB";
    return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + " MB";
  }

  function readFile(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("decode")); };
      img.src = src;
    });
  }

  function isJpeg(b) { return b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF; }
  function isPng(b) {
    return b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 &&
      b[4] === 0x0D && b[5] === 0x0A && b[6] === 0x1A && b[7] === 0x0A;
  }

  /* Read the EXIF Orientation tag (1-8) from a JPEG; 1 means "as stored". */
  function exifOrientation(b) {
    if (!isJpeg(b)) return 1;
    var i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) return 1;
      var marker = b[i + 1];
      if (marker === 0xFF) { i++; continue; }
      if (marker === 0xD9 || marker === 0xDA) return 1;
      var len = (b[i + 2] << 8) | b[i + 3];
      if (marker === 0xE1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 &&
          b[i + 7] === 0x66 && b[i + 8] === 0 && b[i + 9] === 0) {
        return tiffOrientation(b, i + 10);
      }
      if (len < 2) return 1;
      i += 2 + len;
    }
    return 1;
  }

  function tiffOrientation(b, t) {
    if (t + 8 > b.length) return 1;
    var little;
    if (b[t] === 0x49 && b[t + 1] === 0x49) little = true;
    else if (b[t] === 0x4D && b[t + 1] === 0x4D) little = false;
    else return 1;
    var u16 = function (o) {
      return little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
    };
    var u32 = function (o) {
      return little ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216
        : b[o] * 16777216 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
    };
    var ifd = t + u32(t + 4);
    if (ifd + 2 > b.length) return 1;
    var n = u16(ifd);
    for (var k = 0; k < n; k++) {
      var e = ifd + 2 + k * 12;
      if (e + 12 > b.length) return 1;
      if (u16(e) === 0x0112) {
        var v = u16(e + 8);
        return v >= 1 && v <= 8 ? v : 1;
      }
    }
    return 1;
  }

  /* Draw the image on a canvas (the browser applies EXIF orientation) and
     re-encode it. Resolves to an ArrayBuffer. */
  function viaCanvas(item, type, quality) {
    return loadImage(item.url).then(function (img) {
      var canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      var ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      if (type === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error("canvas")); return; }
          resolve(readFile(blob));
        }, type, quality);
      });
    });
  }

  // Embed one item in the output document; resolves to a PDFImage.
  function embed(out, item) {
    return readFile(item.file).then(function (buf) {
      var b = new Uint8Array(buf);
      var asPng = function () {
        return viaCanvas(item, "image/png").then(function (png) { return out.embedPng(png); });
      };
      if (isJpeg(b)) {
        if (exifOrientation(b) > 1) {
          return viaCanvas(item, "image/jpeg", 0.92).then(function (jpg) { return out.embedJpg(jpg); });
        }
        return out.embedJpg(b).catch(asPng);
      }
      if (isPng(b)) return out.embedPng(b).catch(asPng);
      return asPng();
    });
  }

  // Page size and image placement, in points.
  function layout(w, h) {
    var m = parseFloat(marginEl.value) * PT_PER_MM;
    var pw, ph, scale;
    if (sizeEl.value === "fit") {
      scale = Math.min(1, (MAX_PT - 2 * m) / w, (MAX_PT - 2 * m) / h);
      pw = w * scale + 2 * m;
      ph = h * scale + 2 * m;
      return { pw: pw, ph: ph, x: m, y: m, dw: w * scale, dh: h * scale };
    }
    var base = SIZES[sizeEl.value] || SIZES.a4;
    var o = orientEl.value;
    var landscape = o === "landscape" || (o === "auto" && w > h);
    pw = landscape ? base[1] : base[0];
    ph = landscape ? base[0] : base[1];
    scale = Math.min(1, (pw - 2 * m) / w, (ph - 2 * m) / h);
    var dw = w * scale, dh = h * scale;
    return { pw: pw, ph: ph, x: (pw - dw) / 2, y: (ph - dh) / 2, dw: dw, dh: dh };
  }

  function setStatus(msg) { statusEl.textContent = msg; }

  var viewer = window.PdfViewer($("i-view"));

  function resetResult() {
    viewer.close();
    if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
    result.hidden = true;
    link.setAttribute("href", "#");
  }

  function iconButton(label, text, action, id, disabled) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "copy-btn";
    b.textContent = text;
    b.setAttribute("aria-label", label);
    b.setAttribute("data-action", action);
    b.setAttribute("data-id", String(id));
    b.disabled = !!disabled || busy;
    return b;
  }

  function render(focus) {
    list.textContent = "";
    items.forEach(function (it, i) {
      var li = document.createElement("li");
      li.className = "file-item";

      var thumb = document.createElement("img");
      var s = Math.min(48 / it.w, 48 / it.h, 1);
      thumb.className = "file-item__thumb";
      thumb.src = it.url;
      thumb.alt = "";
      thumb.width = Math.max(1, Math.round(it.w * s));
      thumb.height = Math.max(1, Math.round(it.h * s));

      var name = document.createElement("span");
      name.className = "file-item__name";
      name.textContent = (i + 1) + ". " + it.name;

      var meta = document.createElement("span");
      meta.className = "file-item__meta";
      meta.textContent = it.w + " × " + it.h + " px · " + fmtSize(it.size);

      var actions = document.createElement("span");
      actions.className = "file-item__actions";
      actions.appendChild(iconButton("Move " + it.name + " up", "↑", "up", it.id, i === 0));
      actions.appendChild(iconButton("Move " + it.name + " down", "↓", "down", it.id, i === items.length - 1));
      actions.appendChild(iconButton("Remove " + it.name, "✕", "remove", it.id, false));

      li.appendChild(thumb);
      li.appendChild(name);
      li.appendChild(meta);
      li.appendChild(actions);
      list.appendChild(li);
    });
    runBtn.disabled = busy || items.length === 0;
    clearBtn.disabled = busy || items.length === 0;
    input.disabled = busy;
    orientEl.disabled = sizeEl.value === "fit";

    if (focus) {
      var target = list.querySelector('[data-action="' + focus.action + '"][data-id="' + focus.id + '"]');
      if (target && target.disabled) {
        target = list.querySelector('[data-id="' + focus.id + '"]:not([disabled])');
      }
      if (!target) target = list.querySelector("button:not([disabled])") || input;
      target.focus();
    }
  }

  function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length || busy) return;
    errorEl.textContent = "";
    resetResult();
    busy = true;
    render();
    var problems = [];

    var chain = Promise.resolve();
    files.forEach(function (file, n) {
      chain = chain.then(function () {
        setStatus("Reading " + file.name + " (" + (n + 1) + " of " + files.length + ")…");
        if (file.type && file.type.indexOf("image/") !== 0) {
          problems.push(file.name + " is not an image.");
          return;
        }
        var url = URL.createObjectURL(file);
        return loadImage(url).then(function (img) {
          if (!img.naturalWidth || !img.naturalHeight) throw new Error("empty");
          items.push({ id: nextId++, file: file, name: file.name, size: file.size,
            w: img.naturalWidth, h: img.naturalHeight, url: url });
        }).catch(function () {
          URL.revokeObjectURL(url);
          problems.push(file.name + " could not be opened by this browser. It may be damaged, " +
            "or in a format your browser does not support (such as HEIC outside Safari).");
        });
      });
    });

    chain.then(function () {
      busy = false;
      errorEl.textContent = problems.join(" ");
      setStatus(items.length ? items.length + (items.length === 1 ? " image" : " images") +
        " ready. Each one becomes a page." : "Add one or more images to get started.");
      render();
      input.value = "";
    });
  }

  function move(id, delta) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) {
        var j = i + delta;
        if (j < 0 || j >= items.length) return;
        var t = items[i]; items[i] = items[j]; items[j] = t;
        return;
      }
    }
  }

  list.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("button[data-action]") : null;
    if (!btn || busy) return;
    var id = parseInt(btn.getAttribute("data-id"), 10);
    var action = btn.getAttribute("data-action");
    if (action === "up") move(id, -1);
    else if (action === "down") move(id, 1);
    else if (action === "remove") {
      items = items.filter(function (it) {
        if (it.id === id) { URL.revokeObjectURL(it.url); return false; }
        return true;
      });
    }
    resetResult();
    setStatus("");
    render({ action: action, id: id });
  });

  runBtn.addEventListener("click", function () {
    if (busy || !items.length) return;
    errorEl.textContent = "";
    resetResult();
    busy = true;
    render();

    var out;
    var failed = null;
    var chain = PDFDocument.create().then(function (doc) { out = doc; });
    items.forEach(function (it, i) {
      chain = chain.then(function () {
        if (failed) return;
        setStatus("Adding " + it.name + " (" + (i + 1) + " of " + items.length + ")…");
        return embed(out, it).then(function (img) {
          var L = layout(img.width, img.height);
          var page = out.addPage([L.pw, L.ph]);
          page.drawImage(img, { x: L.x, y: L.y, width: L.dw, height: L.dh });
        }, function () { failed = it.name; });
      });
    });

    chain.then(function () {
      if (failed) throw new Error("image");
      setStatus("Saving the PDF…");
      return out.save();
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: "application/pdf" });
      pdfUrl = URL.createObjectURL(blob);
      link.setAttribute("href", pdfUrl);
      link.textContent = "Download images.pdf (" + fmtSize(blob.size) + ")";
      result.hidden = false;
      setStatus("Done: " + out.getPageCount() + (out.getPageCount() === 1 ? " page" : " pages") +
        ". Check it, then press Download.");
      viewer.open(blob, { title: "images.pdf", download: { href: pdfUrl, name: "images.pdf" } });
    }).catch(function () {
      errorEl.textContent = failed
        ? failed + " could not be added. It may be too large for this browser to convert, or damaged. Remove it and try again."
        : "Something went wrong while creating the PDF. Your device may have run out of memory; try fewer images.";
      setStatus("");
    }).then(function () {
      busy = false;
      render();
    });
  });

  clearBtn.addEventListener("click", function () {
    if (busy) return;
    items.forEach(function (it) { URL.revokeObjectURL(it.url); });
    items = [];
    errorEl.textContent = "";
    resetResult();
    setStatus("Add one or more images to get started.");
    render();
    input.focus();
  });

  [sizeEl, orientEl, marginEl].forEach(function (el) {
    el.addEventListener("change", function () {
      if (busy) return;
      resetResult();
      render();
    });
  });

  input.addEventListener("change", function () { addFiles(input.files); });

  var depth = 0;
  drop.addEventListener("dragenter", function (e) {
    e.preventDefault();
    depth++;
    drop.classList.add("is-over");
  });
  drop.addEventListener("dragover", function (e) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  });
  drop.addEventListener("dragleave", function () {
    depth = Math.max(0, depth - 1);
    if (!depth) drop.classList.remove("is-over");
  });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    depth = 0;
    drop.classList.remove("is-over");
    if (e.dataTransfer) addFiles(e.dataTransfer.files);
  });
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  render();
  setStatus("Add one or more images to get started.");
})();
