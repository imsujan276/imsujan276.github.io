/* Unix timestamp converter: live clock, timestamp -> date, date -> timestamp. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("ts");
  if (!form) return;

  var NEPAL = "Asia/Kathmandu";
  var MAX_MS = 8.64e15; // JavaScript Date range limit.
  var hasIntlZones = (function () {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: NEPAL }).format(0);
      return true;
    } catch (e) { return false; }
  })();

  function fmtFor(zone, withZoneName) {
    var opts = {
      weekday: "short", year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    };
    if (zone) opts.timeZone = zone;
    if (withZoneName) opts.timeZoneName = "short";
    try { return new Intl.DateTimeFormat("en-GB", opts); } catch (e) { return null; }
  }
  var fmtUTC = fmtFor("UTC", false);
  var fmtLocal = fmtFor(null, true);
  var fmtNepal = hasIntlZones ? fmtFor(NEPAL, true) : null;
  var localZone = "";
  try { localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { localZone = ""; }

  /* Copy helper ------------------------------------------------------- */

  function copyText(text, btn) {
    function done() {
      if (!btn.hasAttribute("data-label")) btn.setAttribute("data-label", btn.textContent);
      btn.textContent = "Copied";
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function () {
        btn.textContent = btn.getAttribute("data-label");
      }, 1500);
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) done();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function renderLines(list, lines) {
    list.textContent = "";
    lines.forEach(function (pair) {
      var li = document.createElement("li");
      li.className = "copy-line";
      var label = document.createElement("span");
      label.className = "copy-line__label";
      label.textContent = pair[0];
      var code = document.createElement("code");
      code.textContent = pair[1];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy " + pair[0]);
      btn.addEventListener("click", function () { copyText(pair[1], btn); });
      li.appendChild(label);
      li.appendChild(code);
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  /* Live clock -------------------------------------------------------- */

  function tick() {
    var ms = Date.now();
    $("ts-now-s").textContent = String(Math.floor(ms / 1000));
    $("ts-now-ms").textContent = String(ms);
  }
  tick();
  setInterval(tick, 1000);

  $("ts-now-use").addEventListener("click", function () {
    $("ts-in").value = String(Math.floor(Date.now() / 1000));
    $("ts-unit").value = "auto";
    toDate();
  });
  $("ts-now-copy").addEventListener("click", function () {
    copyText(String(Math.floor(Date.now() / 1000)), this);
  });

  /* Timestamp -> date ------------------------------------------------- */

  var UNIT = {
    s: { factor: 1000, name: "seconds" },
    ms: { factor: 1, name: "milliseconds" },
    us: { factor: 0.001, name: "microseconds" },
    ns: { factor: 0.000001, name: "nanoseconds" }
  };

  function detect(v) {
    var a = Math.abs(v);
    if (a < 1e11) return "s";
    if (a < 1e14) return "ms";
    if (a < 1e17) return "us";
    return "ns";
  }

  function relative(ms) {
    if (typeof Intl.RelativeTimeFormat !== "function") return "";
    var rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
    var diff = (ms - Date.now()) / 1000;
    var steps = [
      ["year", 31557600], ["month", 2629800], ["week", 604800],
      ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]
    ];
    for (var i = 0; i < steps.length; i++) {
      if (Math.abs(diff) >= steps[i][1] || steps[i][0] === "second") {
        return rtf.format(Math.round(diff / steps[i][1]), steps[i][0]);
      }
    }
    return "";
  }

  function toDate() {
    var raw = $("ts-in").value.replace(/[\s,_]/g, "");
    var errEl = $("ts-error");
    var out = $("ts-out");
    var note = $("ts-assumed");
    if (!raw) { errEl.textContent = ""; note.textContent = ""; out.textContent = ""; return; }
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(raw)) {
      errEl.textContent = "Enter a number, such as 1700000000. Only digits, a minus sign and a decimal point are allowed.";
      note.textContent = ""; out.textContent = "";
      return;
    }
    var v = parseFloat(raw);
    var choice = $("ts-unit").value;
    var unit = choice === "auto" ? detect(v) : choice;
    var ms = v * UNIT[unit].factor;
    if (!(Math.abs(ms) <= MAX_MS)) {
      errEl.textContent = "That timestamp is outside the range a browser can show (about 271,821 BC to AD 275,760).";
      note.textContent = ""; out.textContent = "";
      return;
    }
    errEl.textContent = "";
    note.textContent = (choice === "auto" ? "Detected as " : "Read as ") + UNIT[unit].name + ".";

    var d = new Date(ms);
    var lines = [
      ["UTC", fmtUTC ? fmtUTC.format(d) + " UTC" : d.toUTCString()],
      ["Your local time", (fmtLocal ? fmtLocal.format(d) : d.toString()) + (localZone ? " (" + localZone + ")" : "")],
      ["ISO 8601 (UTC)", d.toISOString()]
    ];
    if (fmtNepal) lines.push(["Nepal Time", fmtNepal.format(d) + " (Asia/Kathmandu)"]);
    lines.push(["Seconds", String(Math.floor(ms / 1000))]);
    lines.push(["Milliseconds", String(Math.round(ms))]);
    var rel = relative(ms);
    if (rel) lines.push(["Relative", rel]);
    renderLines(out, lines);
  }

  $("ts-in").addEventListener("input", toDate);
  $("ts-unit").addEventListener("change", toDate);

  /* Date -> timestamp ------------------------------------------------- */

  // Milliseconds for a wall-clock time in UTC; setUTCFullYear avoids the
  // Date.UTC quirk that maps years 0-99 to 1900-1999.
  function utcMs(y, mo, d, h, mi, s) {
    var dt = new Date(0);
    dt.setUTCFullYear(y, mo - 1, d);
    dt.setUTCHours(h, mi, s, 0);
    return dt.getTime();
  }

  function localMs(y, mo, d, h, mi, s) {
    var dt = new Date(2000, 0, 1, 0, 0, 0, 0);
    dt.setFullYear(y, mo - 1, d);
    dt.setHours(h, mi, s, 0);
    return dt.getTime();
  }

  // Offset of a time zone (ms east of UTC) at a given instant, via Intl.
  var zoneFmtCache = {};
  function zoneOffset(ms, zone) {
    var f = zoneFmtCache[zone];
    if (!f) {
      f = zoneFmtCache[zone] = new Intl.DateTimeFormat("en-US", {
        timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric", era: "short"
      });
    }
    var p = {};
    f.formatToParts(new Date(ms)).forEach(function (part) { p[part.type] = part.value; });
    var year = parseInt(p.year, 10);
    if (p.era && /^B/i.test(p.era)) year = 1 - year;
    var hour = parseInt(p.hour, 10) % 24;
    var asUTC = utcMs(year, +p.month, +p.day, hour, +p.minute, +p.second);
    return asUTC - Math.floor(ms / 1000) * 1000;
  }

  function zonedMs(y, mo, d, h, mi, s, zone) {
    var guess = utcMs(y, mo, d, h, mi, s);
    var off = zoneOffset(guess, zone);
    var ms = guess - off;
    var off2 = zoneOffset(ms, zone);
    if (off2 !== off) ms = guess - off2;
    return ms;
  }

  function toTimestamp() {
    var errEl = $("d-error");
    var out = $("d-out");
    var dm = /^\s*(-?\d{1,6})-(\d{1,2})-(\d{1,2})\s*$/.exec($("d-date").value);
    var tm = /^\s*(\d{1,2})(?::(\d{1,2}))?(?::(\d{1,2}))?\s*$/.exec($("d-time").value || "00:00:00");
    var fail = function (msg) { errEl.textContent = msg; out.textContent = ""; };

    if (!$("d-date").value.trim()) return fail("");
    if (!dm) return fail("Enter the date as YYYY-MM-DD, for example 2025-04-14.");
    if (!tm) return fail("Enter the time as HH:MM:SS in 24-hour format, for example 18:30:00.");

    var y = +dm[1], mo = +dm[2], d = +dm[3];
    var h = +tm[1], mi = +(tm[2] || 0), s = +(tm[3] || 0);
    if (mo < 1 || mo > 12) return fail("The month must be between 01 and 12.");
    if (h > 23 || mi > 59 || s > 59) return fail("Use a time between 00:00:00 and 23:59:59.");

    var check = new Date(utcMs(y, mo, d, 0, 0, 0));
    if (check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) {
      return fail("That date does not exist: month " + mo + " does not have a day " + d + ".");
    }

    var zone = $("d-zone").value;
    var ms;
    if (zone === "UTC") ms = utcMs(y, mo, d, h, mi, s);
    else if (zone === "local") ms = localMs(y, mo, d, h, mi, s);
    else if (hasIntlZones) ms = zonedMs(y, mo, d, h, mi, s, zone);
    else return fail("Your browser does not have time zone data for Nepal Time.");

    if (!(Math.abs(ms) <= MAX_MS)) return fail("That date is outside the range a browser can handle.");
    errEl.textContent = "";
    var dt = new Date(ms);
    var lines = [
      ["Seconds", String(Math.floor(ms / 1000))],
      ["Milliseconds", String(ms)],
      ["ISO 8601 (UTC)", dt.toISOString()]
    ];
    if (zone !== "UTC" && fmtUTC) lines.push(["UTC", fmtUTC.format(dt) + " UTC"]);
    renderLines(out, lines);
  }

  ["d-date", "d-time"].forEach(function (id) { $(id).addEventListener("input", toTimestamp); });
  $("d-zone").addEventListener("change", toTimestamp);

  toDate();
  toTimestamp();
})();
