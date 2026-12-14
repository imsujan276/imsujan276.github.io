/* Split PDF: extract a page range, or split into single pages, with pdf-lib. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("split");
  if (!form) return;

  var drop = $("s-drop");
  var input = $("s-file");
  var list = $("s-list");
  var rangeEl = $("s-range");
  var rangeField = $("s-range-field");
  var errorEl = $("s-error");
  var statusEl = $("s-status");
  var runBtn = $("s-run");
  var clearBtn = $("s-clear");
  var result = $("s-result");
  var link = $("s-download");
  var pagesList = $("s-pages");
  var pagesTitle = $("s-pages-title");

  var src = null;   // { name, base, size, pages, doc }
  var busy = false;
  var urls = [];

  if (!window.PDFLib) {
    errorEl.textContent = "The PDF library did not load. Reload the page and try again.";
    return;
  }
  var PDFDocument = window.PDFLib.PDFDocument;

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

  function loadPdf(file) {
    return readFile(file).then(function (buf) {
      if (!hasPdfHeader(buf)) throw new Error("is not a PDF file.");
      return PDFDocument.load(buf, { updateMetadata: false }).then(function (doc) {
        var n = 0;
        try { n = doc.getPageCount(); } catch (e) { n = 0; }
        if (n < 1) throw new Error("could not be read. It may be damaged or not a valid PDF.");
        return doc;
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

  /* Parse "1-3, 5, 8-10" (1-based) into 0-based indices in typed order, without
     duplicates. Returns { pages: [...] } or { error: "..." }. */
  function parseRanges(text, max) {
    var s = String(text).replace(/[–—]/g, "-").trim();
    if (!s) return { error: "Enter the pages to extract, for example 1-3, 5." };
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
    if (!pages.length) return { error: "Enter the pages to extract, for example 1-3, 5." };
    return { pages: pages };
  }

  function mode() {
    return $("s-mode-single").checked ? "single" : "extract";
  }

  function setStatus(msg) { statusEl.textContent = msg; }

  // Pages typed so far, as 1-based numbers; used to mark them in the viewer.
  function picked() {
    var r = src && rangeEl.value.trim() ? parseRanges(rangeEl.value, src.pages) : null;
    return r && r.pages ? r.pages.map(function (i) { return i + 1; }) : [];
  }
  function compact(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var a = list[i], b = a;
      while (list[i + 1] === b + 1) { b = list[++i]; }
      out.push(a === b ? String(a) : a + "-" + b);
    }
    return out.join(", ");
  }
  var viewer = window.PdfViewer($("s-view"), {
    marked: function (n) { return mode() === "extract" && picked().indexOf(n) !== -1; },
    action: {
      label: function (n) {
        if (showing !== "source" || mode() !== "extract") return "";
        return picked().indexOf(n) === -1 ? "Take page " + n : "Leave out page " + n;
      },
      run: function (n) {
        var list = picked(), at = list.indexOf(n);
        if (at === -1) list.push(n); else list.splice(at, 1);
        rangeEl.value = compact(list);
        resetResult();
        check();
      }
    }
  });
  var showing = "source";
  function look(blob, what, info) {
    showing = what;
    viewer.open(blob, info).catch(function () { viewer.close(); });
  }

  function resetResult() {
    urls.forEach(function (u) { URL.revokeObjectURL(u); });
    urls = [];
    result.hidden = true;
    link.setAttribute("href", "#");
    pagesList.textContent = "";
    pagesTitle.hidden = true;
  }

  function pad(n, width) {
    var s = String(n);
    while (s.length < width) s = "0" + s;
    return s;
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
    meta.textContent = src.pages + (src.pages === 1 ? " page" : " pages") + " · " + fmtSize(src.size);
    li.appendChild(name);
    li.appendChild(meta);
    list.appendChild(li);
  }

  // Validate the current settings; update the hint, error and button state.
  function check() {
    var m = mode();
    rangeField.style.display = m === "extract" ? "" : "none";
    runBtn.textContent = m === "extract" ? "Extract pages" : "Split into single pages";
    clearBtn.disabled = busy || !src;
    input.disabled = busy;
    if (!src) { runBtn.disabled = true; return null; }

    if (m === "single") {
      errorEl.textContent = "";
      runBtn.disabled = busy;
      if (!busy) {
        setStatus(src.pages === 1 ? "This PDF has only one page, so splitting gives the same single page."
          : "This will create " + src.pages + " separate PDF files.");
      }
      return { single: true };
    }

    if (!rangeEl.value.trim()) {   // not filled in yet
      errorEl.textContent = "";
      runBtn.disabled = true;
      if (!busy) setStatus("This PDF has " + src.pages + (src.pages === 1 ? " page." : " pages.") +
        " Type the pages to extract, for example 1-3, 5.");
      return null;
    }
    var r = parseRanges(rangeEl.value, src.pages);
    errorEl.textContent = r.error || "";
    runBtn.disabled = busy || !!r.error;
    if (!busy) {
      setStatus(r.error ? "" : r.pages.length + (r.pages.length === 1 ? " page" : " pages") +
        " selected out of " + src.pages + ".");
    }
    return r.error ? null : r;
  }

  function setFile(file) {
    if (!file || busy) return;
    resetResult();
    errorEl.textContent = "";
    busy = true;
    check();
    setStatus("Reading " + file.name + "…");
    loadPdf(file).then(function (doc) {
      src = {
        name: file.name,
        base: file.name.replace(/\.pdf$/i, "") || "document",
        size: file.size,
        pages: doc.getPageCount(),
        doc: doc,
        file: file
      };
      look(file, "source", { title: file.name });
    }, function (err) {
      src = null;
      busy = false;
      renderFile();
      check();
      setStatus("");
      errorEl.textContent = file.name + " " + err.message;
      return "failed";
    }).then(function (state) {
      input.value = "";
      if (state === "failed") return;
      busy = false;
      renderFile();
      check();
    });
  }

  function extract(indices) {
    return PDFDocument.create().then(function (out) {
      return out.copyPages(src.doc, indices).then(function (pages) {
        pages.forEach(function (p) { out.addPage(p); });
        return out.save();
      });
    });
  }

  function makeUrl(bytes) {
    var blob = new Blob([bytes], { type: "application/pdf" });
    var u = URL.createObjectURL(blob);
    urls.push(u);
    return { url: u, size: blob.size, blob: blob };
  }

  function runExtract(r) {
    setStatus("Extracting " + r.pages.length + (r.pages.length === 1 ? " page" : " pages") + "…");
    return extract(r.pages).then(function (bytes) {
      var made = makeUrl(bytes);
      var fname = src.base + "-extract.pdf";
      link.setAttribute("href", made.url);
      link.setAttribute("download", fname);
      link.textContent = "Download " + fname + " (" + fmtSize(made.size) + ")";
      result.hidden = false;
      setStatus("Done: " + r.pages.length + (r.pages.length === 1 ? " page" : " pages") +
        ". Check the pages above, then press Download.");
      look(made.blob, "result", { title: fname, download: { href: made.url, name: fname } });
    });
  }

  function runSingle() {
    var total = src.pages;
    var width = Math.max(3, String(total).length);
    pagesTitle.hidden = false;
    var i = 0;
    function next() {
      if (i >= total) return Promise.resolve();
      setStatus("Creating page " + (i + 1) + " of " + total + "…");
      var index = i;
      return extract([index]).then(function (bytes) {
        var made = makeUrl(bytes);
        var fname = src.base + "-page-" + pad(index + 1, width) + ".pdf";
        var li = document.createElement("li");
        li.className = "file-item";
        var name = document.createElement("span");
        name.className = "file-item__name";
        name.textContent = "Page " + (index + 1);
        var meta = document.createElement("span");
        meta.className = "file-item__meta";
        meta.textContent = fmtSize(made.size);
        var actions = document.createElement("span");
        actions.className = "file-item__actions";
        var a = document.createElement("a");
        a.className = "copy-btn";
        a.href = made.url;
        a.setAttribute("download", fname);
        a.textContent = "Download";
        a.setAttribute("aria-label", "Download " + fname);
        actions.appendChild(a);
        li.appendChild(name);
        li.appendChild(meta);
        li.appendChild(actions);
        pagesList.appendChild(li);
        i++;
        // Let the page repaint between pages so progress stays visible.
        return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(next);
      });
    }
    return next().then(function () {
      setStatus("Done: " + total + (total === 1 ? " file" : " files") + ". Download the pages you need from the list.");
    });
  }

  runBtn.addEventListener("click", function () {
    if (busy || !src) return;
    var r = check();
    if (!r) return;
    resetResult();
    busy = true;
    check();
    var job = r.single ? runSingle() : runExtract(r);
    job.then(function () { return ""; }, function () {
      return "Something went wrong while creating the new PDF. The file may be " +
        "damaged, or your device ran out of memory.";
    }).then(function (failure) {
      busy = false;
      var keep = failure ? "" : statusEl.textContent;
      check();
      setStatus(keep);
      if (failure) errorEl.textContent = failure;
    });
  });

  clearBtn.addEventListener("click", function () {
    if (busy) return;
    src = null;
    viewer.close();
    resetResult();
    errorEl.textContent = "";
    renderFile();
    check();
    setStatus("Choose a PDF to split.");
    input.focus();
  });

  rangeEl.addEventListener("input", function () { if (!busy) { resetResult(); check(); viewer.refresh(); } });
  $("s-mode-extract").addEventListener("change", function () { if (!busy) { resetResult(); check(); viewer.refresh(); } });
  $("s-mode-single").addEventListener("change", function () { if (!busy) { resetResult(); check(); viewer.refresh(); } });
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
      errorEl.textContent = "Drop one PDF at a time. To combine files, use the Merge PDF tool.";
      return;
    }
    setFile(files && files[0]);
  });
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  check();
  setStatus("Choose a PDF to split.");
})();
