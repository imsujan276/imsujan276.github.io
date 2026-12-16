/* NEA electricity bill for a home (single phase), from the units used.

   TARIFF is NEA's domestic tariff (ERC revision of Mangsir 2078, in force
   from Poush 2078), as printed in NEA's "A Year in Review FY 2025/26".
   Energy is charged slab by slab; the minimum (service) charge depends on
   the band the month's total falls in. */
(function () {
  "use strict";

  var TARIFF = {
    // Upper limit of each consumption band, in units (kWh).
    bands: [20, 30, 50, 100, 250, Infinity],
    // Minimum charge per band, by meter size (Rs a month).
    minimum: {
      5: [30, 50, 50, 75, 100, 150],
      15: [50, 75, 75, 100, 125, 175],
      30: [75, 100, 100, 125, 150, 200],
      60: [125, 125, 125, 150, 200, 250]
    },
    // Energy charge per unit for the first 20 units, by meter size. A 5A meter
    // pays nothing for them if the month stays within 20 units, else Rs 3 each.
    first20: { 5: 3, 15: 4, 30: 5, 60: 6 },
    // Energy charge per unit for units 21-30, 31-50, 51-250 and above 250.
    slabs: [[30, 6.5], [50, 8], [250, 9.5], [Infinity, 11]],
    // VAT on household bills from Poush 1, 2083: none up to 150 units a month,
    // 1% on consumption above that (Ministry of Finance, 30 November 2026).
    vatFrom: 150,
    vatRate: 1
  };

  // vat: "whole" (1% of the whole bill), "above" (1% of the energy for the
  // units above 150) or "none". NEA had not said which by Poush 2083; the old
  // 5% rule was charged on the whole bill. VAT does not depend on meter size.
  function bill(units, amp, vat) {
    if (vat === true) vat = "whole";
    if (!vat) vat = "none";
    var band = 0;
    while (units > TARIFF.bands[band]) band++;
    var minimum = TARIFF.minimum[amp][band];
    var lines = [], energy = 0, done = 0;
    var r20 = amp === 5 && units <= 20 ? 0 : TARIFF.first20[amp];
    var first = Math.min(units, 20);
    if (first > 0) { lines.push(["Units 1 to " + first, first, r20]); energy += first * r20; done = first; }
    TARIFF.slabs.forEach(function (s) {
      if (units <= done) return;
      var upto = Math.min(units, s[0]), n = upto - done;
      lines.push(["Units " + (done + 1) + " to " + (s[0] === Infinity ? upto : upto), n, s[1]]);
      energy += n * s[1];
      done = upto;
    });
    var tax = 0;
    if (vat === "whole" && units > TARIFF.vatFrom) tax = (minimum + energy) * TARIFF.vatRate / 100;
    if (vat === "above" && units > TARIFF.vatFrom) {
      var above = 0, at = 0;
      lines.forEach(function (l) {
        var from = at, to = at + l[1];
        var over = Math.max(0, to - Math.max(from, TARIFF.vatFrom));
        above += over * l[2];
        at = to;
      });
      tax = above * TARIFF.vatRate / 100;
    }
    tax = Math.round(tax * 100) / 100;
    return { minimum: minimum, energy: energy, vat: tax, total: minimum + energy + tax, lines: lines, band: band };
  }


  // Names of the six consumption bands, and of the five energy slabs.
  var BANDS = ["0 to 20", "21 to 30", "31 to 50", "51 to 100", "101 to 250", "Above 250"];
  var SLABS = ["1 to 20", "21 to 30", "31 to 50", "51 to 250", "Above 250"];

  function bandOf(units) {
    var b = 0;
    while (units > TARIFF.bands[b]) b++;
    return b;
  }

  // What the unit number n (the n-th unit of the month) costs.
  function rateOf(n, amp) {
    if (n <= 20) return amp === 5 ? 0 : TARIFF.first20[amp];
    for (var i = 0; i < TARIFF.slabs.length; i++) if (n <= TARIFF.slabs[i][0]) return TARIFF.slabs[i][1];
    return TARIFF.slabs[TARIFF.slabs.length - 1][1];
  }

  // How far the month is from the next band, and what changes there.
  // null in the top band.
  function nextBand(units, amp) {
    var b = bandOf(units);
    if (b >= TARIFF.bands.length - 1) return null;
    var at = TARIFF.bands[b] + 1;
    return {
      more: at - units,
      band: b + 1,
      name: BANDS[b + 1],
      minimum: TARIFF.minimum[amp][b + 1],
      was: TARIFF.minimum[amp][b],
      rate: rateOf(at, amp),
      wasRate: units > 0 ? rateOf(units, amp) : null
    };
  }

  // A rough meter size for this much load (watts that may run at once).
  function suggestMeter(watts) {
    return watts <= 1100 ? 5 : watts <= 3300 ? 15 : watts <= 6600 ? 30 : 60;
  }

  // Units a month (30 days) for a list of { w: watts, q: how many, h: hours a day }.
  function monthlyUnits(list) {
    return list.reduce(function (sum, a) { return sum + a.w * a.q * a.h * 30 / 1000; }, 0);
  }

  var api = { TARIFF: TARIFF, BANDS: BANDS, SLABS: SLABS, bill: bill, bandOf: bandOf, rateOf: rateOf,
    nextBand: nextBand, suggestMeter: suggestMeter, monthlyUnits: monthlyUnits };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var unitsEl = $("eb-units");
  if (!unitsEl) return;
  var form = $("electricity");
  var fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  var one = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
  function rs(n) { return "Rs. " + fmt.format(n); }
  function rate(n) { return "Rs. " + (n % 1 ? fmt.format(n) : String(n)); }
  function plural(n, word) { return whole.format(n) + " " + word + (n === 1 ? "" : "s"); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function checked(name) { return document.querySelector('input[name="' + name + '"]:checked').value; }
  function setRadio(name, value) {
    var r = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r) r.checked = true;
  }
  function mode() { return checked("eb-mode"); }

  /* Tabs ----------------------------------------------------------------------- */

  var tabs = Array.prototype.slice.call(document.querySelectorAll(".eb-tab"));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
    form.dataset.tab = tab.id.replace("eb-tab-", "");
    if (focus) tab.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { selectTab(t); });
    t.addEventListener("keydown", function (e) {
      var to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      selectTab(tabs[(to + tabs.length) % tabs.length], true);
    });
  });

  /* Bill ----------------------------------------------------------------------- */

  // What the meter size changes: the minimum charge and the first 20 units.
  function ampHint(amp) {
    var m = TARIFF.minimum[amp];
    var first = amp === 5
      ? "the first 20 units are free if the month stays within 20 units, otherwise Rs. 3 each"
      : "the first 20 units cost Rs. " + TARIFF.first20[amp] + " each";
    return "On a " + amp + "A meter the minimum charge is Rs. " + m[0] + " to Rs. " + m[m.length - 1] +
      " a month, and " + first + ". Units above 20 cost the same on every meter.";
  }

  function units() {
    if (mode() === "units") {
      var v = unitsEl.value.trim().replace(/,/g, "");
      if (v === "") return null;
      return /^\d+(\.\d+)?$/.test(v) ? Math.round(Number(v)) : NaN;
    }
    var a = $("eb-prev").value.trim().replace(/,/g, ""), b = $("eb-now").value.trim().replace(/,/g, "");
    if (a === "" || b === "") return null;
    if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return NaN;
    return Number(b) - Number(a);
  }

  // Where the month sits across the six bands. Each band gets an equal share of
  // the bar; the top band is drawn up to 400 units.
  function drawTrack(u) {
    var segs = $("eb-track").querySelectorAll(".eb-track__seg i");
    var edges = [0].concat(TARIFF.bands.slice(0, 5), [400]);
    var b = u === null ? -1 : bandOf(u), frac = 0;
    Array.prototype.forEach.call(segs, function (s, i) {
      var f = 0;
      if (u !== null) f = Math.max(0, Math.min(1, (u - edges[i]) / (edges[i + 1] - edges[i])));
      if (i === b) frac = f;
      s.style.width = (f * 100) + "%";
      s.parentNode.classList.toggle("is-mine", i === b);
    });
    var pin = $("eb-pin");
    pin.hidden = u === null;
    if (u !== null) pin.style.left = ((b + frac) / 6 * 100) + "%";
  }

  function hint(u, amp, vat) {
    var n = nextBand(u, amp), s = "";
    // In the 101 to 250 band the next change is VAT, which comes first.
    var vatFirst = vat !== "none" && u > 100 && u <= TARIFF.vatFrom;
    if (vatFirst) s = plural(TARIFF.vatFrom + 1 - u, "more unit") + " and 1% VAT is added: it starts after 150 units. ";
    if (!n) return s + "You are in the top band. Each unit above 250 costs Rs. 11.";
    s += (vatFirst ? "At " + whole.format(u + n.more) + " units you" : plural(n.more, "more unit") + " and you") +
      " move to the " + n.name.toLowerCase() + " band, where the minimum charge " +
      (n.minimum > n.was ? "rises to Rs. " + n.minimum : "stays at Rs. " + n.minimum) +
      (n.wasRate !== null && n.rate > n.wasRate ? " and each extra unit costs " + rate(n.rate) : "") + ".";
    if (amp === 5 && n.band === 1) s += " The first 20 units then cost Rs. 3 each instead of nothing.";
    return s;
  }

  function drawSlabs(u, amp, b) {
    var body = $("eb-rows"), foot = $("eb-foot");
    body.textContent = "";
    foot.textContent = "";
    var last = b ? b.lines.length - 1 : -1;
    SLABS.forEach(function (name, i) {
      var tr = el("tr"), line = b && b.lines[i];
      var td = el("td", null, name);
      if (i === last) {
        tr.className = "is-mine";
        td.appendChild(el("span", "eb-tag", "Your slab"));
      } else if (!line) tr.className = "is-off";
      tr.appendChild(td);
      var r = i === 0 ? (line ? line[2] : amp === 5 ? null : TARIFF.first20[amp]) : TARIFF.slabs[i - 1][1];
      var each = r === null ? "Rs. 0 or 3 each" : rate(r) + " each";
      tr.appendChild(el("td", "num", line ? whole.format(line[1]) + " × " + rate(line[2]).slice(4) : each));
      tr.appendChild(el("td", "num", line ? rs(line[1] * line[2]) : "-"));
      body.appendChild(tr);
    });
    if (!b) return;
    [["Energy charge", b.energy], ["Minimum charge", b.minimum], ["VAT", b.vat], ["Total", b.total]].forEach(function (r, i) {
      var tr = el("tr", i === 3 ? "eb-table__total" : null);
      var td = el("td", null, r[0]);
      td.colSpan = 2;
      tr.appendChild(td);
      tr.appendChild(el("td", "num", rs(r[1])));
      foot.appendChild(tr);
    });
  }

  function drawCompare(u, amp, vat) {
    var list = $("eb-compare");
    list.textContent = "";
    $("eb-compare-panel").hidden = u === null;
    if (u === null) return;
    $("eb-compare-title").textContent = "Same " + plural(u, "unit") + " on other meters";
    var totals = [5, 15, 30, 60].map(function (a) { return [a, bill(u, a, vat).total]; });
    var max = Math.max.apply(null, totals.map(function (t) { return t[1]; }));
    totals.forEach(function (t) {
      var li = el("li", t[0] === amp ? "is-mine" : null);
      var btn = el("button");
      btn.type = "button";
      btn.setAttribute("aria-pressed", t[0] === amp ? "true" : "false");
      btn.appendChild(el("span", null, t[0] + "A meter"));
      var bar = el("span", "vt-compare__bar"), fill = el("i");
      fill.style.width = (t[1] / max * 100) + "%";
      bar.appendChild(fill);
      btn.appendChild(bar);
      btn.appendChild(el("span", "vt-compare__val", rs(t[1])));
      btn.addEventListener("click", function () { setRadio("eb-amp", t[0]); update(); });
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  // The tariff tab marks your meter column and your band.
  function drawTariff(u, amp) {
    var col = [5, 15, 30, 60].indexOf(amp) + 1, b = u === null ? -1 : bandOf(u);
    Array.prototype.forEach.call($("eb-t-min").rows, function (tr, i) {
      Array.prototype.forEach.call(tr.cells, function (c, j) { c.classList.toggle("is-col", j === col); });
      if (!i) return;
      tr.classList.toggle("is-mine", i - 1 === b);
      var tag = tr.cells[0].querySelector(".eb-tag");
      if (i - 1 === b && !tag) tr.cells[0].appendChild(el("span", "eb-tag", "Your band"));
      if (i - 1 !== b && tag) tag.remove();
    });
    var slab = u === null || u === 0 ? -1 : bill(u, amp, "none").lines.length - 1;
    Array.prototype.forEach.call($("eb-t-energy").tBodies[0].rows, function (tr, i) {
      tr.classList.toggle("is-mine", i === slab);
      var tag = tr.cells[0].querySelector(".eb-tag");
      if (i === slab && !tag) tr.cells[0].appendChild(el("span", "eb-tag", "Your top slab"));
      if (i !== slab && tag) tag.remove();
    });
    $("eb-t-first").textContent = amp === 5 ? "Rs. 0 within 20 units, else Rs. 3 (5A)"
      : "Rs. " + TARIFF.first20[amp] + " on your " + amp + "A meter";
    $("eb-t-lead").textContent = u === null
      ? "Your " + amp + "A meter is marked. Enter your units on the Bill tab to mark your band too."
      : "Marked: your " + amp + "A meter and the " + BANDS[b].toLowerCase() + " band, for " + plural(u, "unit") + ". Change them on the Bill tab.";
  }

  function clearOut() {
    ["eb-total", "eb-min", "eb-energy", "eb-vat", "eb-total2"].forEach(function (id) { $(id).textContent = "-"; });
    $("eb-sub").textContent = "Enter your units to see the bill.";
    $("eb-badge").textContent = "";
    $("eb-badge").className = "vt-badge eb-badge";
    $("eb-band").textContent = "-";
    $("eb-count").textContent = "";
    $("eb-hint").textContent = "The minimum charge goes up at 21, 31, 51, 101 and 251 units.";
    $("eb-energy-sub").textContent = "Units, slab by slab";
    $("eb-min-sub").textContent = "Set by meter and band";
    $("eb-vat-sub").textContent = "None up to 150 units";
    $("eb-total-sub").textContent = "What NEA will ask for";
    $("eb-mix").hidden = true;
    $("eb-note").textContent = "";
  }

  function update() {
    var byReading = mode() === "reading";
    $("eb-by-units").hidden = byReading;
    $("eb-by-reading").hidden = !byReading;
    var amp = +checked("eb-amp"), vat = checked("eb-vat");
    $("eb-amp-hint").textContent = ampHint(amp);
    var u = units(), err = "";
    if (u !== null) {
      if (isNaN(u)) err = byReading ? "Enter both meter readings as whole numbers." : "Enter the units used, such as 120.";
      else if (u < 0) err = "The new reading is lower than the old one. Check the two readings.";
      else if (u > 100000) err = "That is more units than a home uses in a month.";
    }
    $("eb-error").textContent = err;
    if (err) u = null;
    $("eb-used").textContent = byReading && u !== null ? plural(u, "unit") + " used this month." : "";

    Array.prototype.forEach.call(document.querySelectorAll("#eb-chips .vt-chip"), function (c) {
      var on = !byReading && u !== null && +c.dataset.units === u;
      c.classList.toggle("is-on", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });

    drawTrack(u);
    drawCompare(u, amp, vat);
    drawTariff(u, amp);
    applianceSummary();
    if (u === null) { clearOut(); drawSlabs(null, amp, null); return; }

    var b = bill(u, amp, vat);
    $("eb-total").textContent = rs(b.total);
    $("eb-total2").textContent = rs(b.total);
    $("eb-sub").textContent = (u ? "Rs. " + fmt.format(b.total / u) + " a unit on average · " : "") +
      plural(u, "unit") + " on a " + amp + "A meter";
    var badge = $("eb-badge");
    if (u <= TARIFF.vatFrom) { badge.textContent = "No VAT: the month is within 150 units"; badge.className = "vt-badge eb-badge is-sure"; }
    else if (vat === "none") { badge.textContent = "VAT left out"; badge.className = "vt-badge eb-badge is-check"; }
    else { badge.textContent = "Includes 1% VAT " + (vat === "whole" ? "on the whole bill" : "on the units above 150"); badge.className = "vt-badge eb-badge is-check"; }

    $("eb-band").textContent = BANDS[b.band] + " units";
    $("eb-count").textContent = plural(u, "unit");
    $("eb-hint").textContent = hint(u, amp, vat);

    $("eb-energy").textContent = rs(b.energy);
    $("eb-min").textContent = rs(b.minimum);
    $("eb-vat").textContent = rs(b.vat);
    $("eb-energy-sub").textContent = u ? plural(u, "unit") + " in " + plural(b.lines.length, "slab") : "No units used";
    $("eb-min-sub").textContent = amp + "A meter, " + BANDS[b.band].toLowerCase() + " band";
    $("eb-vat-sub").textContent = u <= TARIFF.vatFrom ? "None up to 150 units" : vat === "none" ? "Left out"
      : vat === "whole" ? "1% of the whole bill" : "1% on units above 150";
    $("eb-total-sub").textContent = u ? "Rs. " + fmt.format(b.total / u) + " a unit" : "Only the minimum charge";
    var mix = $("eb-mix");
    mix.hidden = false;
    [b.energy, b.minimum, b.vat].forEach(function (v, i) { mix.children[i].style.width = (v / b.total * 100) + "%"; });

    drawSlabs(u, amp, b);

    var note = "";
    if (amp === 5 && u <= 20) note = "A 5A meter pays only the minimum charge up to 20 units. ";
    if (u <= TARIFF.vatFrom) note += "No VAT: from Poush 1, 2083, VAT applies only when the month goes above 150 units.";
    else {
      var whole1 = bill(u, amp, "whole").vat, above = bill(u, amp, "above").vat;
      note += vat === "whole" ? "VAT is 1% of the whole bill, the way the old 5% was charged. On the units above 150 only, it would be " + rs(above) + "."
        : vat === "above" ? "VAT is 1% of the energy charge for the units above 150. On the whole bill, it would be " + rs(whole1) + "."
        : "VAT is left out. With 1% on the whole bill it would add " + rs(whole1) + ".";
    }
    $("eb-note").textContent = note;
  }

  ["eb-units", "eb-prev", "eb-now"].forEach(function (id) { $(id).addEventListener("input", update); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="eb-mode"], input[name="eb-amp"], input[name="eb-vat"]'), function (r) {
    r.addEventListener("change", update);
  });
  Array.prototype.forEach.call(document.querySelectorAll("#eb-chips .vt-chip"), function (c) {
    c.addEventListener("click", function () { unitsEl.value = c.dataset.units; update(); });
  });

  /* Appliances ------------------------------------------------------------------ */

  // [name, watts, how many, hours a day, note]. A fridge is rated about 150 W
  // but its motor runs only about 8 to 10 hours of the 24.
  var DEFAULTS = [
    ["LED bulb", 9, 6, 5], ["Tube light", 20, 2, 4], ["Ceiling fan", 70, 2, 4], ["TV", 80, 1, 4],
    ["Fridge", 150, 1, 9, "The motor runs about 8 to 10 hours a day"], ["Rice cooker", 700, 1, 0.75],
    ["Electric kettle", 1500, 1, 0.25], ["Induction cooker", 2000, 0, 1], ["Geyser", 2000, 0, 1],
    ["Iron", 1000, 1, 0.2], ["Washing machine", 500, 1, 0.5], ["Water pump", 750, 1, 0.5],
    ["Laptop", 60, 1, 4], ["Phone charger", 10, 3, 2], ["Wifi router", 10, 1, 24],
    ["Room heater", 1500, 0, 3], ["Air conditioner", 1500, 0, 4], ["Microwave", 1200, 0, 0.25]
  ];
  var KEY = "eb-appliances";
  var list;

  function defaults() {
    return DEFAULTS.map(function (d) { return { n: d[0], w: d[1], q: d[2], h: d[3], tip: d[4] || "" }; });
  }
  function load() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(saved) && saved.every(function (a) {
        return a && typeof a.n === "string" && [a.w, a.q, a.h].every(function (x) { return typeof x === "number" && x >= 0; });
      })) return saved;
    } catch (e) { /* private mode or bad data */ }
    return defaults();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* storage full or blocked */ }
  }

  var LIMIT = { w: 100000, q: 999, h: 24 };
  function parse(v, k) {
    v = String(v).trim().replace(/,/g, "");
    if (v === "") return 0;
    if (!/^\d*\.?\d+$/.test(v)) return NaN;
    var n = Number(v);
    if (k === "q" && n % 1) return NaN;
    return n <= LIMIT[k] ? n : NaN;
  }
  function rowUnits(a) { return a.w * a.q * a.h * 30 / 1000; }

  function renderList() {
    var ul = $("eb-list");
    ul.textContent = "";
    list.forEach(function (a, i) {
      var li = el("li", "eb-row");
      li.dataset.i = i;
      var name = el("div", "eb-cell eb-cell--name");
      name.appendChild(el("span", "eb-name", a.n));
      if (a.tip) name.appendChild(el("span", "eb-tip", a.tip));
      li.appendChild(name);
      [["w", "Watts", "numeric"], ["q", "How many", "numeric"], ["h", "Hours a day", "decimal"]].forEach(function (f) {
        var lab = el("label", "eb-cell");
        lab.appendChild(el("span", "eb-cap", f[1]));
        var inp = el("input");
        inp.type = "text";
        inp.inputMode = f[2];
        inp.autocomplete = "off";
        inp.value = String(a[f[0]]);
        inp.dataset.k = f[0];
        inp.setAttribute("aria-label", a.n + ", " + f[1].toLowerCase());
        lab.appendChild(inp);
        li.appendChild(lab);
      });
      var out = el("div", "eb-cell eb-cell--kwh");
      out.appendChild(el("span", "eb-kwh"));
      var bar = el("span", "eb-bar");
      bar.appendChild(el("i"));
      out.appendChild(bar);
      li.appendChild(out);
      var del = el("button", "eb-del", "×");
      del.type = "button";
      del.setAttribute("aria-label", "Remove " + a.n);
      li.appendChild(del);
      ul.appendChild(li);
    });
    refresh();
  }

  // Row outputs and the summary, without rebuilding the list (keeps focus).
  function refresh() {
    var rows = $("eb-list").children;
    var max = Math.max.apply(null, list.map(rowUnits).concat([0.0001]));
    list.forEach(function (a, i) {
      var r = rows[i], n = rowUnits(a);
      r.classList.toggle("is-off", !n);
      r.querySelector(".eb-kwh").textContent = one.format(n);
      r.querySelector(".eb-bar i").style.width = (n / max * 100) + "%";
    });
    applianceSummary();
  }

  function applianceSummary() {
    if (!list) return;
    var total = monthlyUnits(list), rounded = Math.round(total);
    var load = list.reduce(function (s, a) { return s + a.w * a.q; }, 0);
    var amp = +checked("eb-amp"), vat = checked("eb-vat");
    $("eb-a-units").textContent = one.format(total);
    $("eb-a-units2").textContent = one.format(total);
    $("eb-a-bill-label").textContent = "Bill on a " + amp + "A meter";
    $("eb-a-bill").textContent = rs(bill(rounded, amp, vat).total);
    $("eb-a-load").textContent = whole.format(load) + " W";
    var m = suggestMeter(load);
    $("eb-a-meter").textContent = load ? m + "A" : "-";
    $("eb-a-use").disabled = !rounded;
    var top = list.filter(function (a) { return rowUnits(a) > 0; })
      .sort(function (x, y) { return rowUnits(y) - rowUnits(x); }).slice(0, 3)
      .map(function (a) { return a.n.toLowerCase() + " (" + one.format(rowUnits(a)) + ")"; });
    var guide = "";
    if (load) {
      guide = "All of these together draw about " + whole.format(load) + " W. As a rough guide, that suits a " + m +
        "A meter (" + (m === 60 ? "above 6,600 W" : "up to about " + whole.format({ 5: 1100, 15: 3300, 30: 6600 }[m]) + " W") + ").";
      if (m > 5) guide += " Most homes never run everything at once, so a smaller meter is often enough.";
    }
    if (top.length) guide += " Most units: " + top.join(", ") + ".";
    $("eb-a-guide").textContent = guide.trim();
  }

  $("eb-list").addEventListener("input", function (e) {
    var k = e.target.dataset.k;
    if (!k) return;
    var i = +e.target.closest(".eb-row").dataset.i, v = parse(e.target.value, k);
    e.target.setAttribute("aria-invalid", isNaN(v) ? "true" : "false");
    list[i][k] = isNaN(v) ? 0 : v;
    save();
    refresh();
  });
  $("eb-list").addEventListener("click", function (e) {
    var del = e.target.closest(".eb-del");
    if (!del) return;
    var i = +del.closest(".eb-row").dataset.i;
    list.splice(i, 1);
    save();
    renderList();
    var next = $("eb-list").querySelectorAll(".eb-del")[Math.min(i, list.length - 1)];
    (next || $("eb-new-name")).focus();
  });

  function addOwn() {
    var name = $("eb-new-name").value.trim().slice(0, 40);
    var w = parse($("eb-new-w").value, "w"), q = parse($("eb-new-q").value || "1", "q"), h = parse($("eb-new-h").value || "1", "h");
    var err = !name ? "Give the appliance a name." : !(w > 0) ? "Enter its power in watts, such as 500."
      : isNaN(q) ? "Enter how many, such as 1." : isNaN(h) ? "Enter the hours a day, from 0 to 24." : "";
    $("eb-new-error").textContent = err;
    if (err) return;
    list.push({ n: name, w: w, q: q, h: h, tip: "" });
    save();
    renderList();
    ["eb-new-name", "eb-new-w", "eb-new-q", "eb-new-h"].forEach(function (id) { $(id).value = ""; });
    $("eb-new-name").focus();
  }
  $("eb-new-add").addEventListener("click", addOwn);
  ["eb-new-name", "eb-new-w", "eb-new-q", "eb-new-h"].forEach(function (id) {
    $(id).addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); addOwn(); } });
  });

  $("eb-a-reset").addEventListener("click", function () {
    list = defaults();
    try { localStorage.removeItem(KEY); } catch (e) { /* blocked */ }
    renderList();
  });

  $("eb-a-use").addEventListener("click", function () {
    setRadio("eb-mode", "units");
    unitsEl.value = String(Math.round(monthlyUnits(list)));
    selectTab(tabs[0]);
    update();
    var narrow = window.matchMedia("(max-width: 959px)").matches;
    (narrow ? document.querySelector(".eb-result") : form).scrollIntoView({ behavior: "smooth", block: "start" });
  });

  list = load();
  renderList();
  update();
})();
