/* Shows which pictures have been chosen, right under the upload box, with a
   link down to the results. For tools that take several pictures and show
   their results further down the page.

   var list = PickedList(dropzone, { results: resultsEl, onRemove: fn });
   list.render([{ blob: file, name: "photo.jpg" }, ...]);                    */
(function () {
  "use strict";

  function fmtBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
    return (n / 1048576).toFixed(2) + " MB";
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  window.PickedList = function (dropzone, opts) {
    opts = opts || {};
    var box = el("div", "picked-list");
    box.hidden = true;
    var head = el("div", "picked-list__head");
    var status = el("p", "picked-list__status");
    status.setAttribute("role", "status");
    head.appendChild(status);
    var jump = el("button", "btn btn--sm btn--ghost picked-list__jump", "See results ↓");
    jump.type = "button";
    head.appendChild(jump);
    box.appendChild(head);
    var list = el("ul", "picked-list__items");
    box.appendChild(list);
    dropzone.insertAdjacentElement("afterend", box);

    var thumbs = new Map(); // blob -> object URL, kept while the picture is listed

    jump.addEventListener("click", function () {
      if (!opts.results) return;
      opts.results.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    function urlFor(blob) {
      if (!thumbs.has(blob)) thumbs.set(blob, URL.createObjectURL(blob));
      return thumbs.get(blob);
    }

    return {
      render: function (items) {
        var keep = new Set(items.map(function (it) { return it.blob; }));
        thumbs.forEach(function (u, b) {
          if (!keep.has(b)) { URL.revokeObjectURL(u); thumbs.delete(b); }
        });
        list.textContent = "";
        box.hidden = !items.length;
        if (!items.length) { status.textContent = ""; return; }

        var total = items.reduce(function (t, it) { return t + it.blob.size; }, 0);
        status.textContent = "";
        status.appendChild(el("strong", null,
          "✓ " + items.length + (items.length === 1 ? " picture" : " pictures") + " selected"));
        status.appendChild(document.createTextNode(
          (opts.max ? " (up to " + opts.max + ")" : "") + " · " + fmtBytes(total)));
        jump.hidden = !opts.results;

        items.forEach(function (it) {
          var li = el("li", "picked-list__item");
          var img = el("img");
          img.alt = "";
          img.width = 44;
          img.height = 44;
          img.src = urlFor(it.blob);
          li.appendChild(img);
          var name = el("span", "picked-list__name", it.name);
          name.title = it.name;
          li.appendChild(name);
          if (opts.onRemove) {
            var rm = el("button", "picked-list__remove", "×");
            rm.type = "button";
            rm.setAttribute("aria-label", "Remove " + it.name);
            rm.addEventListener("click", function () { opts.onRemove(it); });
            li.appendChild(rm);
          }
          list.appendChild(li);
        });
      }
    };
  };
})();
