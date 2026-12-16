/* Nepal vehicle tax: yearly tax for a private motorcycle, car or electric car,
   by province, fiscal year 2083/84.

   Each band is [up to this cc or kW, Rs a year]. Bagmati's rates are from its
   Finance Act 2083 as reported by several sources; the other provinces are
   from secondary sources only, so the page asks people to confirm them. */
(function () {
  "use strict";

  var CAR_CC = [1000, 1500, 2000, 2500, 3000, 3500, Infinity];
  function car(list) { return CAR_CC.map(function (cc, i) { return [cc, list[i]]; }); }

  var P = {
    bagmati: {
      name: "Bagmati", sure: true, renew: { bike: 300, car: 500 },
      bike: [[125, 3000], [150, 5000], [225, 6500], [400, 12000], [650, 25000], [Infinity, 35000]],
      car: car([22000, 25000, 27000, 37000, 50000, 65000, 70000]),
      ev: [[50, 6500], [125, 15000], [200, 20000], [Infinity, 30000]]
    },
    koshi: {
      name: "Koshi", renew: { bike: 200, car: 400 },
      bike: [[125, 3100], [150, 5100], [200, 6500], [250, 8000], [400, 11000], [Infinity, 20000]],
      car: car([23000, 25000, 32000, 38000, 46000, 63000, 70000])
    },
    madhesh: {
      name: "Madhesh", renew: { bike: 300, car: 400 },
      bike: [[125, 3000], [160, 5000], [250, 6500], [400, 11000], [Infinity, 20000]],
      car: [[1000, 22000], [1500, 25000], [2000, 27000], [2500, 37000], [3000, 50000], [Infinity, 60000]]
    },
    gandaki: {
      name: "Gandaki", renew: { bike: 300, car: 500 },
      bike: [[125, 3000], [150, 5000], [225, 6500], [400, 11000], [650, 20000], [Infinity, 30000]],
      car: car([22000, 25000, 27000, 37000, 50000, 60000, 65000])
    },
    lumbini: {
      name: "Lumbini", renew: { bike: 300, car: 400 },
      bike: [[125, 3000], [150, 5000], [225, 6500], [400, 11000], [650, 20000], [Infinity, 30000]],
      car: car([22000, 25000, 27000, 37000, 50000, 60000, 65000])
    },
    karnali: {
      name: "Karnali", renew: { bike: 200, car: 500 },
      bike: [[125, 2700], [150, 4300], [250, 5500], [400, 10000], [650, 16000], [Infinity, 20000]],
      car: car([21000, 23000, 26000, 35000, 40000, 56000, 62000])
    },
    sudurpashchim: {
      name: "Sudurpashchim", renew: { bike: 300, car: 500 },
      bike: [[125, 3000], [150, 5000], [250, 6500], [400, 11000], [650, 20000], [Infinity, 30000]],
      car: car([22000, 25000, 27000, 37000, 50000, 65000, 70000])
    }
  };

  function find(bands, size) {
    for (var i = 0; i < bands.length; i++) {
      if (size <= bands[i][0]) return { tax: bands[i][1], from: i ? bands[i - 1][0] + 1 : 0, to: bands[i][0] };
    }
  }

  var api = { P: P, find: find };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var sizeEl = $("vt-size");
  if (!sizeEl) return;
  var whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  function rs(n) { return "Rs. " + whole.format(n); }
  function checked(name) { return document.querySelector('input[name="' + name + '"]:checked').value; }

  var KIND = {
    bike: { label: "motorcycle", unit: "cc", head: "Engine size", quick: [110, 125, 150, 160, 200, 250] },
    car: { label: "car", unit: "cc", head: "Engine size", quick: [1000, 1200, 1500, 2000, 2500] },
    ev: { label: "electric car", unit: "kW", head: "Motor power", quick: [40, 70, 100, 150, 220] }
  };

  function range(b, unit) {
    return b.to === Infinity ? "Above " + whole.format(b.from - 1) + " " + unit
      : (b.from ? whole.format(b.from) + " to " : "Up to ") + whole.format(b.to) + " " + unit;
  }

  function bands(list) {
    return list.map(function (x, i) { return { tax: x[1], from: i ? list[i - 1][0] + 1 : 0, to: x[0] }; });
  }

  function size() {
    var raw = sizeEl.value.trim().replace(/,/g, "");
    if (raw === "") return null;
    var n = Number(raw);
    return n > 0 && n <= 10000 ? n : NaN;
  }

  function update() {
    var key = checked("vt-prov"), p = P[key], kind = checked("vt-kind"), k = KIND[kind];
    $("vt-size-label").textContent = kind === "ev" ? "Motor power (kW)" : "Engine size (cc)";
    $("vt-unit").textContent = k.unit;
    sizeEl.placeholder = "e.g. " + k.quick[1];

    var n = size(), list = p[kind];
    var err = isNaN(n) ? "Enter the " + (kind === "ev" ? "motor power in kW" : "engine size in cc") + ", as printed in the bluebook." : "";
    $("vt-error").textContent = err;

    // Quick sizes.
    var quick = $("vt-quick");
    quick.textContent = "";
    k.quick.forEach(function (q) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "vt-chip" + (n === q ? " is-on" : "");
      b.textContent = whole.format(q) + " " + k.unit;
      b.setAttribute("aria-pressed", n === q ? "true" : "false");
      b.addEventListener("click", function () { sizeEl.value = q; update(); });
      quick.appendChild(b);
    });

    // Rate table for this province and vehicle, with your band marked.
    $("vt-rates-title").textContent = p.name + " " + k.label + " rates";
    $("vt-rates-head").textContent = k.head;
    var body = $("vt-rates");
    body.textContent = "";
    var band = list && n > 0 ? find(list, n) : null;
    if (list) {
      bands(list).forEach(function (b) {
        var tr = document.createElement("tr");
        if (band && b.to === band.to) tr.className = "is-mine";
        var td1 = document.createElement("td"), td2 = document.createElement("td");
        td1.textContent = range(b, k.unit);
        td2.className = "num";
        td2.textContent = rs(b.tax);
        tr.appendChild(td1);
        tr.appendChild(td2);
        body.appendChild(tr);
      });
    } else {
      body.innerHTML = '<tr><td colspan="2"></td></tr>';
      body.firstChild.firstChild.textContent = "Electric car rates for " + p.name + " are not listed here yet. Ask your transport office.";
    }

    // The result.
    var renew = p.renew[kind === "bike" ? "bike" : "car"];
    if (band) {
      $("vt-total").textContent = rs(band.tax + renew);
      $("vt-tax").textContent = rs(band.tax);
      $("vt-renew").textContent = rs(renew);
      $("vt-sub").textContent = "A " + whole.format(n) + " " + k.unit + " " + k.label + " in " + p.name + " (" + range(band, k.unit).toLowerCase() +
        "), paid within three months of the bluebook date.";
    } else {
      $("vt-total").textContent = "-";
      $("vt-tax").textContent = "-";
      $("vt-renew").textContent = list ? rs(renew) : "-";
      $("vt-sub").textContent = list ? "Enter the " + (kind === "ev" ? "motor power" : "engine size") + " or pick a size to see the tax." :
        "No electric car rates for " + p.name + " yet.";
    }
    var badge = $("vt-badge");
    badge.className = "vt-badge " + (p.sure ? "is-sure" : "is-check");
    badge.textContent = p.sure ? "Rates from Bagmati's Finance Act 2083, confirmed by several sources."
      : "Rates from published summaries for " + p.name + ". Confirm at your transport office before paying.";

    // The same vehicle in every province.
    var cmp = $("vt-compare");
    cmp.textContent = "";
    $("vt-compare-title").textContent = n > 0 ? "A " + whole.format(n) + " " + k.unit + " " + k.label + " in each province" : "Same vehicle in other provinces";
    var rows = Object.keys(P).map(function (id) {
      var q = P[id], l = q[kind], b = l && n > 0 ? find(l, n) : null;
      return { id: id, name: q.name, total: b ? b.tax + q.renew[kind === "bike" ? "bike" : "car"] : null };
    });
    var max = Math.max.apply(null, rows.map(function (r) { return r.total || 0; }));
    rows.forEach(function (r) {
      var li = document.createElement("li");
      if (r.id === key) li.className = "is-mine";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = '<span class="vt-compare__name"></span><span class="vt-compare__bar"><i></i></span><span class="vt-compare__val"></span>';
      btn.firstChild.textContent = r.name;
      btn.lastChild.textContent = r.total === null ? (P[r.id][kind] ? "-" : "No rates") : rs(r.total);
      btn.querySelector("i").style.width = r.total && max ? Math.round(r.total / max * 100) + "%" : "0";
      btn.setAttribute("aria-label", r.name + ": " + btn.lastChild.textContent + ". Show " + r.name + " rates");
      btn.addEventListener("click", function () {
        document.querySelector('input[name="vt-prov"][value="' + r.id + '"]').checked = true;
        update();
      });
      li.appendChild(btn);
      cmp.appendChild(li);
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('input[name="vt-prov"], input[name="vt-kind"]'), function (r) {
    r.addEventListener("change", function () {
      if (r.name === "vt-kind") sizeEl.value = "";
      update();
    });
  });
  sizeEl.addEventListener("input", update);
  update();
})();
