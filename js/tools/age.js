/* Age calculator: exact age in years, months and days, with dates in either the
   Gregorian calendar (AD) or Bikram Sambat (BS). Calendar maths: js/nepali-calendar.js.
   Month-end rule: if the birth day does not exist in a month (31st, 29 Feb in a
   common year, or the 32nd of a short BS month), the last day of that month
   counts as the anniversary. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var dobEl = $("age-dob");
  var asofEl = $("age-asof");
  if (!dobEl) return;

  var NC = window.NepaliCalendar;
  var MONTHS = NC.AD_MONTHS, BS_MONTHS = NC.BS_MONTHS, BS_MONTHS_NE = NC.BS_MONTHS_NE, DAYS = NC.DAYS;
  var adDim = NC.adDim, adToDays = NC.adToDays, adFromDays = NC.adFromDays;
  var bsDim = NC.bsDim, bsInRange = NC.bsInRange, bsToDays = NC.bsToDays, bsFromDays = NC.bsFromDays;
  var BS_FIRST = NC.BS_FIRST, BS_LAST = NC.BS_LAST;
  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

  /* --- Calendars --------------------------------------------------------- */

  var CAL = {
    ad: { dim: adDim, toDays: adToDays, ok: function () { return true; } },
    bs: { dim: bsDim, toDays: bsToDays, ok: bsInRange }
  };

  function adLong(o) { return o.d + " " + MONTHS[o.m - 1] + " " + o.y; }
  function bsLong(o) { return o.d + " " + BS_MONTHS[o.m - 1] + " " + o.y + " BS"; }

  function weekday(n) {
    // Day 0 (1970-01-01) was a Thursday (index 4).
    var w = (n + 4) % 7;
    return DAYS[w < 0 ? w + 7 : w];
  }

  function plural(n, word) { return fmt.format(n) + " " + word + (n === 1 ? "" : "s"); }

  /* --- Inputs ---------------------------------------------------------- */

  var mode = "ad";
  var radios = document.querySelectorAll('input[name="age-cal"]');

  // A BS date typed as YYYY-MM-DD, with the date it means shown under the box.
  function bsField(id) {
    var f = NC.bsInput($(id)), hint = $(id + "-hint"), example = hint.textContent;
    f.show = function (o) {
      hint.textContent = o ? o.d + " " + BS_MONTHS[o.m - 1] + " (" + BS_MONTHS_NE[o.m - 1] + ") " + o.y +
        " BS = " + adLong(adFromDays(bsToDays(o))) + " AD" : example;
    };
    var set = f.set;
    f.set = function (o) { set(o); f.show(o); };
    return f;
  }

  var dobBs = bsField("age-dob-bs");
  var asofBs = bsField("age-asof-bs");

  function parseAd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > adDim(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function adString(o) {
    var p = function (n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; };
    return p(o.y, 4) + "-" + p(o.m, 2) + "-" + p(o.d, 2);
  }

  function todayDays() {
    var t = new Date();
    return adToDays({ y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() });
  }

  /* --- Output ------------------------------------------------------------- */

  function clearOut() {
    ["age-out", "age-months", "age-weeks", "age-days", "age-next"].forEach(function (id) {
      $(id).textContent = "-";
    });
    $("age-note").textContent = "";
  }

  function readInputs() {
    if (mode === "ad") {
      if (!dobEl.value && !dobEl.validity.badInput) return { empty: true };
      var b = parseAd(dobEl.value), a = parseAd(asofEl.value);
      if (!b) return { err: "Enter a valid date of birth (AD)." };
      if (!a) return { err: "Enter a valid \"as of\" date (AD)." };
      return { b: b, a: a };
    }
    if (dobBs.empty()) { dobBs.show(null); return { empty: true }; }
    var bb = dobBs.get(), ab = asofBs.get();
    dobBs.show(bb || null);
    asofBs.show(ab || null);
    var typing = document.activeElement;
    if ((bb === null && typing === dobBs.el) || (ab === null && typing === asofBs.el)) return { wait: true };
    if (!bb) return { err: dobBs.problem("date of birth") };
    if (!ab) return { err: asofBs.problem("\"as of\" date") };
    return { b: bb, a: ab };
  }

  function update() {
    var r = readInputs();
    var err = r.err || "";
    var cal = CAL[mode];
    if (!err && r.b && cal.toDays(r.b) > cal.toDays(r.a)) {
      err = "The date of birth is after the \"as of\" date.";
      if (mode === "ad" && r.b.y > r.a.y && r.b.y >= 1970 && r.b.y <= 2100) {
        err += " If this is a Bikram Sambat (BS) date, choose BS at the top.";
      }
    }
    $("age-error").textContent = err;
    if (err || !r.b) { clearOut(); return; }

    var b = r.b, a = r.a, nb = num(b), na = num(a);

    function num(o) { return cal.toDays(o); }

    // The date `k` whole months after the birth date, clamped to the month's end.
    // Returns null past the end of the BS table.
    function anniversary(k) {
      var t = b.y * 12 + (b.m - 1) + k;
      var y = Math.floor(t / 12), m = (t % 12) + 1;
      if (!cal.ok(y)) return null;
      return { y: y, m: m, d: Math.min(b.d, cal.dim(y, m)) };
    }

    var k = (a.y - b.y) * 12 + (a.m - b.m);
    if (num(anniversary(k)) > na) k -= 1;
    var days = na - num(anniversary(k));
    var years = Math.floor(k / 12), months = k % 12;
    var total = na - nb;

    $("age-out").textContent = plural(years, "year") + ", " + plural(months, "month") +
      ", " + plural(days, "day");
    $("age-months").textContent = fmt.format(k) + (days ? " + " + plural(days, "day") : "");
    $("age-weeks").textContent = fmt.format(Math.floor(total / 7)) +
      (total % 7 ? " + " + plural(total % 7, "day") : "");
    $("age-days").textContent = fmt.format(total);

    // The same dates in the other calendar.
    var notes = [];
    if (mode === "bs") {
      notes.push("Born " + bsLong(b) + " = " + adLong(adFromDays(nb)) + " AD.");
    } else {
      var bsB = bsFromDays(nb);
      if (bsB) notes.push("Born " + adLong(b) + " = " + bsLong(bsB) + ".");
    }

    // Next birthday on or after the "as of" date, in the chosen calendar.
    var yrs = a.y - b.y;
    var next = anniversary(yrs * 12);
    if (next && num(next) < na) next = anniversary((yrs + 1) * 12);
    if (!next) {
      $("age-next").textContent = "-";
      notes.push("The next birthday is after " + BS_LAST + " BS, which is past the end of the BS calendar this page has.");
    } else {
      var nn = num(next), until = nn - na, turning = next.y - b.y, wd = weekday(nn);
      var shown = mode === "bs" ? bsLong(next) + " (" + adLong(adFromDays(nn)) + ")" : adLong(next);
      if (until === 0) {
        $("age-next").textContent = turning > 0 ? "Today" : "-";
        notes.push(turning > 0
          ? "Happy birthday: " + plural(turning, "year") + " old today, a " + wd + "."
          : "That is the date of birth itself.");
      } else {
        $("age-next").textContent = plural(until, "day");
        var clamp = next.d < b.d
          ? (mode === "ad"
            ? " " + next.y + " is not a leap year, so 28 February is used."
            : " " + BS_MONTHS[next.m - 1] + " " + next.y + " has only " + next.d + " days, so its last day is used.")
          : "";
        notes.push("Next birthday: " + wd + ", " + shown + " (turning " + turning + ")." + clamp);
      }
    }
    $("age-note").textContent = notes.join(" ");
  }

  /* --- Switching calendars keeps the dates already entered ---------------- */

  function setMode(next) {
    if (next === mode) return;
    var cur = readInputs();
    var toDays = CAL[mode].toDays;
    var dobN = cur.b ? toDays(cur.b) : null;
    var asofN = mode === "ad" ? (parseAd(asofEl.value) ? adToDays(parseAd(asofEl.value)) : null)
      : (asofBs.get() ? bsToDays(asofBs.get()) : null);
    mode = next;
    $("age-ad").hidden = mode !== "ad";
    $("age-bs").hidden = mode !== "bs";
    if (mode === "bs") {
      dobBs.set(dobN != null ? bsFromDays(dobN) : null);
      asofBs.set(bsFromDays(asofN != null ? asofN : todayDays()));
    } else {
      dobEl.value = dobN != null ? adString(adFromDays(dobN)) : "";
      asofEl.value = adString(adFromDays(asofN != null ? asofN : todayDays()));
    }
    try { localStorage.setItem("age-cal", mode); } catch (e) { /* private mode */ }
    update();
  }

  Array.prototype.forEach.call(radios, function (r) {
    r.addEventListener("change", function () { if (r.checked) setMode(r.value); });
  });

  $("age-today").addEventListener("click", function () {
    if (mode === "ad") asofEl.value = adString(adFromDays(todayDays()));
    else asofBs.set(bsFromDays(todayDays()));
    update();
  });

  [dobEl, asofEl, dobBs.el, asofBs.el].forEach(function (el) {
    el.addEventListener("input", update);
    el.addEventListener("change", update);
  });
  // A half-typed BS date is only an error once the person leaves the box.
  [dobBs.el, asofBs.el].forEach(function (el) { el.addEventListener("blur", update); });

  asofEl.value = adString(adFromDays(todayDays()));
  asofBs.set(bsFromDays(todayDays()));
  var saved = null;
  try { saved = localStorage.getItem("age-cal"); } catch (e) { /* private mode */ }
  if (saved === "bs") {
    Array.prototype.forEach.call(radios, function (r) { r.checked = r.value === "bs"; });
    setMode("bs");
  } else {
    update();
  }
})();
