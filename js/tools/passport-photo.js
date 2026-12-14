/* Passport photo maker: place a photo in a frame of an exact print size, then
   save one copy or a 4 x 6 inch sheet of copies, both at 300 dots per inch. */
(function () {
  "use strict";

  /* pure:start */
  var DPI = 300;
  var SHEET_LONG = 6 * DPI, SHEET_SHORT = 4 * DPI;

  function toPx(mm) { return Math.round(mm / 25.4 * DPI); }

  // Best plain grid of w x h photos on the sheet, either way round, centred.
  function layout(w, h, edge) {
    function grid(W, H) {
      var cols = Math.floor((W - 2 * edge) / w), rows = Math.floor((H - 2 * edge) / h);
      var n = cols > 0 && rows > 0 ? cols * rows : 0;
      return {
        W: W, H: H, cols: cols, rows: rows, n: n,
        x: Math.floor((W - cols * w) / 2), y: Math.floor((H - rows * h) / 2)
      };
    }
    var a = grid(SHEET_LONG, SHEET_SHORT), b = grid(SHEET_SHORT, SHEET_LONG);
    if (a.n !== b.n) return a.n > b.n ? a : b;
    return Math.min(a.x, a.y) >= Math.min(b.x, b.y) ? a : b;
  }

  // Writes "300 dots per inch" into a JPG, so print programs use the right size.
  function withDpi(bytes) {
    var isJfif = bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a && bytes[7] === 0x46 &&
      bytes[8] === 0x49 && bytes[9] === 0x46 && bytes[10] === 0;
    var out;
    if (isJfif) {
      out = new Uint8Array(bytes);
    } else {
      out = new Uint8Array(bytes.length + 18);
      out.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
      out.set(bytes.subarray(2), 20);
    }
    out[13] = 1;
    out[14] = out[16] = DPI >> 8;
    out[15] = out[17] = DPI & 255;
    return out;
  }

  // Part of the photo inside the frame. Never leaves an empty gap.
  function region(sw, sh, pw, ph, pos) {
    var s = Math.max(pw / sw, ph / sh) * pos.zoom;
    var w = Math.min(sw, pw / s), h = Math.min(sh, ph / s);
    var x = Math.max(0, Math.min(sw - w, pos.cx - w / 2));
    var y = Math.max(0, Math.min(sh - h, pos.cy - h / 2));
    return { x: x, y: y, w: w, h: h };
  }
  /* pure:end */

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("photo-file");
  if (!fileEl) return;

  var drop = $("photo-drop");
  var sizeEl = $("photo-size");
  var wEl = $("photo-w");
  var hEl = $("photo-h");
  var edgeEl = $("photo-edge");
  var frame = $("photo-frame");
  var canvas = $("photo-canvas");
  var sheetEl = $("photo-sheet");
  var zoomEl = $("photo-zoom");
  var errorEl = $("photo-error");
  var noteEl = $("photo-note");
  var oneBtn = $("photo-dl-one");
  var sheetBtn = $("photo-dl-sheet");

  var EDGE_PX = Math.ceil(3 / 25.4 * DPI);
  var PREVIEW = 1600;

  var src = null;     // { img, small, name, w, h }
  var size = null;    // { mmW, mmH, w, h, label }
  var plan = null;
  var pos = { cx: 0, cy: 0, zoom: 1 };
  var drag = null;
  var loadId = 0;
  var fileError = "";
  var frameWait = false;
  var timer = null;

  function fmtBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  function baseName(name) {
    return String(name || "photo").replace(/\.[^.]+$/, "") || "photo";
  }

  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
      img.src = url;
    });
  }

  // A smaller copy keeps dragging smooth; downloads always use the original.
  function shrink(img, w, h) {
    var k = Math.min(1, PREVIEW / Math.max(w, h));
    if (k === 1) return { img: img, k: 1 };
    var c = document.createElement("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    var ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { img: c, w: c.width, h: c.height, k: k };
  }

  function paint(c, original) {
    var r = region(src.w, src.h, size.w, size.h, pos);
    var from = original || src.small.k === 1 ? src.img : src.small.img;
    var kx = from === src.img ? 1 : src.small.w / src.w;
    var ky = from === src.img ? 1 : src.small.h / src.h;
    if (c.width !== size.w) c.width = size.w;
    if (c.height !== size.h) c.height = size.h;
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, r.x * kx, r.y * ky, r.w * kx, r.h * ky, 0, 0, size.w, size.h);
  }

  function paintSheet(c, photo) {
    c.width = plan.W;
    c.height = plan.H;
    var ctx = c.getContext("2d"), i, j;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, plan.W, plan.H);
    for (j = 0; j < plan.rows; j++) {
      for (i = 0; i < plan.cols; i++) ctx.drawImage(photo, plan.x + i * size.w, plan.y + j * size.h);
    }
    // Thin cut lines, running a little past the photos where there is room.
    var gw = plan.cols * size.w, gh = plan.rows * size.h, past = 40;
    var x0 = Math.max(0, plan.x - past), x1 = Math.min(plan.W, plan.x + gw + past);
    var y0 = Math.max(0, plan.y - past), y1 = Math.min(plan.H, plan.y + gh + past);
    ctx.fillStyle = "#9aa0a6";
    for (i = 0; i <= plan.cols; i++) ctx.fillRect(plan.x + i * size.w - 1, y0, 2, y1 - y0);
    for (j = 0; j <= plan.rows; j++) ctx.fillRect(x0, plan.y + j * size.h - 1, x1 - x0, 2);
  }

  function showError(sizeError) { errorEl.textContent = sizeError || fileError; }

  // Reads the chosen size. `done` is false while the person may still be typing.
  function readSize(done) {
    var custom = sizeEl.value === "custom", w, h, err = "";
    $("photo-custom").hidden = !custom;
    if (custom) {
      w = parseFloat(wEl.value);
      h = parseFloat(hEl.value);
      if (wEl.validity.badInput || hEl.validity.badInput) err = "Type the width and height as numbers, such as 30 and 40.";
      else if (w > 100 || (done && w < 10)) err = "The width must be between 10 and 100 mm.";
      else if (h > 150 || (done && h < 10)) err = "The height must be between 10 and 150 mm.";
      if (err || !(w >= 10) || !(h >= 10)) { size = null; return err; }
    } else {
      var p = sizeEl.value.split("x");
      w = +p[0];
      h = +p[1];
    }
    size = {
      w: toPx(w), h: toPx(h),
      label: sizeEl.value === "50.8x50.8" ? "2x2in" : w + "x" + h + "mm"
    };
    return "";
  }

  function drawSheet() {
    if (src && size && plan && plan.n) paintSheet(sheetEl, canvas);
  }

  function draw() {
    frameWait = false;
    if (!src || !size) return;
    paint(canvas, false);
    clearTimeout(timer);
    timer = setTimeout(drawSheet, 120);
    notes();
  }

  function queue() {
    if (!frameWait) { frameWait = true; requestAnimationFrame(draw); }
  }

  function notes() {
    var t = [];
    if (src && size) {
      var r = region(src.w, src.h, size.w, size.h, pos);
      if (r.w < size.w * 0.9) {
        t.push("The part you picked is only " + Math.round(r.w) + " × " + Math.round(r.h) +
          " pixels, so the print may look soft. Zoom out or use a larger photo.");
      }
    }
    if (size && plan && !plan.n) t.push("This size does not fit on the sheet with the white edge. You can still download one photo.");
    var s = t.join(" ");
    if (noteEl.textContent !== s) noteEl.textContent = s;
  }

  function updateSize(done) {
    showError(readSize(done));
    plan = size ? layout(size.w, size.h, edgeEl.checked ? EDGE_PX : 0) : null;
    $("photo-copies").textContent = plan ? String(plan.n) : "–";
    $("photo-px").textContent = size ? size.w + " × " + size.h : "–";
    $("photo-sheet-px").textContent = plan && plan.n ? plan.W + " × " + plan.H : "–";
    oneBtn.disabled = !(src && size);
    sheetBtn.disabled = !(src && plan && plan.n);
    sheetEl.hidden = !(plan && plan.n);
    $("photo-edit").hidden = !(src && size);
    if (size) frame.style.setProperty("--photo-ratio", size.w / size.h);
    settle();
    notes();
    queue();
  }

  // Keep the stored position inside its limits, so dragging back responds at once.
  function settle() {
    if (!src || !size) return;
    var r = region(src.w, src.h, size.w, size.h, pos);
    pos.cx = r.x + r.w / 2;
    pos.cy = r.y + r.h / 2;
  }

  function setZoom(z) {
    pos.zoom = Math.max(1, Math.min(5, z));
    zoomEl.value = Math.round(pos.zoom * 100);
    $("photo-zoom-val").textContent = pos.zoom.toFixed(1);
    settle();
    queue();
  }

  // Moves the photo by a number of screen pixels.
  function move(dx, dy) {
    var r = region(src.w, src.h, size.w, size.h, pos);
    var per = r.w / (frame.getBoundingClientRect().width || 1);
    pos.cx -= dx * per;
    pos.cy -= dy * per;
    settle();
    queue();
  }

  frame.addEventListener("pointerdown", function (e) {
    if (drag || !src || !size || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { frame.setPointerCapture(e.pointerId); } catch (err) { /* keep going without capture */ }
    frame.classList.add("is-dragging");
    e.preventDefault();
    frame.focus({ preventScroll: true });
  });
  frame.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    move(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    frame.classList.remove("is-dragging");
  }
  frame.addEventListener("pointerup", endDrag);
  frame.addEventListener("pointercancel", endDrag);
  frame.addEventListener("lostpointercapture", endDrag);

  var ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  frame.addEventListener("keydown", function (e) {
    if (!src || !size || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = ARROWS[e.key], step = e.repeat ? 6 : 2;
    if (a) move(a[0] * step, a[1] * step);
    else if (e.key === "+" || e.key === "=") setZoom(pos.zoom + 0.05);
    else if (e.key === "-" || e.key === "_") setZoom(pos.zoom - 0.05);
    else return;
    e.preventDefault();
  });

  zoomEl.addEventListener("input", function () { setZoom(zoomEl.value / 100); });

  sizeEl.addEventListener("change", function () { updateSize(false); });
  edgeEl.addEventListener("change", function () { updateSize(true); });
  [wEl, hEl].forEach(function (e) {
    e.addEventListener("input", function () { updateSize(false); });
    e.addEventListener("change", function () { updateSize(true); });
  });

  function saveCanvas(c, name) {
    function fail() {
      fileError = "Your browser could not save the picture. Please try again.";
      showError("");
    }
    c.toBlob(function (blob) {
      if (!blob || blob.type !== "image/jpeg") { fail(); return; }
      var reader = new FileReader();
      reader.onerror = fail;
      reader.onload = function () {
        var url = URL.createObjectURL(new Blob([withDpi(new Uint8Array(reader.result))], { type: "image/jpeg" }));
        var a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      };
      reader.readAsArrayBuffer(blob);
    }, "image/jpeg", 0.95);
  }

  function onePhoto() {
    var c = document.createElement("canvas");
    paint(c, true);
    return c;
  }

  oneBtn.addEventListener("click", function () {
    if (src && size) saveCanvas(onePhoto(), baseName(src.name) + "-" + size.label + ".jpg");
  });
  sheetBtn.addEventListener("click", function () {
    if (!src || !size || !plan || !plan.n) return;
    var c = document.createElement("canvas");
    paintSheet(c, onePhoto());
    saveCanvas(c, baseName(src.name) + "-" + size.label + "-sheet-of-" + plan.n + ".jpg");
  });

  /* Opening a photo ------------------------------------------------------ */

  function openFailed(msg) { fileError = msg; showError(""); }

  function useImage(blob, name) {
    if (!blob || !/^image\//.test(blob.type)) {
      openFailed("That file is not a picture. Choose a JPG, PNG or WebP file.");
      return;
    }
    var id = ++loadId;
    loadImage(blob).then(function (img) {
      if (id !== loadId) return;
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) { openFailed("The size of this picture could not be read. Try a JPG, PNG or WebP file."); return; }
      fileError = "";
      drag = null;
      src = { img: img, small: shrink(img, w, h), name: name || "photo", w: w, h: h };
      $("photo-info").textContent = src.name + ": " + w + " × " + h + " px, " + fmtBytes(blob.size) + ".";
      pos = { cx: w / 2, cy: h / 2, zoom: 1 };
      setZoom(1);
      updateSize(false);
    }, function () {
      if (id === loadId) openFailed("This file could not be opened as a picture. Try a JPG, PNG or WebP file.");
    });
  }

  fileEl.addEventListener("change", function () {
    var f = fileEl.files && fileEl.files[0];
    if (f) useImage(f, f.name);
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
    var f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) useImage(f, f.name);
  });

  document.addEventListener("paste", function (e) {
    var list = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === "file" && /^image\//.test(list[i].type)) {
        var f = list[i].getAsFile();
        if (f) { useImage(f, f.name || "pasted-photo.png"); return; }
      }
    }
  });

  updateSize(false);
})();
