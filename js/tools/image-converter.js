/* Image converter: decode any image the browser can open (PNG, JPEG, WebP, GIF,
   BMP, SVG...) and re-encode it as PNG, JPEG or WebP with canvas.toBlob. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("cv-file");
  if (!fileEl) return;

  var drop = $("cv-drop");
  var formatEl = $("cv-format");
  var qEl = $("cv-q");
  var bgEl = $("cv-bg");
  var scaleEl = $("cv-scale");
  var errorEl = $("cv-error");
  var noteEl = $("cv-note");
  var preview = $("cv-preview");
  var download = $("cv-download");
  var resultEl = $("cv-result");

  var EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
  var NAME = {
    "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP", "image/gif": "GIF",
    "image/bmp": "BMP", "image/x-ms-bmp": "BMP", "image/svg+xml": "SVG", "image/avif": "AVIF"
  };
  var BY_EXT = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif"
  };
  var MAX_SIDE = 10000;
  var MAX_AREA = 50000000;

  var src = null;   // { img, name, type, size, w, h }
  var outUrl = null;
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

  function typeOf(file) {
    if (file.type) return file.type;
    var m = /\.([a-z0-9]+)$/i.exec(file.name || "");
    return (m && BY_EXT[m[1].toLowerCase()]) || "";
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

  function encode(canvas, type, q) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error("encode"));
      }, type, q);
    });
  }

  function hasTransparency(ctx, w, h) {
    try {
      var d = ctx.getImageData(0, 0, w, h).data;
      for (var i = 3; i < d.length; i += 4) {
        if (d[i] < 255) return true;
      }
    } catch (e) { /* unreadable canvas: treat as opaque */ }
    return false;
  }

  function setOut(inp, out, dims, alpha) {
    $("cv-in").textContent = inp || "-";
    $("cv-out").textContent = out || "-";
    $("cv-dims").textContent = dims || "-";
    $("cv-alpha").textContent = alpha || "-";
  }

  function clearOutput() {
    if (outUrl) { URL.revokeObjectURL(outUrl); outUrl = null; }
    resultEl.hidden = true;
    preview.removeAttribute("src");
    download.removeAttribute("href");
  }

  function syncFields() {
    var type = formatEl.value;
    qEl.disabled = type === "image/png";
    bgEl.disabled = type !== "image/jpeg";
    $("cv-q-val").textContent = qEl.value;
  }

  function render() {
    var id = ++runId;
    syncFields();
    if (!src) return;
    var type = formatEl.value;
    var scale = parseFloat(scaleEl.value) || 1;
    var w = Math.max(1, Math.round(src.w * scale));
    var h = Math.max(1, Math.round(src.h * scale));
    if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_AREA) {
      errorEl.textContent = "At " + scale + "× the image would be " + w + " × " + h +
        " pixels, which is too large for a browser canvas. Choose a smaller scale.";
      clearOutput();
      return;
    }
    errorEl.textContent = "";

    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src.img, 0, 0, w, h);

    var alpha = hasTransparency(ctx, w, h);
    var alphaText = "None";
    if (alpha && type === "image/jpeg") {
      // JPEG cannot store transparency. Paint the chosen colour behind the image;
      // otherwise the encoder would turn transparent pixels black.
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = bgEl.value;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      alphaText = "Filled with " + bgEl.value;
    } else if (alpha) {
      alphaText = "Kept";
    }

    var notes = [];
    if (alpha && type === "image/jpeg") {
      notes.push("This image has transparent areas. JPEG cannot store transparency, so they are filled with the background colour. Choose PNG or WebP to keep them.");
    }
    if (src.type === "image/gif") notes.push("Only one frame of a GIF is converted, so animation is lost.");
    if (src.type === "image/jpeg" && type === "image/png") {
      notes.push("Converting a JPEG to PNG keeps it looking the same but does not restore lost detail, and the file is usually larger.");
    }

    encode(c, type, parseInt(qEl.value, 10) / 100).then(function (blob) {
      c.width = c.height = 0;
      if (id !== runId) return;
      clearOutput();
      var real = EXT[blob.type] ? blob.type : "image/png";
      if (real !== type) notes.push("Your browser could not create " + NAME[type] + ", so it produced " + NAME[real] + " instead.");
      outUrl = URL.createObjectURL(blob);
      preview.src = outUrl;
      preview.alt = "Converted preview of " + src.name;
      download.href = outUrl;
      download.download = baseName(src.name) + EXT[real];
      download.textContent = "Download " + NAME[real] + " (" + fmtBytes(blob.size) + ")";
      resultEl.hidden = false;
      setOut((NAME[src.type] || "Image") + ", " + fmtBytes(src.size),
        NAME[real] + ", " + fmtBytes(blob.size),
        w + " × " + h,
        alphaText);
      noteEl.textContent = notes.join(" ");
    }, function () {
      if (id !== runId) return;
      clearOutput();
      errorEl.textContent = "Your browser could not encode this image. Try a smaller scale or another format.";
    });
  }

  function schedule() {
    syncFields();
    clearTimeout(timer);
    timer = setTimeout(render, 200);
  }

  var picked = window.ImagePreview($("cv-drop"));

  function useImage(blob, name) {
    var type = typeOf({ type: blob.type, name: name });
    if (!/^image\//.test(type)) {
      errorEl.textContent = "That file is not an image. Choose a PNG, JPG, WebP, GIF, BMP or SVG file.";
      return;
    }
    // An SVG with no MIME type from the OS will not render; label it by extension.
    if (!blob.type) blob = blob.slice(0, blob.size, type);
    loadImage(blob).then(function (img) {
      var w = img.naturalWidth, h = img.naturalHeight;
      if (!w || !h) {
        errorEl.textContent = "The browser could not tell this image's size. If it is an SVG, add width and height attributes to its <svg> tag.";
        return;
      }
      src = { img: img, name: name || "image", type: type, size: blob.size, w: w, h: h };
      picked.show(blob, src.name, (NAME[type] || type) + ", " + w + " × " + h + " px, " + fmtBytes(blob.size));
      render();
    }, function () {
      errorEl.textContent = "Your browser could not open this file as an image. It may be damaged, or a format this browser cannot read.";
    });
  }

  // A transparent PNG badge, to show what happens when converting to JPEG.
  function makeSample() {
    var c = document.createElement("canvas");
    c.width = 480;
    c.height = 320;
    var x = c.getContext("2d");
    x.fillStyle = "#2a6f97";
    x.beginPath();
    x.arc(160, 160, 120, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "rgba(244, 184, 96, 0.8)";
    x.beginPath();
    x.arc(320, 160, 120, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#ffffff";
    x.font = "bold 44px sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("PNG", 240, 160);
    encode(c, "image/png").then(function (b) {
      fileEl.value = "";
      formatEl.value = "image/jpeg";
      useImage(b, "sample.png");
    }, function () {
      errorEl.textContent = "Could not create the sample image in this browser.";
    });
  }

  if (!webpOK) {
    var opt = formatEl.querySelector('option[value="image/webp"]');
    if (opt) {
      opt.disabled = true;
      opt.textContent = "WebP (not supported by this browser)";
    }
    if (formatEl.value === "image/webp") formatEl.value = "image/png";
    $("cv-webp-note").textContent = "Your browser cannot create WebP files, so the WebP option is turned off. It can still open WebP files and convert them to PNG or JPEG.";
  }

  [formatEl, scaleEl, bgEl].forEach(function (e) { e.addEventListener("change", schedule); });
  [qEl, bgEl].forEach(function (e) { e.addEventListener("input", schedule); });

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

  $("cv-sample").addEventListener("click", makeSample);

  syncFields();
  setOut();
})();
