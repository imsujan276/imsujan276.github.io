/* DV photo checker and maker. Only crops, resizes and saves as JPG: the entry rules
   forbid changing the picture itself. Limits from the DV-2026 instructions
   (89 FR 79998) and 22 CFR 42.33(b)(2). */
(function () {
  "use strict";

  /* pure:start */
  var SIDE = 600, MAX_BYTES = 240000, HEAD_MIN = 50, HEAD_MAX = 69, HEAD_AIM = 60, TOP_GAP = 0.11;

  // What the file says about itself: real type, colour channels, date taken, turned or not.
  function readFile(b) {
    var out = { jpeg: b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, parts: 0, taken: null, turned: false };
    if (!out.jpeg) return out;
    var i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) break;
      var mark = b[i + 1];
      if (mark === 0xff) { i++; continue; }
      if (mark === 0xda || mark === 0xd9) break;
      var len = b[i + 2] << 8 | b[i + 3];
      if (len < 2) break;
      if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) out.parts = b[i + 9] || 0;
      if (mark === 0xe1 && String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]) === "Exif") {
        try { readExif(b, i + 10, Math.min(b.length, i + 2 + len), out); } catch (e) { /* damaged notes are ignored */ }
      }
      i += 2 + len;
    }
    return out;
  }

  function readExif(b, at, end, out) {
    var v = new DataView(b.buffer, b.byteOffset + at, end - at);
    var le = v.getUint16(0) === 0x4949;
    function each(dir, fn) {
      var n = v.getUint16(dir, le);
      for (var k = 0; k < n; k++) fn(v.getUint16(dir + 2 + k * 12, le), dir + 2 + k * 12);
    }
    each(v.getUint32(4, le), function (tag, p) {
      if (tag === 0x0112) out.turned = v.getUint16(p + 8, le) > 1;
      if (tag === 0x8769) each(v.getUint32(p + 8, le), function (t, q) {
        if (t !== 0x9003) return;
        var o = v.getUint32(q + 8, le), s = "";
        for (var c = 0; c < 10; c++) s += String.fromCharCode(v.getUint8(o + c));
        var m = /^(\d{4}):(\d\d):(\d\d)$/.exec(s);
        if (m && +m[1] > 1990 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) out.taken = new Date(+m[1], +m[2] - 1, +m[3]);
      });
    });
  }

  // True when the date is more than six months before `now`.
  function tooOld(date, now) {
    var limit = new Date(now.getFullYear(), now.getMonth() - 6, 1);
    var last = new Date(limit.getFullYear(), limit.getMonth() + 1, 0).getDate();
    limit.setDate(Math.min(now.getDate(), last));
    return date < limit;
  }

  function clampBox(box, w, h) {
    var side = Math.min(box.side, w, h);
    return {
      side: side,
      x: Math.max(0, Math.min(w - side, box.x)),
      y: Math.max(0, Math.min(h - side, box.y))
    };
  }

  // The square that makes the head 60% of the height, with a small gap above it.
  function fitHead(top, chin, middle, w, h) {
    var side = (chin - top) / (HEAD_AIM / 100);
    return clampBox({ side: side, x: middle - side / 2, y: top - side * TOP_GAP }, w, h);
  }

  function headPercent(top, chin, side) { return (chin - top) / side * 100; }

  // Brightness, evenness and colour of the parts beside and above the head.
  function readBackground(d, n) {
    var sum = 0, sq = 0, tint = 0, count = 0;
    for (var y = 0; y < n * 0.45; y += 2) {
      for (var x = 0; x < n; x += 2) {
        if (y > n * 0.04 && x > n * 0.08 && x < n * 0.92) continue;
        var i = (y * n + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
        var l = 0.299 * r + 0.587 * g + 0.114 * b;
        sum += l; sq += l * l; tint += Math.max(r, g, b) - Math.min(r, g, b); count++;
      }
    }
    var mean = sum / count;
    return { light: mean, uneven: Math.sqrt(Math.max(0, sq / count - mean * mean)), tint: tint / count };
  }

  function colourfulness(d) {
    var t = 0, n = 0;
    for (var i = 0; i < d.length; i += 64) { t += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); n++; }
    return t / n;
  }

  // The rules name the JFIF kind of JPG, so make sure the file starts that way.
  function asJfif(b) {
    if (b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a && b[7] === 0x46) return b;
    var out = new Uint8Array(b.length + 18);
    out.set([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 1, 44, 1, 44, 0, 0]);
    out.set(b.subarray(2), 20);
    return out;
  }
  /* pure:end */

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("dv-file");
  if (!fileEl) return;
  var drop = $("dv-drop"), frame = $("dv-frame"), canvas = $("dv-canvas"), zoomEl = $("dv-zoom");
  var lines = { top: $("dv-top"), chin: $("dv-chin") };
  var VIEW = 1800;

  var src = null;   // { img, view, k, w, h, name, bytes, info, clear }
  var box = null;   // the square in use, in photo pixels
  var marks = null; // top of head and chin, in photo pixels
  var marked = false;
  var made = null;  // { blob, url }
  var loadId = 0, makeId = 0, timer = 0;

  function kb(n) { return n < 10000 ? (n / 1000).toFixed(1) + " kB" : n < 1000000 ? Math.ceil(n / 1000) + " kB" : (n / 1000000).toFixed(1) + " MB"; }

  function row(list, state, name, text) {
    var li = document.createElement("li");
    li.className = "copy-line seo-item seo-item--" + { Good: "good", Check: "improve", Fix: "missing" }[state];
    var s = document.createElement("span");
    s.className = "copy-line__label seo-item__status";
    s.textContent = state;
    var body = document.createElement("div"), b = document.createElement("strong"), t = document.createElement("div");
    body.className = "seo-item__body";
    b.textContent = name;
    t.textContent = text;
    body.appendChild(b);
    body.appendChild(t);
    li.appendChild(s);
    li.appendChild(body);
    list.appendChild(li);
    return state;
  }

  // The file exactly as it was chosen ------------------------------------------------

  function checkFile() {
    var list = $("dv-file-list"), i = src.info, all = [];
    list.textContent = "";
    all.push(i.jpeg ? row(list, "Good", "File type", "It is a JPG file.")
      : row(list, "Fix", "File type", "It is not a JPG file. The new photo below will be."));
    all.push(src.w === SIDE && src.h === SIDE ? row(list, "Good", "Size", "600 × 600 pixels.")
      : row(list, "Fix", "Size", "It is " + src.w + " × " + src.h + " pixels and must be exactly 600 × 600. The new photo below will be."));
    all.push(src.bytes <= MAX_BYTES ? row(list, "Good", "File size", kb(src.bytes) + ". The limit is 240 kB.")
      : row(list, "Fix", "File size", kb(src.bytes) + ", over the limit of 240 kB. The new photo below will be smaller."));
    if (i.turned) all.push(row(list, "Fix", "Direction", "The file is saved sideways with a note to turn it, which some systems ignore. The new photo below is saved upright."));
    if (i.taken) {
      var when = i.taken.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      if (tooOld(i.taken, new Date())) all.push(row(list, "Fix", "Date taken", "The camera date is " + when + ". The photo must be from the last six months, so take a new one. If the camera’s clock was wrong, ignore this."));
      else all.push(row(list, "Good", "Date taken", "The camera date is " + when + "."));
    }
    if (src.clear) all.push(row(list, "Fix", "Edited background", "The background has been removed from this picture. Edited photos can make an entry ineligible, so use the original photo."));
    $("dv-file-note").textContent = all.indexOf("Fix") < 0
      ? "This file already meets the file rules. If the head size and background below are right too, you can use your own file as it is." : "";
  }

  // The frame ------------------------------------------------------------------------

  function place() {
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src.view, box.x * src.k, box.y * src.k, box.side * src.k, box.side * src.k, 0, 0, SIDE, SIDE);
    ["top", "chin"].forEach(function (k) {
      var at = (marks[k] - box.y) / box.side * 100;
      lines[k].style.top = Math.max(0, Math.min(100, at)) + "%";
      lines[k].setAttribute("aria-valuenow", Math.round(Math.max(0, Math.min(100, at))));
    });
    var head = headPercent(marks.top, marks.chin, box.side);
    $("dv-head").textContent = marked ? Math.round(head) + "%" : "–";
    frame.classList.toggle("is-good", marked && head >= HEAD_MIN && head <= HEAD_MAX);
    zoomEl.value = Math.round(Math.min(src.w, src.h) / box.side * 100);
    $("dv-zoom-val").textContent = (zoomEl.value / 100).toFixed(1) + "×";
    clearTimeout(timer);
    $("dv-download").disabled = true;
    timer = setTimeout(make, 250);
  }

  function move(next) {
    box = clampBox(next, src.w, src.h);
    // Until the lines are placed, they stay where they can be reached.
    if (!marked) marks = { top: box.y + box.side * 0.2, chin: box.y + box.side * 0.8 };
    place();
  }

  function zoomTo(percent) {
    var side = Math.min(src.w, src.h) / (percent / 100);
    move({ side: side, x: box.x + (box.side - side) / 2, y: box.y + (box.side - side) / 2 });
  }

  function setMark(which, y) {
    var gap = box.side * 0.05;
    y = Math.max(0, Math.min(src.h, y));
    if (which === "top") marks.top = Math.min(y, marks.chin - gap);
    else marks.chin = Math.max(y, marks.top + gap);
    marked = true;
    place();
  }

  // The new photo ----------------------------------------------------------------------

  function toBlob(c, q) { return new Promise(function (ok) { c.toBlob(ok, "image/jpeg", q); }); }

  function make() {
    var me = ++makeId, s = src;
    var c = document.createElement("canvas");
    c.width = c.height = SIDE;
    var ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.imageSmoothingQuality = "high";
    // Halving first keeps big phone photos sharp when they become 600 pixels wide.
    var from = s.img, x = box.x, y = box.y, side = box.side;
    while (side > SIDE * 2) {
      var half = document.createElement("canvas");
      half.width = half.height = Math.round(side / 2);
      var h = half.getContext("2d");
      h.fillStyle = "#ffffff";
      h.fillRect(0, 0, half.width, half.width);
      h.imageSmoothingQuality = "high";
      h.drawImage(from, x, y, side, side, 0, 0, half.width, half.width);
      from = half; x = y = 0; side = half.width;
    }
    ctx.drawImage(from, x, y, side, side, 0, 0, SIDE, SIDE);
    var q = 0.95;
    (function next() {
      toBlob(c, q).then(function (blob) {
        if (me !== makeId) return;
        if (!blob) throw new Error("blob");
        if (blob.size + 18 > MAX_BYTES && q > 0.3) { q -= 0.05; return next(); }
        return blob.arrayBuffer().then(function (buf) {
          if (me !== makeId) return;
          var bytes = asJfif(new Uint8Array(buf));
          if (made) URL.revokeObjectURL(made.url);
          var file = new Blob([bytes], { type: "image/jpeg" });
          made = { blob: file, url: URL.createObjectURL(file) };
          checkNew(ctx.getImageData(0, 0, SIDE, SIDE).data, bytes);
          $("dv-download").disabled = false;
        });
      }).catch(function () {
        if (me === makeId) $("dv-error").textContent = "The new photo could not be made. Try a smaller copy of the picture.";
      });
    })();
  }

  function checkNew(d, bytes) {
    var list = $("dv-new-list"), info = readFile(bytes);
    list.textContent = "";
    var states = [];
    states.push(row(list, info.jpeg && bytes.length <= MAX_BYTES ? "Good" : "Fix", "File", "JPG, 600 × 600 pixels, " + kb(bytes.length) + "."));

    var head = headPercent(marks.top, marks.chin, box.side);
    if (!marked) states.push(row(list, "Check", "Head size", "Drag the two lines to the top of the head and the chin to measure it."));
    else if (marks.top < box.y || marks.chin > box.y + box.side) states.push(row(list, "Fix", "Head size", "Part of the head is outside the picture. Move the photo or zoom out."));
    else if (head < HEAD_MIN) states.push(row(list, "Fix", "Head size", "The head is " + Math.round(head) + "% of the height and must be 50% to 69%. Zoom in, or press “Fit the head”."));
    else if (head > HEAD_MAX) {
      states.push(row(list, "Fix", "Head size", "The head is " + Math.round(head) + "% of the height and must be 50% to 69%. " +
        ((marks.chin - marks.top) / Math.min(src.w, src.h) * 100 > HEAD_MAX
          ? "There is not enough space around the head in this photo, so take a new one from further away."
          : "Zoom out, or press “Fit the head”.")));
    } else states.push(row(list, "Good", "Head size", "The head is about " + Math.round(head) + "% of the height, from the lines you placed. It must be 50% to 69%."));

    var part = Math.round(box.side);
    if (part < SIDE) states.push(row(list, part < 450 ? "Fix" : "Check", "Sharpness", "Only " + part + " × " + part + " pixels of your photo are used, so it is being enlarged and may look blurry. Use a larger original."));
    else states.push(row(list, "Good", "Sharpness", "Your photo has enough detail for this size. Make sure the face is in focus."));

    states.push(colourfulness(d) < 4 ? row(list, "Fix", "Colour", "This looks like a black and white photo. It must be in colour.")
      : row(list, "Good", "Colour", "It is a colour photo."));

    var bg = readBackground(d, SIDE);
    if (bg.light < 165) states.push(row(list, "Fix", "Background", "The background looks dark. Take the photo again in front of a plain white or off-white wall."));
    else if (bg.light < 205 || bg.uneven > 20 || bg.tint > 26) states.push(row(list, "Check", "Background", "The background may not be plain white or off-white. Look for shadows, colour or objects, and take the photo again if you see any."));
    else states.push(row(list, "Good", "Background", "The edges look light and plain. Check that there are no shadows behind the head."));

    // Cropping cannot repair these, so they stay a problem in the new photo too.
    if (src.clear) states.push(row(list, "Fix", "Edited photo", "This is still the picture with its background removed. Use the original photo."));
    if (src.info.taken && tooOld(src.info.taken, new Date())) states.push(row(list, "Fix", "Date taken", "The camera date is more than six months ago. Take a new photo."));

    var bad = states.filter(function (s) { return s === "Fix"; }).length, look = states.filter(function (s) { return s === "Check"; }).length;
    $("dv-result").textContent = bad ? bad + " to fix" : look ? look + " to check" : "Looks right";
    $("dv-result").closest(".stat").classList.toggle("stat--accent", !bad && !look);
  }

  // Opening a photo ----------------------------------------------------------------------

  function load(img) {
    var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, VIEW / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    var ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    var d = ctx.getImageData(0, 0, c.width, c.height).data, clear = 0;
    for (var i = 3; i < d.length; i += 40) if (d[i] < 200) clear++;
    return { img: img, view: c, k: c.width / w, w: w, h: h, clear: clear > d.length / 40 * 0.02 };
  }

  function open(file) {
    if (!file) return;
    var me = ++loadId;
    $("dv-error").textContent = "";
    var url = URL.createObjectURL(file), img = new Image();
    Promise.all([
      file.arrayBuffer(),
      new Promise(function (ok, no) { img.onload = ok; img.onerror = no; img.src = url; })
    ]).then(function (r) {
      URL.revokeObjectURL(url);
      if (me !== loadId) return;
      if (Math.min(img.naturalWidth, img.naturalHeight) < 100) throw new Error("small");
      src = load(img);
      src.name = file.name || "photo";
      src.bytes = file.size;
      src.info = readFile(new Uint8Array(r[0]));
      var side = Math.min(src.w, src.h);
      box = { side: side, x: (src.w - side) / 2, y: src.h > src.w ? (src.h - side) * 0.25 : 0 };
      marked = false;
      $("dv-fit-note").textContent = "";
      zoomEl.max = Math.max(200, Math.min(600, Math.round(side / 250 * 100)));
      $("dv-info").textContent = src.name + ": " + src.w + " × " + src.h + " px, " + kb(src.bytes);
      $("dv-work").hidden = false;
      checkFile();
      move(box);
    }).catch(function (e) {
      URL.revokeObjectURL(url);
      if (me !== loadId) return;
      $("dv-error").textContent = e && e.message === "small" ? "This picture is too small. Use the original photo from your phone or camera."
        : "This file could not be opened as a photo. Use a JPG or PNG. iPhone HEIC photos need to be saved as JPG first.";
    });
  }

  fileEl.addEventListener("change", function () { open(fileEl.files[0]); });
  ["dragenter", "dragover"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { open(e.dataTransfer.files[0]); });
  document.addEventListener("paste", function (e) {
    var f = e.clipboardData && Array.prototype.filter.call(e.clipboardData.files, function (x) { return /^image\//.test(x.type); })[0];
    if (f) open(f);
  });

  // Drag the photo, or one of the two lines.
  var drag = null;
  frame.addEventListener("pointerdown", function (e) {
    if (!src || e.button > 0) return;
    var line = e.target.closest(".dv-line"), px = box.side / frame.clientWidth;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: px, box: box, line: line && line.getAttribute("data-mark"), from: line && marks[line.getAttribute("data-mark")] };
    try { frame.setPointerCapture(e.pointerId); } catch (err) { /* the drag still works inside the frame */ }
    if (line) line.focus({ preventScroll: true }); else frame.focus({ preventScroll: true });
    e.preventDefault();
  });
  frame.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = (e.clientX - drag.x) * drag.px, dy = (e.clientY - drag.y) * drag.px;
    if (drag.line) setMark(drag.line, Math.max(box.y, Math.min(box.y + box.side, drag.from + dy)));
    else move({ side: box.side, x: drag.box.x - dx, y: drag.box.y - dy });
  });
  ["pointerup", "pointercancel"].forEach(function (n) { frame.addEventListener(n, function () { drag = null; }); });
  frame.addEventListener("keydown", function (e) {
    var step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!src || !step) return;
    e.preventDefault();
    var by = box.side * (e.shiftKey ? 0.05 : 0.005), mark = e.target.getAttribute("data-mark");
    if (mark) { if (step[1]) setMark(mark, marks[mark] + step[1] * by); }
    else move({ side: box.side, x: box.x - step[0] * by, y: box.y - step[1] * by });
  });
  zoomEl.addEventListener("input", function () { if (src) zoomTo(+zoomEl.value); });
  $("dv-fit").addEventListener("click", function () {
    if (!src) return;
    if (!marked) {
      $("dv-fit-note").textContent = "First drag the two lines to the top of the head and the chin.";
      return;
    }
    $("dv-fit-note").textContent = "";
    move(fitHead(marks.top, marks.chin, box.x + box.side / 2, src.w, src.h));
  });
  $("dv-download").addEventListener("click", function () {
    if (!made) return;
    var a = document.createElement("a");
    a.href = made.url;
    a.download = (src.name.replace(/\.[^.]+$/, "") || "photo") + "-dv.jpg";
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
})();
