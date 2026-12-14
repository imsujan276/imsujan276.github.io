/* Rotate PDF: add 90/180/270 degrees to the /Rotate value of all or chosen pages. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("rotate");
  if (!form) return;

  var drop = $("r-drop");
  var input = $("r-file");
  var list = $("r-list");
  var angleEl = $("r-angle");
  var whichEl = $("r-which");
  var rangeEl = $("r-range");
  var rangeField = $("r-range-field");
  var errorEl = $("r-error");
  var statusEl = $("r-status");
  var runBtn = $("r-run");
  var clearBtn = $("r-clear");
  var result = $("r-result");
  var link = $("r-download");

  var src = null;   // { name, base, size, pages, rotated, buf }
  var busy = false;
  var url = null;

  if (!window.PDFLib) {
    errorEl.textContent = "The PDF library did not load. Reload the page and try again.";
    return;
  }
  var PDFDocument = window.PDFLib.PDFDocument;
  var degrees = window.PDFLib.degrees;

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

  function hasPdfHeader(buf) {
    var bytes = new Uint8Array(buf, 0, Math.min(buf.byteLength, 1024));
    for (var i = 0; i + 4 < bytes.length; i++) {
      if (bytes[i] === 37 && bytes[i + 1] === 80 && bytes[i + 2] === 68 &&
          bytes[i + 3] === 70 && bytes[i + 4] === 45) return true;
    }
    return false;
  }

  function isEncryptedError(err) {
    return (window.PDFLib.EncryptedPDFError && err instanceof window.PDFLib.EncryptedPDFError) ||
      /encrypt/i.test(String(err && err.message));
  }

  // Load without touching the document's metadata (title, author, producer).
  function openPdf(buf) {
    return PDFDocument.load(buf, { updateMetadata: false });
  }

  function loadPdf(file) {
    return readFile(file).then(function (buf) {
      if (!hasPdfHeader(buf)) throw new Error("is not a PDF file.");
      return openPdf(buf).then(function (doc) {
        var n = 0;
        try { n = doc.getPageCount(); } catch (e) { n = 0; }
        if (n < 1) throw new Error("could not be read. It may be damaged or not a valid PDF.");
        return { doc: doc, buf: buf };
      }, function (err) {
        if (isEncryptedError(err)) {
          throw new Error("is password-protected or encrypted, so it can't be opened here. " +
            "This tool cannot remove passwords.");
        }
        throw new Error("could not be read. It may be damaged or not a valid PDF.");
      });
    }, function () {
      throw new Error("could not be read from your device.");
    });
  }

  // A page's current rotation (inherited values included), as 0, 90, 180 or 270.
  function currentRotation(page) {
    var a = Math.round(page.getRotation().angle / 90) * 90;
    return ((a % 360) + 360) % 360;
  }

  /* Parse "1-3, 5, 8-10" (1-based) into 0-based indices. */
  function parseRanges(text, max) {
    var s = String(text).replace(/[–—]/g, "-").trim();
    if (!s) return { error: "Enter the pages to rotate, for example 1-3, 5." };
    var parts = s.split(/[,;]+/);
    var seen = {};
    var pages = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].replace(/\s+/g, " ").trim();
      if (!part) continue;
      var m = /^(\d+)(?:\s*-\s*(\d*))?$/.exec(part);
      if (!m) {
        return { error: "\"" + part + "\" is not a page number or range. Use numbers like 4 or 2-6, separated by commas." };
      }
      var a = parseInt(m[1], 10);
      var b = m[2] === undefined ? a : (m[2] === "" ? max : parseInt(m[2], 10));
      if (a < 1 || b < 1) return { error: "Page numbers start at 1." };
      if (a > max) return { error: "Page " + a + " does not exist: this PDF has " + max + (max === 1 ? " page." : " pages.") };
      if (b > max) return { error: "Page " + b + " does not exist: this PDF has " + max + (max === 1 ? " page." : " pages.") };
      if (a > b) return { error: "In " + part + " the first page comes after the last. Write it as " + b + "-" + a + "." };
      for (var p = a; p <= b; p++) {
        if (!seen[p]) { seen[p] = true; pages.push(p - 1); }
      }
    }
    if (!pages.length) return { error: "Enter the pages to rotate, for example 1-3, 5." };
    return { pages: pages };
  }

  function setStatus(msg) { statusEl.textContent = msg; }

  // Pages chosen to turn, as 1-based numbers.
  function chosen(n) {
    if (whichEl.value !== "some") return true;
    var r = src && rangeEl.value.trim() ? parseRanges(rangeEl.value, src.pages) : null;
    return !!(r && r.pages && r.pages.indexOf(n - 1) !== -1);
  }
  var viewer = window.PdfViewer($("r-view"), {
    rotation: function (n) { return chosen(n) ? parseInt(angleEl.value, 10) : 0; },
    marked: function (n) { return whichEl.value === "some" && chosen(n); },
    action: {
      label: function (n) {
        return whichEl.value !== "some" ? "" : chosen(n) ? "Don't turn page " + n : "Turn page " + n;
      },
      run: function (n) {
        var r = rangeEl.value.trim() ? parseRanges(rangeEl.value, src.pages) : { pages: [] };
        var list = (r.pages || []).map(function (i) { return i + 1; }), at = list.indexOf(n);
        if (at === -1) list.push(n); else list.splice(at, 1);
        rangeEl.value = list.sort(function (a, b) { return a - b; }).join(", ");
        resetResult();
        check();
      }
    }
  });

  function resetResult() {
    if (url) { URL.revokeObjectURL(url); url = null; }
    result.hidden = true;
    link.setAttribute("href", "#");
  }

  function renderFile() {
    list.textContent = "";
    if (!src) return;
    var li = document.createElement("li");
    li.className = "file-item";
    var name = document.createElement("span");
    name.className = "file-item__name";
    name.textContent = src.name;
    var meta = document.createElement("span");
    meta.className = "file-item__meta";
    meta.textContent = src.pages + (src.pages === 1 ? " page" : " pages") + " · " + fmtSize(src.size) +
      " · " + (src.rotated ? src.rotated + " already rotated" : "no pages rotated yet");
    li.appendChild(name);
    li.appendChild(meta);
    list.appendChild(li);
  }

  // Validate settings; returns the 0-based page indices to rotate, or null.
  function check() {
    var some = whichEl.value === "some";
    rangeField.style.display = some ? "" : "none";
    clearBtn.disabled = busy || !src;
    input.disabled = busy;
    if (!src) { runBtn.disabled = true; errorEl.textContent = ""; return null; }

    var pages;
    if (some && !rangeEl.value.trim()) {   // not filled in yet
      errorEl.textContent = "";
      runBtn.disabled = true;
      if (!busy) setStatus("Type the pages to rotate, for example 1-3, 5.");
      return null;
    }
    if (some) {
      var r = parseRanges(rangeEl.value, src.pages);
      errorEl.textContent = r.error || "";
      if (r.error) { runBtn.disabled = true; if (!busy) setStatus(""); return null; }
      pages = r.pages;
    } else {
      errorEl.textContent = "";
      pages = [];
      for (var i = 0; i < src.pages; i++) pages.push(i);
    }
    runBtn.disabled = busy;
    if (!busy) {
      setStatus(pages.length + (pages.length === 1 ? " page" : " pages") + " will be rotated " +
        angleEl.options[angleEl.selectedIndex].text + ".");
    }
    return pages;
  }

  function setFile(file) {
    if (!file || busy) return;
    resetResult();
    errorEl.textContent = "";
    busy = true;
    check();
    setStatus("Reading " + file.name + "…");
    loadPdf(file).then(function (res) {
      var rotated = 0;
      res.doc.getPages().forEach(function (p) { if (currentRotation(p)) rotated++; });
      src = {
        name: file.name,
        base: file.name.replace(/\.pdf$/i, "") || "document",
        size: file.size,
        pages: res.doc.getPageCount(),
        rotated: rotated,
        buf: res.buf
      };
      viewer.open(file, { title: "Preview: " + file.name }).catch(function () { viewer.close(); });
      busy = false;
      renderFile();
      check();
    }, function (err) {
      src = null;
      busy = false;
      renderFile();
      check();
      setStatus("");
      errorEl.textContent = file.name + " " + err.message;
    }).then(function () { input.value = ""; });
  }

  runBtn.addEventListener("click", function () {
    if (busy || !src) return;
    var pages = check();
    if (!pages) return;
    var delta = parseInt(angleEl.value, 10);
    resetResult();
    busy = true;
    check();
    setStatus("Rotating " + pages.length + (pages.length === 1 ? " page" : " pages") + "…");

    // Start from the original bytes each time, so repeated downloads do not add up.
    var doc;
    openPdf(src.buf).then(function (d) {
      doc = d;
      var all = doc.getPages();
      pages.forEach(function (i) {
        var p = all[i];
        p.setRotation(degrees((currentRotation(p) + delta) % 360));
      });
      return doc.save({ updateFieldAppearances: false });
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: "application/pdf" });
      url = URL.createObjectURL(blob);
      var fname = src.base + "-rotated.pdf";
      link.setAttribute("href", url);
      link.setAttribute("download", fname);
      link.textContent = "Download " + fname + " (" + fmtSize(blob.size) + ")";
      result.hidden = false;
      busy = false;
      check();
      setStatus("Done: " + pages.length + (pages.length === 1 ? " page" : " pages") +
        " rotated. Press Download to save the new file.");
    }).catch(function () {
      busy = false;
      check();
      setStatus("");
      errorEl.textContent = "Something went wrong while rotating. The file may be damaged, " +
        "or your device ran out of memory.";
    });
  });

  clearBtn.addEventListener("click", function () {
    if (busy) return;
    src = null;
    viewer.close();
    resetResult();
    renderFile();
    check();
    setStatus("Choose a PDF to rotate.");
    input.focus();
  });

  [angleEl, whichEl].forEach(function (el) {
    el.addEventListener("change", function () { if (!busy) { resetResult(); check(); viewer.refresh(); } });
  });
  rangeEl.addEventListener("input", function () { if (!busy) { resetResult(); check(); viewer.refresh(); } });
  input.addEventListener("change", function () { setFile(input.files && input.files[0]); });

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
    var files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length > 1) {
      errorEl.textContent = "Drop one PDF at a time.";
      return;
    }
    setFile(files && files[0]);
  });
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  check();
  setStatus("Choose a PDF to rotate.");
})();
