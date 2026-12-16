/* Gregorian (AD) and Bikram Sambat (BS) calendar maths, shared by the age
   calculator and the Nepali date converter. Dates are { y, m, d } with months
   from 1; "days" are whole days since 1970-01-01 AD.

   NepaliCalendar.bsFromDays(NepaliCalendar.adToDays({ y: 1995, m: 8, d: 15 }))
   -> { y: 2052, m: 4, d: 30 }                                                  */
(function () {
  "use strict";

  var AD_MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  var BS_MONTHS = ["Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Asoj", "Kartik",
    "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
  var BS_MONTHS_NE = ["बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक",
    "मंसिर", "पुस", "माघ", "फागुन", "चैत"];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  /* --- AD (proleptic Gregorian) --------------------------------------- */

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  function adDim(y, m) {
    return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  // Days since 1970-01-01 (no Date object, so time zones and two-digit years
  // cannot interfere).
  function adToDays(o) {
    var y = o.y - (o.m <= 2 ? 1 : 0);
    var era = Math.floor(y / 400);
    var yoe = y - era * 400;
    var mp = (o.m + 9) % 12;
    var doy = Math.floor((153 * mp + 2) / 5) + o.d - 1;
    var doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  }

  function adFromDays(n) {
    var z = n + 719468;
    var era = Math.floor(z / 146097);
    var doe = z - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153);
    var d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    var m = mp < 10 ? mp + 3 : mp - 9;
    return { y: era * 400 + yoe + (m <= 2 ? 1 : 0), m: m, d: d };
  }

  /* --- BS (Bikram Sambat) ---------------------------------------------- */

  // Month lengths for BS 1970-2090, one group of 12 digits per year, each digit
  // being the length minus 29. Checked against three published tables: they
  // agree up to 2083; 2084-2090 are the usual projection.
  var BS_FIRST = 1970;
  var BS_DATA = ("223222101011,223231101011,232321110012,132321110102,223222101011,223312101011," +
    "232321110012,132321110102,223222101011,223321101011,232321110012,222322011011,223222101011," +
    "223321101011,232321110012,222322011011,223222101011,232321101011,232321110012,222322101011," +
    "223222101011,232321101011,232321110102,222322101011,223222101011,232321110011,232321110102," +
    "223222101011,223222101011,232321110012,132321110102,223222101011,223321101011,232321110012," +
    "132321110102,223222101011,223321101011,232321110012,222322011002,223222101011,223321101011," +
    "232321110012,222322011011,223222101011,223321101011,232321110012,222322011011,223222101011," +
    "232321101011,232321110102,222322101011,223222101011,232321110011,232321110102,222322101011," +
    "223222101011,232321110012,132321110102,223222101011,223231101011,232321110012,132321110102," +
    "223222101011,223321101011,232321110012,132322011002,223222101011,223321101011,232321110012," +
    "222322011011,223222101011,223321101011,232321110012,222322011011,223222101011,232321101011," +
    "232321110012,222322101011,223222101011,232321110011,232321110102,222322101011,223222101011," +
    "232321110011,232321110102,223222101011,223231101011,232321110012,132321110102,223222101011," +
    "223321101011,232321110012,132322010102,223222101011,223321101011,232321110012,222322011002," +
    "223222101011,223321101011,232321110012,222322011011,223222101011,232321101011,232321110012," +
    "222322101011,223222101011,232321110011,232321110102,222322101011,223222101011,232321110011," +
    "232321110102,223222101011,223222101011,223221110111,232312110111,132321110111,223222110111," +
    "123312110111,132321110111,132321110111").split(",");
  var BS_LAST = BS_FIRST + BS_DATA.length - 1;
  var BS_EPOCH = adToDays({ y: 1913, m: 4, d: 13 }); // 1 Baisakh 1970 BS
  var BS_START = [];                                 // day number of 1 Baisakh, per year
  (function () {
    var n = BS_EPOCH;
    for (var i = 0; i <= BS_DATA.length; i++) {
      BS_START.push(n);
      if (i < BS_DATA.length) for (var m = 1; m <= 12; m++) n += bsDim(BS_FIRST + i, m);
    }
  })();

  function bsDim(y, m) { return 29 + +BS_DATA[y - BS_FIRST].charAt(m - 1); }

  function bsInRange(y) { return y >= BS_FIRST && y <= BS_LAST; }

  function bsToDays(o) {
    var n = BS_START[o.y - BS_FIRST];
    for (var m = 1; m < o.m; m++) n += bsDim(o.y, m);
    return n + o.d - 1;
  }

  function bsFromDays(n) {
    if (n < BS_START[0] || n >= BS_START[BS_START.length - 1]) return null;
    var i = 0;
    while (BS_START[i + 1] <= n) i++;
    var y = BS_FIRST + i, left = n - BS_START[i], m = 1;
    while (left >= bsDim(y, m)) { left -= bsDim(y, m); m++; }
    return { y: y, m: m, d: left + 1 };
  }

  /* --- A text box for a BS date ----------------------------------------- */

  // Nepali digits become 0-9.
  function digits(v) {
    return String(v).replace(/[०-९]/g, function (c) { return String(c.charCodeAt(0) - 0x0966); });
  }

  function split(v) {
    return /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(digits(String(v).trim()).replace(/[\/.\s]+/g, "-"));
  }

  // null: not a whole date yet; false: a date that does not exist.
  function parseBs(v) {
    var m = split(v);
    if (!m) return null;
    var o = { y: +m[1], m: +m[2], d: +m[3] };
    if (!bsInRange(o.y) || o.m < 1 || o.m > 12 || o.d < 1 || o.d > bsDim(o.y, o.m)) return false;
    return o;
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // Types as YYYY-MM-DD: Nepali digits, slashes and dots are accepted, and the
  // dashes are added while typing.
  function bsInput(input) {
    input.addEventListener("input", function () {
      var v = digits(input.value);
      // Only tidy while typing at the end, so editing in the middle is left alone.
      if (input.selectionStart !== input.value.length) { if (v !== input.value) input.value = v; return; }
      if (v.split(/[-\/.\s]+/).length === 1) {
        var n = v.replace(/\D/g, "").slice(0, 8);
        v = n.slice(0, 4) + (n.length > 4 ? "-" + n.slice(4, 6) : "") + (n.length > 6 ? "-" + n.slice(6) : "");
        if (n.length === 4 && input.value.length > 4) v = n; // backspacing over the dash
      } else {
        v = v.replace(/[\/.\s]/g, "-").replace(/[^\d-]/g, "").replace(/-+/g, "-").slice(0, 10);
      }
      input.value = v;
    });

    return {
      el: input,
      empty: function () { return !input.value.trim(); },
      get: function () { return parseBs(input.value); },
      set: function (o) { input.value = o ? o.y + "-" + pad(o.m) + "-" + pad(o.d) : ""; },
      problem: function (label) {
        var m = split(input.value);
        if (!m) return "Type the " + label + " as year-month-day, such as 2052-04-30.";
        var y = +m[1], mo = +m[2];
        if (!bsInRange(y)) return "BS years " + BS_FIRST + " to " + BS_LAST + " can be used.";
        if (mo < 1 || mo > 12) return "The month must be 1 to 12 (1 is Baisakh, 12 is Chaitra).";
        return BS_MONTHS[mo - 1] + " " + y + " has " + bsDim(y, mo) + " days.";
      }
    };
  }

  window.NepaliCalendar = {
    parseBs: parseBs, bsInput: bsInput, toNepaliDigits: function (v) {
      return String(v).replace(/[0-9]/g, function (c) { return String.fromCharCode(0x0966 + +c); });
    },
    AD_MONTHS: AD_MONTHS, BS_MONTHS: BS_MONTHS, BS_MONTHS_NE: BS_MONTHS_NE, DAYS: DAYS,
    BS_FIRST: BS_FIRST, BS_LAST: BS_LAST,
    isLeap: isLeap, adDim: adDim, adToDays: adToDays, adFromDays: adFromDays,
    bsDim: bsDim, bsInRange: bsInRange, bsToDays: bsToDays, bsFromDays: bsFromDays,
    // Day 0 (1970-01-01) was a Thursday.
    weekday: function (n) { var w = (n + 4) % 7; return w < 0 ? w + 7 : w; },
    todayDays: function () {
      var t = new Date();
      return adToDays({ y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() });
    }
  };
})();
