/* Merge PDF: join several PDFs in the browser with pdf-lib (window.PDFLib). */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("merge");
  if (!form) return;

  var drop = $("m-drop");
  var input = $("m-file");
  var list = $("m-list");
  var errorEl = $("m-error");
  var statusEl = $("m-status");
  var mergeBtn = $("m-merge");
  var clearBtn = $("m-clear");
  var result = $("m-result");
  var link = $("m-download");

  var items = [];   // { id, name, size, pages, doc }
  var nextId = 1;
  var busy = false;
  var url = null;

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

  // True if "%PDF-" appears near the start, as it must in a PDF file.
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

  // Resolves to a PDFDocument, or rejects with a readable message.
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

  function setStatus(msg) { statusEl.textContent = msg; }

  var viewer = window.PdfViewer($("m-view"));
  var viewing = null;      // id of the file on show
  function look(it) {
    viewing = it ? it.id : null;
    if (it) viewer.open(it.file, { title: it.name }).catch(function () { viewer.close(); });
    else viewer.close();
  }

  function resetResult() {
    if (url) { URL.revokeObjectURL(url); url = null; }
    result.hidden = true;
    link.setAttribute("href", "#");
    $("m-size").textContent = "–";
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
    var pages = 0;
    items.forEach(function (it, i) {
      pages += it.pages;
      var li = document.createElement("li");
      li.className = "file-item";

      var name = document.createElement("span");
      name.className = "file-item__name";
      name.textContent = it.name;

      var meta = document.createElement("span");
      meta.className = "file-item__meta";
      meta.textContent = it.pages + (it.pages === 1 ? " page" : " pages") + " · " + fmtSize(it.size);

      var actions = document.createElement("span");
      actions.className = "file-item__actions";
      if (it.id === viewing) li.classList.add("is-on");
      actions.appendChild(iconButton("Show " + it.name, "Show", "show", it.id, false));
      actions.appendChild(iconButton("Move " + it.name + " up", "↑", "up", it.id, i === 0));
      actions.appendChild(iconButton("Move " + it.name + " down", "↓", "down", it.id, i === items.length - 1));
      actions.appendChild(iconButton("Remove " + it.name, "✕", "remove", it.id, false));

      li.appendChild(name);
      li.appendChild(meta);
      li.appendChild(actions);
      list.appendChild(li);
    });
    $("m-count").textContent = String(items.length);
    $("m-pages").textContent = String(pages);
    mergeBtn.disabled = busy || items.length < 2;
    clearBtn.disabled = busy || items.length === 0;
    input.disabled = busy;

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
    var done = 0;

    var chain = Promise.resolve();
    files.forEach(function (file) {
      chain = chain.then(function () {
        setStatus("Reading " + file.name + " (" + (done + 1) + " of " + files.length + ")…");
        return loadPdf(file).then(function (doc) {
          items.push({ id: nextId++, file: file, name: file.name, size: file.size, pages: doc.getPageCount(), doc: doc });
        }, function (err) {
          problems.push(file.name + " " + err.message);
        }).then(function () { done++; });
      });
    });

    chain.then(function () {
      busy = false;
      errorEl.textContent = problems.join(" ");
      setStatus(items.length === 1 ? "Add at least one more PDF to merge." : "");
      if (items.length) look(items[items.length - 1]);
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
    if (action === "show") {
      look(items.filter(function (it) { return it.id === id; })[0]);
      render({ action: action, id: id });
      return;
    }
    if (action === "up") move(id, -1);
    else if (action === "down") move(id, 1);
    else if (action === "remove") {
      items = items.filter(function (it) { return it.id !== id; });
      if (viewing === id || !viewing) look(items[0]);
    }
    resetResult();
    setStatus("");
    render({ action: action, id: id });
  });

  mergeBtn.addEventListener("click", function () {
    if (busy || items.length < 2) return;
    errorEl.textContent = "";
    resetResult();
    busy = true;
    render();

    var out;
    var chain = PDFDocument.create().then(function (doc) { out = doc; });
    items.forEach(function (it, i) {
      chain = chain.then(function () {
        setStatus("Adding " + it.name + " (" + (i + 1) + " of " + items.length + ")…");
        return out.copyPages(it.doc, it.doc.getPageIndices()).then(function (pages) {
          pages.forEach(function (p) { out.addPage(p); });
        });
      });
    });

    chain.then(function () {
      setStatus("Saving the merged file…");
      return out.save();
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: "application/pdf" });
      url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      result.hidden = false;
      $("m-size").textContent = fmtSize(blob.size);
      setStatus("Done: " + out.getPageCount() + " pages. Check them above, then press Download.");
      viewing = null;
      viewer.open(blob, { title: "Merged file", download: { href: url, name: "merged.pdf" } });
    }).catch(function () {
      errorEl.textContent = "Something went wrong while merging. One of the files may be damaged, " +
        "or your device ran out of memory. Try fewer or smaller files.";
      setStatus("");
    }).then(function () {
      busy = false;
      render();
    });
  });

  clearBtn.addEventListener("click", function () {
    if (busy) return;
    items = [];
    look(null);
    errorEl.textContent = "";
    setStatus("");
    resetResult();
    render();
    input.focus();
  });

  input.addEventListener("change", function () { addFiles(input.files); });

  // Drag and drop onto the box.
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
  // A file dropped just outside the box should not make the browser open it.
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  render();
  setStatus("Add two or more PDF files to get started.");
})();
