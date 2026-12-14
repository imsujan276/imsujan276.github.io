/* Image cropper: pick part of a photo with a draggable box, turn or flip it,
   then cut that part out of the full-size original. */
(function () {
  "use strict";

  /* pure:start */
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Boxes are whole pixels of the photo as it is shown (after turns and flips).
  function tidy(b, W, H) {
    var w = clamp(Math.round(b.w), 1, W), h = clamp(Math.round(b.h), 1, H);
    return { x: clamp(Math.round(b.x), 0, W - w), y: clamp(Math.round(b.y), 0, H - h), w: w, h: h };
  }

  // The largest box of shape r (width / height), centred on the old one where possible.
  function largest(b, r, W, H) {
    var w = W, h = W / r;
    if (h > H) { h = H; w = H * r; }
    return tidy({ x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w: w, h: h }, W, H);
  }

  // Drag edge or corner `side` by dx, dy. The opposite edge or corner stays put.
  function resize(b, side, dx, dy, r, min, W, H) {
    var east = side.indexOf("e") >= 0, west = side.indexOf("w") >= 0;
    var north = side.indexOf("n") >= 0, south = side.indexOf("s") >= 0;
    var right = b.x + b.w, bottom = b.y + b.h;
    var w = b.w + (east ? dx : west ? -dx : 0);
    var h = b.h + (south ? dy : north ? -dy : 0);
    var roomW = east ? W - b.x : west ? right : W;
    var roomH = south ? H - b.y : north ? bottom : H;
    var minW = Math.min(min, b.w), minH = Math.min(min, b.h);

    if (!r) {
      w = clamp(w, minW, roomW);
      h = clamp(h, minH, roomH);
      if (!east && !west) w = b.w;
      if (!north && !south) h = b.h;
      return tidy({ x: west ? right - w : b.x, y: north ? bottom - h : b.y, w: w, h: h }, W, H);
    }

    var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (!east && !west) { w = h * r; roomW = 2 * Math.min(cx, W - cx); }
    else if (!north && !south) { roomH = 2 * Math.min(cy, H - cy); }
    else { w = r * (w * r + h) / (r * r + 1); }   // closest point on the diagonal
    var most = Math.min(roomW, roomH * r);
    w = clamp(w, Math.min(Math.max(minW, minH * r), most), most);
    h = w / r;
    return tidy({
      x: west ? right - w : east ? b.x : cx - w / 2,
      y: north ? bottom - h : south ? b.y : cy - h / 2,
      w: w, h: h
    }, W, H);
  }

  // Keyboard resize: grows right and down, and slides back if it meets the edge.
  function grow(b, dx, dy, r, min, W, H) {
    var w = b.w + dx, h = b.h + dy;
    if (r) {
      w = b.w + dx + dy * r;
      w = clamp(w, Math.min(min, b.w), Math.min(W, H * r));
      h = w / r;
    } else {
      w = clamp(w, Math.min(min, b.w), W);
      h = clamp(h, Math.min(min, b.h), H);
    }
    return tidy({ x: b.x, y: b.y, w: w, h: h }, W, H);
  }

  // Turns and flips. `flip` mirrors the original first, then `rot` quarter turns clockwise.
  function turn(s, how, b, W, H) {
    if (how === "right") return { rot: (s.rot + 1) % 4, flip: s.flip, box: { x: H - b.y - b.h, y: b.x, w: b.h, h: b.w } };
    if (how === "left") return { rot: (s.rot + 3) % 4, flip: s.flip, box: { x: b.y, y: W - b.x - b.w, w: b.h, h: b.w } };
    if (how === "h") return { rot: (4 - s.rot) % 4, flip: !s.flip, box: { x: W - b.x - b.w, y: b.y, w: b.w, h: b.h } };
    return { rot: (6 - s.rot) % 4, flip: !s.flip, box: { x: b.x, y: H - b.y - b.h, w: b.w, h: b.h } };
  }

  // Canvas matrix that draws the original (sw x sh) turned and flipped, top left at 0, 0.
  function matrix(s, sw, sh) {
    var m = [[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, sh, 0], [-1, 0, 0, -1, sw, sh], [0, -1, 1, 0, 0, sw]][s.rot];
    return s.flip ? [-m[0], -m[1], m[2], m[3], m[4] + m[0] * sw, m[5] + m[1] * sw] : m;
  }
  /* pure:end */

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("crop-file");
  if (!fileEl) return;

  var drop = $("crop-drop");
  var stage = $("crop-stage");
  var canvas = $("crop-canvas");
  var shade = $("crop-shade");
  var boxEl = $("crop-box");
  var shapeEl = $("crop-shape");
  var formatEl = $("crop-format");
  var qEl = $("crop-q");
  var errorEl = $("crop-error");
  var dlBtn = $("crop-download");

  var EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  var NAME = { "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WebP" };
  var PREVIEW = 1400;   // longest side of the on-screen copy

  var src = null;       // { img, name, type, w, h }
  var view = { rot: 0, flip: false };
  var W = 0, H = 0;     // size of the whole photo as shown
  var box = null;
  var drag = null;
  var made = null;      // the newest finished file: { key, blob }
  var runId = 0, loadId = 0;
  var timer = null;
  var formatChosen = false;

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
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
      img.src = url;
    });
  }

  function ratio() {
    var p = shapeEl.value.split(":");
    return p.length === 2 ? p[0] / p[1] : 0;
  }

  // One screen pixel, measured in photo pixels.
  function perPixel() {
    var width = stage.getBoundingClientRect().width;
    return width ? W / width : 1;
  }

  function showBox() {
    [boxEl, shade].forEach(function (e) {
      e.style.left = box.x / W * 100 + "%";
      e.style.top = box.y / H * 100 + "%";
      e.style.width = box.w / W * 100 + "%";
      e.style.height = box.h / H * 100 + "%";
    });
    $("crop-dims").textContent = box.w + " × " + box.h;
  }

  function drawPreview() {
    var k = Math.min(1, PREVIEW / Math.max(W, H));
    canvas.width = Math.max(1, Math.round(W * k));
    canvas.height = Math.max(1, Math.round(H * k));
    var m = matrix(view, src.w, src.h);
    var ctx = canvas.getContext("2d");
    var kx = canvas.width / W, ky = canvas.height / H;
    ctx.imageSmoothingQuality = "high";
    ctx.setTransform(m[0] * kx, m[1] * ky, m[2] * kx, m[3] * ky, m[4] * kx, m[5] * ky);
    ctx.drawImage(src.img, 0, 0, src.w, src.h);
    stage.style.setProperty("--crop-ratio", W / H);
    $("crop-orig").textContent = W + " × " + H;
  }

  function orient() {
    W = view.rot % 2 ? src.h : src.w;
    H = view.rot % 2 ? src.w : src.h;
  }

  function key() {
    return [loadId, view.rot, view.flip, box.x, box.y, box.w, box.h, formatEl.value, qEl.value].join(",");
  }

  // Cuts the box out of the full-size original.
  function make() {
    var k = key(), type = formatEl.value, b = box;
    if (made && made.key === k) return Promise.resolve(made.blob);
    return new Promise(function (resolve, reject) {
      var c = document.createElement("canvas");
      c.width = b.w;
      c.height = b.h;
      var ctx = c.getContext("2d");
      if (type === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, b.w, b.h);
      }
      var m = matrix(view, src.w, src.h);
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4] - b.x, m[5] - b.y);
      ctx.drawImage(src.img, 0, 0, src.w, src.h);
      c.toBlob(function (blob) {
        c.width = c.height = 0;
        if (!blob) { reject(new Error("encode")); return; }
        made = { key: k, blob: blob };
        resolve(blob);
      }, type, parseInt(qEl.value, 10) / 100);
    });
  }

  function failed() {
    $("crop-bytes").textContent = "-";
    errorEl.textContent = "Your browser could not save a picture this large. Make the box smaller, or shrink the photo first.";
  }

  function refresh() {
    var id = ++runId;
    if (!src || drag) return;
    $("crop-live").textContent = "Cropped size " + box.w + " by " + box.h + " pixels.";
    make().then(function (blob) {
      if (id !== runId) return;
      errorEl.textContent = "";
      $("crop-bytes").textContent = fmtBytes(blob.size);
    }, function () { if (id === runId) failed(); });
  }

  function changed() {
    clearTimeout(timer);
    runId++;
    timer = setTimeout(refresh, 400);
  }

  function setBox(b) {
    box = b;
    showBox();
    changed();
  }

  function syncFormat() {
    qEl.disabled = formatEl.value === "image/png";
    $("crop-q-val").textContent = qEl.value;
    dlBtn.textContent = "Download " + NAME[formatEl.value];
    $("crop-note").textContent = formatEl.value === "image/jpeg" && src && src.type !== "image/jpeg"
      ? "JPG cannot hold see-through areas. If your picture has any, they become white." : "";
  }

  function startOver() {
    view = { rot: 0, flip: false };
    shapeEl.value = "free";
    orient();
    drawPreview();
    setBox({ x: 0, y: 0, w: W, h: H });
  }

  /* Moving and resizing ------------------------------------------------- */

  boxEl.addEventListener("pointerdown", function (e) {
    if (drag || !src || (e.pointerType === "mouse" && e.button !== 0)) return;
    var side = e.target.getAttribute("data-h") || "";
    drag = { id: e.pointerId, side: side, x: e.clientX, y: e.clientY, box: box, per: perPixel() };
    try { boxEl.setPointerCapture(e.pointerId); } catch (err) { /* keep going without capture */ }
    e.preventDefault();
    boxEl.focus({ preventScroll: true });
  });

  boxEl.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = (e.clientX - drag.x) * drag.per, dy = (e.clientY - drag.y) * drag.per, b = drag.box;
    box = drag.side
      ? resize(b, drag.side, dx, dy, ratio(), Math.max(10, 20 * drag.per), W, H)
      : tidy({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }, W, H);
    showBox();
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    changed();
  }
  boxEl.addEventListener("pointerup", endDrag);
  boxEl.addEventListener("pointercancel", endDrag);
  boxEl.addEventListener("lostpointercapture", endDrag);

  var ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  boxEl.addEventListener("keydown", function (e) {
    var a = ARROWS[e.key];
    if (!a || !src || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    // One press is a small nudge; holding the key down moves faster.
    var step = Math.max(1, Math.round(perPixel())) * (e.repeat ? 6 : 1);
    setBox(e.shiftKey
      ? grow(box, a[0] * step, a[1] * step, ratio(), 10, W, H)
      : tidy({ x: box.x + a[0] * step, y: box.y + a[1] * step, w: box.w, h: box.h }, W, H));
  });

  /* Controls ------------------------------------------------------------ */

  shapeEl.addEventListener("change", function () {
    var r = ratio();
    if (src && r) setBox(largest(box, r, W, H));
  });

  Array.prototype.forEach.call(document.querySelectorAll("#crop-edit [data-turn]"), function (btn) {
    btn.addEventListener("click", function () {
      if (!src) return;
      var how = btn.getAttribute("data-turn");
      var t = turn(view, how, box, W, H);
      view = { rot: t.rot, flip: t.flip };
      orient();
      if (how === "left" || how === "right") {
        var p = shapeEl.value.split(":");
        if (p.length === 2) shapeEl.value = p[1] + ":" + p[0];
      }
      drawPreview();
      setBox(t.box);
    });
  });

  $("crop-reset").addEventListener("click", function () { if (src) startOver(); });

  formatEl.addEventListener("change", function () { formatChosen = true; syncFormat(); if (src) changed(); });
  qEl.addEventListener("input", function () { syncFormat(); if (src) changed(); });

  function save(blob) {
    var type = EXT[blob.type] ? blob.type : "image/png";
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = baseName(src.name) + "-cropped" + EXT[type];
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  dlBtn.addEventListener("click", function () {
    if (!src) return;
    make().then(function (blob) {
      errorEl.textContent = "";
      $("crop-bytes").textContent = fmtBytes(blob.size);
      save(blob);
    }, failed);
  });

  /* Opening a photo ------------------------------------------------------ */

  function useImage(blob, name) {
    if (!blob || !/^image\//.test(blob.type)) {
      errorEl.textContent = "That file is not a picture. Choose a JPG, PNG, WebP, GIF or BMP file.";
      return;
    }
    var id = ++loadId;
    loadImage(blob).then(function (img) {
      if (id !== loadId) return;
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) {
        errorEl.textContent = "The size of this picture could not be read. Try a JPG, PNG or WebP file.";
        return;
      }
      errorEl.textContent = "";
      drag = null;
      src = { img: img, name: name || "image", type: blob.type, w: w, h: h };
      $("crop-info").textContent = src.name + ": " + w + " × " + h + " px, " + fmtBytes(blob.size) + ".";
      if (!formatChosen) {
        formatEl.value = blob.type === "image/png" ? "image/png"
          : blob.type === "image/webp" && webpOK ? "image/webp" : "image/jpeg";
      }
      $("crop-edit").hidden = false;
      $("crop-save").hidden = false;
      $("crop-bytes").textContent = "-";
      syncFormat();
      startOver();
    }, function () {
      if (id === loadId) errorEl.textContent = "This file could not be opened as a picture. Try a JPG, PNG or WebP file.";
    });
  }

  if (!webpOK) {
    var opt = formatEl.querySelector('option[value="image/webp"]');
    if (opt) {
      opt.disabled = true;
      opt.textContent = "WebP (not supported by this browser)";
    }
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
        if (f) { useImage(f, f.name || "pasted-image.png"); return; }
      }
    }
  });

  syncFormat();
})();
