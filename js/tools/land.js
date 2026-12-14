/* Nepal land area converter. Everything is converted through square feet. */
(function () {
  "use strict";

  var root = document.getElementById("land-mixed");
  if (!root) return;

  var SQFT = {
    ropani: 5476,
    aana: 342.25,
    paisa: 85.5625,
    dam: 21.390625,
    bigha: 72900,
    kattha: 3645,
    dhur: 182.25,
    sqft: 1,
    sqm: 10.763910416709722,
    acre: 43560,
    hectare: 107639.10416709722
  };

  var NAMES = {
    ropani: "Ropani", aana: "Aana", paisa: "Paisa", dam: "Dam",
    bigha: "Bigha", kattha: "Kattha", dhur: "Dhur",
    sqft: "Square feet", sqm: "Square metres", acre: "Acres", hectare: "Hectares"
  };

  var inputs = Array.prototype.slice.call(root.querySelectorAll("input[data-unit]"));
  var all = document.getElementById("l-all");
  var fmt2 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
  var fmt4 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });

  function round(n, dp) {
    var f = Math.pow(10, dp);
    return Math.round(n * f) / f;
  }

  function byGroup(group) {
    return inputs.filter(function (el) { return el.dataset.group === group; });
  }

  function totalOf(group) {
    var sum = 0, any = false;
    byGroup(group).forEach(function (el) {
      var v = parseFloat(el.value);
      if (!isNaN(v)) { sum += v * SQFT[el.dataset.unit]; any = true; }
    });
    return any ? sum : null;
  }

  // Split an area into whole units of a compound system, remainder in the last.
  // `units` is largest first; work in the smallest unit to avoid float drift.
  function breakdown(sqft, units) {
    var smallest = units[units.length - 1];
    var left = round(sqft / SQFT[smallest], 2);
    var out = {};
    units.forEach(function (u, i) {
      if (i === units.length - 1) {
        out[u] = round(left, 2);
      } else {
        var per = SQFT[u] / SQFT[smallest];
        out[u] = Math.floor(left / per + 1e-9);
        left = left - out[u] * per;
      }
    });
    return out;
  }

  function render(source) {
    var total = totalOf(source);

    inputs.forEach(function (el) {
      if (el.dataset.group === source) return;
      if (total === null) { el.value = ""; }
    });

    if (total === null) { all.innerHTML = ""; return; }

    var hill = breakdown(total, ["ropani", "aana", "paisa", "dam"]);
    var terai = breakdown(total, ["bigha", "kattha", "dhur"]);

    inputs.forEach(function (el) {
      var g = el.dataset.group, u = el.dataset.unit;
      if (g === source) return;
      if (g === "hill") el.value = hill[u];
      else if (g === "terai") el.value = terai[u];
      else el.value = round(total / SQFT[u], u === "acre" || u === "hectare" ? 4 : 2);
    });

    all.innerHTML = Object.keys(SQFT).map(function (u) {
      var v = total / SQFT[u];
      var f = u === "acre" || u === "hectare" ? fmt4 : fmt2;
      return '<div class="stat' + (u === "sqft" ? " stat--accent" : "") + '"><dt>' +
        NAMES[u] + "</dt><dd>" + f.format(v) + "</dd></div>";
    }).join("");
  }

  inputs.forEach(function (el) {
    el.addEventListener("input", function () { render(el.dataset.group); });
  });

  document.getElementById("l-clear").addEventListener("click", function () {
    inputs.forEach(function (el) { el.value = ""; });
    all.innerHTML = "";
    inputs[0].focus();
  });

  // One unit to another -----------------------------------------------------

  var $ = function (id) { return document.getElementById(id); };
  var amount = $("l-amount"), from = $("l-from"), to = $("l-to");

  // Four decimals are plenty for land, unless the result is tiny.
  function show(n) {
    return n !== 0 && Math.abs(n) < 0.01
      ? new Intl.NumberFormat("en-IN", { maximumSignificantDigits: 4 }).format(n)
      : fmt4.format(n);
  }

  function convert() {
    var rate = SQFT[from.value] / SQFT[to.value];
    $("l-rate").textContent = "1 " + NAMES[from.value] + " = " + show(rate) + " " + NAMES[to.value];
    var text = amount.value.replace(/[,\s]/g, "");
    var ok = /^\d*\.?\d+$|^\d+\.$/.test(text);
    $("l-error").textContent = text && !ok ? "Enter a number, such as 4 or 2.5." : "";
    $("l-result").textContent = ok ? show(parseFloat(text) * rate) + " " + NAMES[to.value] : "–";
  }

  amount.addEventListener("input", convert);
  from.addEventListener("change", convert);
  to.addEventListener("change", convert);
  $("l-swap").addEventListener("click", function () {
    var old = from.value;
    from.value = to.value;
    to.value = old;
    convert();
  });
  convert();
})();
