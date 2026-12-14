/* PDF to JPG/PNG. Pages are drawn with pdf.js (Apache 2.0), in the browser. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  if (!$("pj")) return;

  var doc = null, name = "", made = [], busy = false, run = 0;
  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

  function fail(m) { $("pj-error").textContent = m || ""; }
  function status(m) { $("pj-status").textContent = m || ""; }
  function size(n) { return n < 1048576 ? fmt.format(n / 1024) + " KB" : fmt.format(n / 1048576) + " MB"; }

  function clearResults() {
    run++;
    made.forEach(function (m) { URL.revokeObjectURL(m.url); });
    made = [];
    $("pj-list").textContent = "";
    $("pj-zip").hidden = true;
  }

  function buttons() {
    $("pj-run").disabled = !doc || busy;
    $("pj-clear").disabled = !doc;
  }

  // "1-3, 5" -> [1, 2, 3, 5]; empty means every page.
  function wanted(text, max) {
    var out = [];
    if (!text.trim()) {
      for (var i = 1; i <= max; i++) out.push(i);
      return { pages: out };
    }
    var parts = text.replace(/[–—]/g, "-").split(/[,;]+/);
    for (var k = 0; k < parts.length; k++) {
      var p = parts[k].trim();
      if (!p) continue;
      var m = /^(\d+)(?:\s*-\s*(\d*))?$/.exec(p);
      if (!m) return { error: "“" + p + "” is not a page number. Use numbers such as 2 or 1-3." };
      var a = +m[1], b = m[2] === undefined ? a : m[2] === "" ? max : +m[2];
      if (a < 1 || a > max || b > max) return { error: "This PDF has pages 1 to " + max + "." };
      if (b < a) return { error: "In " + p + ", the first page comes after the last." };
      for (var n = a; n <= b; n++) if (out.indexOf(n) === -1) out.push(n);
    }
    return out.length ? { pages: out } : { error: "Type the pages you want, or leave the box empty for all." };
  }

  function picked() {
    var t = $("pj-range").value;
    return doc && t.trim() ? wanted(t, doc.numPages).pages || [] : [];
  }

  var viewer = window.PdfViewer($("pj-view"), {
    marked: function (n) { return picked().indexOf(n) !== -1; },
    action: {
      label: function (n) { return picked().indexOf(n) === -1 ? "Only convert page " + n : "Leave out page " + n; },
      run: function (n) {
        var list = picked(), at = list.indexOf(n);
        if (at === -1) list.push(n); else list.splice(at, 1);
        $("pj-range").value = list.sort(function (a, b) { return a - b; }).join(", ");
        fail("");
      }
    }
  });

  function openFile(file) {
    if (!file) return;
    clearResults();
    fail("");
    status("Opening…");
    if (doc) { doc.destroy(); doc = null; }
    viewer.close();
    buttons();
    window.PdfViewer.read(file).then(function (d) {
      doc = d;
      name = file.name.replace(/\.pdf$/i, "");
      $("pj-range").value = "";
      status("This PDF has " + d.numPages + (d.numPages === 1 ? " page." : " pages."));
      buttons();
      return viewer.open(file, { title: file.name });
    }).catch(function (e) {
      status("");
      $("pj-file").value = "";
      fail(e && e.name === "PasswordException" ? "This PDF is protected with a password, so it can't be opened here."
        : "This file couldn't be opened. It may be damaged, or not really a PDF.");
    });
  }

  function convert() {
    if (!doc || busy) return;
    var w = wanted($("pj-range").value, doc.numPages);
    fail(w.error);
    if (w.error) return;
    clearResults();
    busy = true;
    buttons();
    var mine = run, type = $("pj-type").value, ext = type === "image/png" ? "png" : "jpg";
    var scale = $("pj-dpi").value / 72, digits = Math.max(String(doc.numPages).length, 2), smaller = false;
    var chain = Promise.resolve();

    w.pages.forEach(function (n, i) {
      chain = chain.then(function () {
        if (mine !== run) return;
        status("Page " + (i + 1) + " of " + w.pages.length + "…");
        return doc.getPage(n).then(function (pg) {
          var one = pg.getViewport({ scale: 1 });
          // Phones can't hold very large pictures, so huge pages are made a little smaller.
          var s = Math.min(scale, Math.sqrt(36e6 / (one.width * one.height)));
          if (s < scale) smaller = true;
          var vp = pg.getViewport({ scale: s }), c = document.createElement("canvas");
          c.width = Math.round(vp.width);
          c.height = Math.round(vp.height);
          var x = c.getContext("2d");
          x.fillStyle = "#ffffff";
          x.fillRect(0, 0, c.width, c.height);
          return pg.render({ canvasContext: x, viewport: vp }).promise.then(function () {
            return new Promise(function (resolve, reject) {
              c.toBlob(function (b) { if (b) resolve(b); else reject(new Error("no picture")); }, type, 0.9);
            });
          }).then(function (blob) {
            if (mine === run) add(blob, n, c.width, c.height, name + "-page-" + ("0000" + n).slice(-digits) + "." + ext);
            c.width = c.height = 0;
          });
        });
      });
    });

    chain.then(function () {
      if (mine !== run) return;
      var total = made.reduce(function (t, m) { return t + m.blob.size; }, 0);
      status(made.length + (made.length === 1 ? " picture" : " pictures") + " ready, " + size(total) + " in all." +
        (smaller ? " Very large pages were made a little smaller." : ""));
      $("pj-zip").hidden = made.length < 2;
    }).catch(function () {
      if (mine !== run) return;
      status("");
      fail("A page couldn't be turned into a picture. Try a smaller quality or fewer pages.");
    }).then(function () { busy = false; buttons(); });
  }

  function add(blob, n, w, h, file) {
    var m = { blob: blob, url: URL.createObjectURL(blob), name: file };
    made.push(m);
    var li = document.createElement("li"), im = document.createElement("img");
    im.src = m.url;
    im.alt = "Page " + n;
    var t = document.createElement("span");
    t.textContent = "Page " + n + " · " + w + " × " + h + " · " + size(blob.size);
    var a = document.createElement("a");
    a.className = "btn btn--sm btn--ghost";
    a.href = m.url;
    a.download = file;
    a.textContent = "Download";
    li.appendChild(im);
    li.appendChild(t);
    li.appendChild(a);
    $("pj-list").appendChild(li);
  }

  $("pj-zip").addEventListener("click", function () { window.downloadZip(made, name + "-pictures.zip"); });

  var drop = $("pj-drop");
  $("pj-file").addEventListener("change", function () { openFile(this.files[0]); });
  ["dragenter", "dragover"].forEach(function (n) {
    drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
  });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("is-over");
    openFile(e.dataTransfer.files[0]);
  });
  $("pj-range").addEventListener("input", function () { fail(""); viewer.refresh(); });
  $("pj-run").addEventListener("click", convert);
  $("pj-clear").addEventListener("click", function () {
    clearResults();
    if (doc) doc.destroy();
    doc = null;
    busy = false;
    viewer.close();
    $("pj-file").value = "";
    $("pj-range").value = "";
    fail("");
    status("");
    buttons();
    $("pj-file").click();
  });
  buttons();
})();
