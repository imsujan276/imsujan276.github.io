/* Days between dates: difference in days, weeks, years-months-days and working
   days, plus adding or taking away days. Uses js/nepali-calendar.js for the
   day numbers, so time zones and summer time cannot shift a date. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var fromEl = $("dd-from");
  if (!fromEl) return;

  var NC = window.NepaliCalendar;
  var toEl = $("dd-to"), weekendEl = $("dd-weekend"), inclEl = $("dd-incl");
  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

  function plural(n, w) { return fmt.format(n) + " " + w + (Math.abs(n) === 1 ? "" : "s"); }
  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var o = { y: +m[1], m: +m[2], d: +m[3] };
    return o.y >= 1 && o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= NC.adDim(o.y, o.m) ? o : null;
  }
  function str(o) {
    var p = function (n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; };
    return p(o.y, 4) + "-" + p(o.m, 2) + "-" + p(o.d, 2);
  }
  function long(n) {
    var o = NC.adFromDays(n);
    return NC.DAYS[NC.weekday(n)] + ", " + o.d + " " + NC.AD_MONTHS[o.m - 1] + " " + o.y;
  }
  function weekend() { return weekendEl.value.split(",").map(Number); }

  // Days in [a, b) that are not a weekly holiday.
  function workdays(a, b, off) {
    var n = b - a, whole = Math.floor(n / 7), count = whole * (7 - off.length);
    for (var d = a + whole * 7; d < b; d++) if (off.indexOf(NC.weekday(d)) < 0) count++;
    return count;
  }

  function ymd(a, b) {
    // Whole months from a, clamped to month ends, then the days left over.
    var A = NC.adFromDays(a), B = NC.adFromDays(b);
    var at = function (k) {
      var t = A.y * 12 + A.m - 1 + k, y = Math.floor(t / 12), m = t % 12 + 1;
      return NC.adToDays({ y: y, m: m, d: Math.min(A.d, NC.adDim(y, m)) });
    };
    var k = (B.y - A.y) * 12 + B.m - A.m;
    if (at(k) > b) k--;
    var days = b - at(k), parts = [];
    if (k >= 12) parts.push(plural(Math.floor(k / 12), "year"));
    if (k % 12) parts.push(plural(k % 12, "month"));
    if (days || !parts.length) parts.push(plural(days, "day"));
    return parts.join(", ");
  }

  function clear(ids) { ids.forEach(function (id) { $(id).textContent = "-"; }); }

  function between() {
    var a = parse(fromEl.value), b = parse(toEl.value), err = "";
    var ids = ["dd-days", "dd-ymd", "dd-weeks", "dd-work", "dd-off"];
    $("dd-note").textContent = "";
    if (!fromEl.value || !toEl.value) {
      err = fromEl.validity.badInput || toEl.validity.badInput ? "Enter a valid date." : "";
      $("dd-error").textContent = err;
      clear(ids);
      return;
    }
    if (!a || !b) { $("dd-error").textContent = "Enter a valid date."; clear(ids); return; }
    $("dd-error").textContent = "";

    var na = NC.adToDays(a), nb = NC.adToDays(b), back = nb < na;
    var lo = Math.min(na, nb), hi = Math.max(na, nb), end = hi + (inclEl.checked ? 1 : 0);
    var days = end - lo, off = weekend(), work = workdays(lo, end, off);

    $("dd-days").textContent = plural(days, "day");
    $("dd-ymd").textContent = ymd(lo, hi) + (inclEl.checked && days ? " (+1 day)" : "");
    $("dd-weeks").textContent = plural(Math.floor(days / 7), "week") + (days % 7 ? ", " + plural(days % 7, "day") : "");
    $("dd-work").textContent = fmt.format(work);
    $("dd-off").textContent = fmt.format(days - work);
    $("dd-note").textContent = (back ? "The end date is before the start date, so the dates were counted the other way round. " : "") +
      "From " + long(lo) + " to " + long(hi) + (inclEl.checked ? ", both days counted." : ".");
  }

  function add() {
    var base = parse($("dd-base").value), raw = $("dd-n").value.trim(), n = Number(raw);
    var out = $("dd-result"), errEl = $("dd-add-error");
    errEl.textContent = "";
    if (!$("dd-base").value || raw === "") { out.textContent = "-"; return; }
    if (!base) { errEl.textContent = "Enter a valid date."; out.textContent = "-"; return; }
    if (!/^-?\d+$/.test(raw) || Math.abs(n) > 3650000) {
      errEl.textContent = "Enter a whole number of days, such as 90 or -30.";
      out.textContent = "-";
      return;
    }
    var d = NC.adToDays(base);
    if ($("dd-kind").value === "work") {
      var off = weekend(), step = n < 0 ? -1 : 1, left = Math.abs(n);
      if (off.length >= 7) { out.textContent = "-"; return; }
      while (left > 0) { d += step; if (off.indexOf(NC.weekday(d)) < 0) left--; }
    } else {
      d += n;
    }
    var o = NC.adFromDays(d);
    if (o.y < 1 || o.y > 9999) { errEl.textContent = "That goes past the calendar this page can show."; out.textContent = "-"; return; }
    var bs = NC.bsFromDays(d);
    out.textContent = long(d) + (bs ? " (" + bs.d + " " + NC.BS_MONTHS[bs.m - 1] + " " + bs.y + " BS)" : "");
  }

  [fromEl, toEl, weekendEl, inclEl].forEach(function (e) {
    e.addEventListener("input", between);
    e.addEventListener("change", between);
  });
  ["dd-base", "dd-n", "dd-kind"].forEach(function (id) {
    $(id).addEventListener("input", add);
    $(id).addEventListener("change", add);
  });
  weekendEl.addEventListener("change", add);

  $("dd-today").addEventListener("click", function () {
    fromEl.value = str(NC.adFromDays(NC.todayDays()));
    between();
  });
  $("dd-base").value = str(NC.adFromDays(NC.todayDays()));
})();
