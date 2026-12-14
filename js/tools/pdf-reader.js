/* PDF Viewer page: opens a file in the shared viewer (js/pdf-viewer.js). */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var drop = $("pr-drop");
  if (!drop) return;
  var viewer = window.PdfViewer($("pr-view"));

  function open(file) {
    if (!file) return;
    $("pr-error").textContent = "";
    viewer.open(file, { title: file.name }).catch(function (e) {
      viewer.close();
      $("pr-error").textContent = e && e.name === "PasswordException"
        ? "This PDF is protected with a password, so it can't be opened here."
        : "This file couldn't be opened. It may be damaged, or not really a PDF.";
    });
    $("pr-file").value = "";
  }

  $("pr-file").addEventListener("change", function () { open(this.files[0]); });
  ["dragenter", "dragover"].forEach(function (n) {
    drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add("is-over"); });
  });
  drop.addEventListener("dragleave", function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("is-over");
    open(e.dataTransfer.files[0]);
  });
})();
