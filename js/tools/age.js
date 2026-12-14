/* Age calculator: exact age in years, months and days (Gregorian dates only).
   Month-end rule: if the birth day does not exist in a month (31st, or 29 Feb in
   a common year), the last day of that month counts as the anniversary. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var dobEl = $("age-dob");
  var asofEl = $("age-asof");
  if (!dobEl) return;

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  function daysInMonth(y, m) {
    return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  // Days since 1970-01-01 in the proleptic Gregorian calendar (no Date object,
  // so time zones and two-digit years cannot interfere).
  function dayNumber(y, m, d) {
    y -= m <= 2 ? 1 : 0;
    var era = Math.floor(y / 400);
    var yoe = y - era * 400;
    var mp = (m + 9) % 12;
    var doy = Math.floor((153 * mp + 2) / 5) + d - 1;
    var doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  }

  function weekday(y, m, d) {
    // 1970-01-01 was a Thursday (index 4).
    var n = (dayNumber(y, m, d) + 4) % 7;
    return DAYS[n < 0 ? n + 7 : n];
  }

  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  // The date `k` whole months after the birth date, clamped to the month's end.
  function anniversary(b, k) {
    var t = b.y * 12 + (b.m - 1) + k;
    var y = Math.floor(t / 12), m = (t % 12) + 1;
    return { y: y, m: m, d: Math.min(b.d, daysInMonth(y, m)) };
  }

  function num(o) { return dayNumber(o.y, o.m, o.d); }

  function plural(n, word) { return fmt.format(n) + " " + word + (n === 1 ? "" : "s"); }

  function longDate(o) { return o.d + " " + MONTHS[o.m - 1] + " " + o.y; }

  function todayString() {
    var t = new Date();
    var mm = String(t.getMonth() + 1), dd = String(t.getDate());
    return t.getFullYear() + "-" + (mm.length < 2 ? "0" : "") + mm + "-" + (dd.length < 2 ? "0" : "") + dd;
  }

  function clearOut() {
    ["age-out", "age-months", "age-weeks", "age-days", "age-next"].forEach(function (id) {
      $(id).textContent = "-";
    });
    $("age-note").textContent = "";
  }

  function update() {
    var b = parse(dobEl.value);
    var a = parse(asofEl.value);
    var err = "";
    if (!dobEl.value && !dobEl.validity.badInput) { $("age-error").textContent = ""; clearOut(); return; }
    if (!b) err = "Enter a valid date of birth (AD).";
    else if (!a) err = "Enter a valid \"as of\" date (AD).";
    else if (num(b) > num(a)) {
      err = "The date of birth is after the \"as of\" date.";
      if (b.y > a.y) err += " If you entered a Bikram Sambat (BS) date, convert it to AD first.";
    }
    $("age-error").textContent = err;
    if (err) { clearOut(); return; }

    var k = (a.y - b.y) * 12 + (a.m - b.m);
    if (num(anniversary(b, k)) > num(a)) k -= 1;
    var days = num(a) - num(anniversary(b, k));
    var years = Math.floor(k / 12), months = k % 12;
    var total = num(a) - num(b);

    $("age-out").textContent = plural(years, "year") + ", " + plural(months, "month") +
      ", " + plural(days, "day");
    $("age-months").textContent = fmt.format(k) + (days ? " + " + plural(days, "day") : "");
    $("age-weeks").textContent = fmt.format(Math.floor(total / 7)) +
      (total % 7 ? " + " + plural(total % 7, "day") : "");
    $("age-days").textContent = fmt.format(total);

    // Next birthday on or after the "as of" date.
    var nb = { y: a.y, m: b.m, d: Math.min(b.d, daysInMonth(a.y, b.m)) };
    if (num(nb) < num(a)) {
      nb = { y: a.y + 1, m: b.m, d: Math.min(b.d, daysInMonth(a.y + 1, b.m)) };
    }
    var until = num(nb) - num(a);
    var turning = nb.y - b.y;
    var wd = weekday(nb.y, nb.m, nb.d);

    if (until === 0) {
      $("age-next").textContent = turning > 0 ? "Today" : "-";
      $("age-note").textContent = turning > 0
        ? "Happy birthday: " + plural(turning, "year") + " old today, a " + wd + "."
        : "That is the date of birth itself.";
    } else {
      $("age-next").textContent = plural(until, "day");
      $("age-note").textContent = "Next birthday: " + wd + ", " + longDate(nb) +
        " (turning " + turning + ")." +
        (b.m === 2 && b.d === 29 && nb.d === 28
          ? " " + nb.y + " is not a leap year, so 28 February is used." : "");
    }
  }

  $("age-today").addEventListener("click", function () {
    asofEl.value = todayString();
    update();
  });

  [dobEl, asofEl].forEach(function (el) {
    el.addEventListener("input", update);
    el.addEventListener("change", update);
  });

  asofEl.value = todayString();
  update();
})();
