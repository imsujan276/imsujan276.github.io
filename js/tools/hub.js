/* Tools page: search and category filter. Without JavaScript the page is a
   plain list, and the category buttons jump to their section. */
(function () {
  "use strict";

  var q = document.getElementById("hub-q");
  if (!q) return;
  var all = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var chips = all(".hub-chip"), groups = all(".hub-group");
  var start = document.querySelector(".hub-start");
  var none = document.getElementById("hub-none"), status = document.getElementById("hub-status");
  var cat = "all";

  function fold(s) {
    return s.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();
  }

  function apply() {
    var words = fold(q.value).split(" ").filter(Boolean);
    var shown = 0;
    groups.forEach(function (g) {
      var inCat = cat === "all" || g.id === cat, any = 0;
      Array.prototype.forEach.call(g.querySelectorAll("li[data-words]"), function (li) {
        // Every word typed must start, or be inside, one of the tool's words.
        var hit = inCat && words.every(function (w) { return li.dataset.words.indexOf(w) !== -1; });
        li.hidden = !hit;
        if (hit) any++;
      });
      g.hidden = !any;
      shown += any;
    });
    chips.forEach(function (c) {
      var on = c.dataset.cat === cat;
      c.classList.toggle("is-on", on);
      if (on) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current");
    });
    start.hidden = words.length > 0 || cat !== "all";
    none.hidden = shown > 0;
    document.querySelector(".hub").classList.toggle("is-filtered", start.hidden);
    status.textContent = words.length && shown ? shown + (shown === 1 ? " tool" : " tools") + " found" : "";
  }

  function setCat(next) {
    cat = chips.some(function (c) { return c.dataset.cat === next; }) ? next : "all";
    apply();
  }

  chips.forEach(function (c) {
    c.addEventListener("click", function (e) {
      e.preventDefault();
      // Keep the choice in the address, so Back and shared links work.
      history.replaceState(null, "", c.dataset.cat === "all" ? location.pathname : "#" + c.dataset.cat);
      setCat(c.dataset.cat);
    });
  });

  q.addEventListener("input", function () {
    // A search looks everywhere, not only in the chosen category.
    if (q.value.trim()) cat = "all";
    apply();
  });
  q.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      var first = all(".hub-group:not([hidden]) li:not([hidden]) a.hub-card")[0];
      if (first && q.value.trim()) { e.preventDefault(); first.click(); }
    } else if (e.key === "Escape") {
      q.value = "";
      apply();
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    q.focus();
  });
  document.getElementById("hub-reset").addEventListener("click", function () {
    q.value = "";
    setCat("all");
    q.focus();
  });
  window.addEventListener("hashchange", function () { setCat(location.hash.slice(1)); });

  // An ad blocker hides the ad itself; take its empty place out of the list too.
  window.addEventListener("load", function () {
    setTimeout(function () {
      all(".hub-ad > .ad-spot:not([hidden])").forEach(function (a) {
        if (getComputedStyle(a).display === "none" && !document.querySelector(".hub.is-filtered")) a.parentNode.hidden = true;
      });
    }, 500);
  });

  document.querySelector(".hub-search").hidden = false;
  setCat(location.hash.slice(1));
})();
