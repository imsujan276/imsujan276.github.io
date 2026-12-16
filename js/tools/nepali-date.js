/* Nepali date converter: BS to AD and AD to BS, using js/nepali-calendar.js. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var adEl = $("nd-ad");
  if (!adEl) return;

  var NC = window.NepaliCalendar;
  var bs = NC.bsInput($("nd-bs"));
  var errorEl = $("nd-error");
  var copyText = "";

  function adLong(o) { return o.d + " " + NC.AD_MONTHS[o.m - 1] + " " + o.y; }
  function bsLong(o) { return o.d + " " + NC.BS_MONTHS[o.m - 1] + " " + o.y; }
  function bsNe(o) { return NC.toNepaliDigits(o.y) + " " + NC.BS_MONTHS_NE[o.m - 1] + " " + NC.toNepaliDigits(o.d); }
  function adString(o) {
    var p = function (n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; };
    return p(o.y, 4) + "-" + p(o.m, 2) + "-" + p(o.d, 2);
  }
  function parseAd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var o = { y: +m[1], m: +m[2], d: +m[3] };
    return o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= NC.adDim(o.y, o.m) ? o : null;
  }

  var DAYS_NE = ["आइतबार", "सोमबार", "मंगलबार", "बुधबार", "बिहिबार", "शुक्रबार", "शनिबार"];

  function clearOut() {
    ["nd-out-bs", "nd-out-ad", "nd-out-ne", "nd-out-day"].forEach(function (id) { $(id).textContent = "-"; });
    $("nd-copy").disabled = true;
    copyText = "";
  }

  function show(n) {
    var b = NC.bsFromDays(n), a = NC.adFromDays(n), w = NC.weekday(n);
    $("nd-out-bs").textContent = bsLong(b) + " BS";
    $("nd-out-ad").textContent = adLong(a) + " AD";
    $("nd-out-ne").textContent = bsNe(b);
    $("nd-out-day").textContent = NC.DAYS[w] + " (" + DAYS_NE[w] + ")";
    copyText = bsLong(b) + " BS (" + bs.el.value + ") = " + adLong(a) + " AD (" + adString(a) + "), " + NC.DAYS[w];
    $("nd-copy").disabled = false;
  }

  function fromBs(final) {
    errorEl.textContent = "";
    if (bs.empty()) { adEl.value = ""; clearOut(); return; }
    var o = bs.get();
    if (!o) {
      clearOut();
      if (o === false || final) errorEl.textContent = bs.problem("BS date");
      return;
    }
    var n = NC.bsToDays(o);
    adEl.value = adString(NC.adFromDays(n));
    show(n);
  }

  function fromAd() {
    errorEl.textContent = "";
    if (!adEl.value) {
      clearOut();
      if (adEl.validity.badInput) errorEl.textContent = "Enter a valid AD date.";
      else bs.set(null);
      return;
    }
    var o = parseAd(adEl.value);
    var n = o ? NC.adToDays(o) : null;
    if (n == null || !NC.bsFromDays(n)) {
      clearOut();
      bs.set(null);
      errorEl.textContent = "AD dates from 13 April 1913 to 13 April 2034 can be converted.";
      return;
    }
    bs.set(NC.bsFromDays(n));
    show(n);
  }

  bs.el.addEventListener("input", function () { fromBs(false); });
  bs.el.addEventListener("blur", function () { fromBs(true); });
  adEl.addEventListener("input", fromAd);
  adEl.addEventListener("change", fromAd);

  $("nd-today-btn").addEventListener("click", function () {
    adEl.value = adString(NC.adFromDays(NC.todayDays()));
    fromAd();
  });

  $("nd-copy").addEventListener("click", function () {
    if (!copyText || !navigator.clipboard) return;
    var btn = this;
    navigator.clipboard.writeText(copyText).then(function () {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy result"; }, 1500);
    });
  });

  // Today's date in both calendars, as a quick reference.
  var t = NC.todayDays(), tb = NC.bsFromDays(t);
  if (tb) {
    $("nd-today").textContent = "Today is " + NC.DAYS[NC.weekday(t)] + ", " + bsLong(tb) + " BS (" +
      bsNe(tb) + "), " + adLong(NC.adFromDays(t)) + " AD.";
  }
})();
