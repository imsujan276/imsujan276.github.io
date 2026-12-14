/* Image to Base64: read the file's original bytes with FileReader.readAsDataURL
   (no re-encoding) and offer the data URI, raw Base64, an <img> tag and CSS. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var fileEl = $("b64-file");
  if (!fileEl) return;

  var drop = $("b64-drop");
  var errorEl = $("b64-error");
  var outEl = $("b64-out");
  var noteEl = $("b64-note");
  var picked = window.ImagePreview(drop);

  var MAX_BYTES = 20 * 1048576;
  var DISPLAY = 240;   // characters shown on screen per line before shortening
  var BY_EXT = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif",
    ico: "image/x-icon"
  };
  var runId = 0;

  var fmtInt = new Intl.NumberFormat("en-US");

  function fmtBytes(n) {
    if (n < 1024) return fmtInt.format(n) + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  function mimeOf(blob, name) {
    if (blob.type && blob.type !== "application/octet-stream") return blob.type;
    var m = /\.([a-z0-9]+)$/i.exec(name || "");
    return (m && BY_EXT[m[1].toLowerCase()]) || "";
  }

  function copyText(text, btn) {
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy"; }, 1500);
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand("copy")) done();
      } catch (e) { /* nothing more we can do */ }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function shorten(s) {
    if (s.length <= DISPLAY) return s;
    return s.slice(0, DISPLAY - 40) + " … " + s.slice(-30);
  }

  function setStats(orig, len, inc, dims) {
    $("b64-orig").textContent = orig || "–";
    $("b64-len").textContent = len || "–";
    $("b64-inc").textContent = inc || "–";
    $("b64-dims").textContent = dims || "–";
  }

  function clear() {
    outEl.textContent = "";
    noteEl.textContent = "";
    picked.clear();
    setStats();
  }

  function addLine(label, value) {
    var li = document.createElement("li");
    li.className = "copy-line";
    var l = document.createElement("span");
    l.className = "copy-line__label";
    l.textContent = label;
    var code = document.createElement("code");
    code.textContent = shorten(value);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = "Copy";
    btn.setAttribute("aria-label", "Copy " + label);
    btn.addEventListener("click", function () { copyText(value, btn); });
    li.appendChild(l);
    li.appendChild(code);
    li.appendChild(btn);
    outEl.appendChild(li);
  }

  function show(dataUri, mime, size, w, h) {
    var comma = dataUri.indexOf(",");
    var raw = dataUri.slice(comma + 1);
    var uri = "data:" + mime + ";base64," + raw;
    var inc = size > 0 ? (raw.length / size - 1) * 100 : 0;

    setStats(fmtBytes(size),
      fmtInt.format(raw.length) + " chars",
      "+" + inc.toFixed(1) + "%",
      w + " × " + h);

    outEl.textContent = "";
    addLine("Data URI", uri);
    addLine("Base64", raw);
    addLine("<img> tag", '<img src="' + uri + '" width="' + w + '" height="' + h + '" alt="">');
    addLine("CSS", 'background-image: url("' + uri + '");');

    var notes = ["The data URI is " + fmtInt.format(uri.length) + " characters: " +
      fmtInt.format(raw.length) + " of Base64 plus the " + (uri.length - raw.length) +
      "-character prefix \u201Cdata:" + mime + ";base64,\u201D."];
    if (uri.length > DISPLAY) notes.push("Long values are shortened on screen; Copy always copies the full text.");
    if (size > 10240) notes.push("At " + fmtBytes(size) + " this image is usually better served as a separate file.");
    noteEl.textContent = notes.join(" ");

  }

  function useFile(blob, name) {
    var id = ++runId;
    var mime = mimeOf(blob, name);
    errorEl.textContent = "";
    if (!/^image\//.test(mime)) {
      clear();
      errorEl.textContent = "That file is not an image. Choose a PNG, JPG, WebP, GIF, SVG or ICO file.";
      return;
    }
    if (blob.size === 0) {
      clear();
      errorEl.textContent = "That file is empty.";
      return;
    }
    if (blob.size > MAX_BYTES) {
      clear();
      errorEl.textContent = "That file is " + fmtBytes(blob.size) + ". Files over 20 MB are too large to inline sensibly.";
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      if (id !== runId) return;
      var dataUri = String(reader.result);
      // Check it really decodes as an image, and read its pixel size.
      var probe = new Image();
      probe.onload = function () {
        if (id !== runId) return;
        show(dataUri, mime, blob.size, probe.naturalWidth, probe.naturalHeight);
        picked.show(mime === blob.type ? blob : blob.slice(0, blob.size, mime), name || "Image",
          probe.naturalWidth + " × " + probe.naturalHeight + " px, " + fmtBytes(blob.size));
      };
      probe.onerror = function () {
        if (id !== runId) return;
        clear();
        errorEl.textContent = "Your browser could not open this file as an image. It may be damaged or in an unsupported format.";
      };
      probe.src = "data:" + mime + ";base64," + dataUri.slice(dataUri.indexOf(",") + 1);
    };
    reader.onerror = function () {
      if (id !== runId) return;
      clear();
      errorEl.textContent = "The file could not be read.";
    };
    reader.readAsDataURL(blob);
  }

  fileEl.addEventListener("change", function () {
    var f = fileEl.files && fileEl.files[0];
    if (f) useFile(f, f.name);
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
    if (f) useFile(f, f.name);
  });

  document.addEventListener("paste", function (e) {
    var list = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].kind === "file" && /^image\//.test(list[i].type)) {
        var f = list[i].getAsFile();
        if (f) { useFile(f, f.name || "pasted-image.png"); return; }
      }
    }
  });

  clear();
})();
