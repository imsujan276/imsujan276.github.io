/* Unit converter. Each unit is a multiple of a base unit; temperature uses formulas. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var kindEl = $("un-kind");
  if (!kindEl) return;
  var amount = $("un-amount"), from = $("un-from"), to = $("un-to");

  // [name, size in the base unit]. Inch, pound, gallon and so on are exact by definition.
  var KINDS = {
    length: [["Millimetres", 0.001], ["Centimetres", 0.01], ["Metres", 1], ["Kilometres", 1000], ["Inches", 0.0254],
      ["Feet", 0.3048], ["Yards", 0.9144], ["Miles", 1609.344]],
    weight: [["Grams", 1], ["Kilograms", 1000], ["Quintals", 100000], ["Tonnes", 1000000], ["Tola", 11.6638038],
      ["Ounces", 28.349523125], ["Pounds", 453.59237]],
    temperature: [["Celsius", null], ["Fahrenheit", null], ["Kelvin", null]],
    volume: [["Millilitres", 0.001], ["Litres", 1], ["Cubic metres", 1000], ["Teaspoons (US)", 0.00492892159375],
      ["Tablespoons (US)", 0.01478676478125], ["Cups (US)", 0.2365882365], ["Gallons (US)", 3.785411784], ["Gallons (UK)", 4.54609]],
    area: [["Square centimetres", 0.0001], ["Square metres", 1], ["Square kilometres", 1000000], ["Square inches", 0.00064516],
      ["Square feet", 0.09290304], ["Acres", 4046.8564224], ["Hectares", 10000]],
    speed: [["Kilometres per hour", 1], ["Metres per second", 3.6], ["Miles per hour", 1.609344], ["Knots", 1.852]],
    data: [["Bytes", 1], ["KB (1,000 bytes)", 1e3], ["MB (1,000 KB)", 1e6], ["GB (1,000 MB)", 1e9], ["TB (1,000 GB)", 1e12],
      ["KiB (1,024 bytes)", 1024], ["MiB (1,024 KiB)", 1048576], ["GiB (1,024 MiB)", 1073741824], ["TiB (1,024 GiB)", 1099511627776]]
  };
  var START = { length: [5, 1], weight: [4, 0], temperature: [0, 1], volume: [1, 0], area: [4, 1], speed: [0, 2], data: [3, 2] };

  function toC(v, u) { return u === 0 ? v : u === 1 ? (v - 32) * 5 / 9 : v - 273.15; }
  function fromC(c, u) { return u === 0 ? c : u === 1 ? c * 9 / 5 + 32 : c + 273.15; }

  function convert(v, a, b) {
    var k = kindEl.value;
    if (k === "temperature") return fromC(toC(v, a), b);
    return v * KINDS[k][a][1] / KINDS[k][b][1];
  }

  function show(n) {
    if (n === 0) return "0";
    var a = Math.abs(n);
    if (a >= 1e15 || a < 1e-6) return n.toExponential(4).replace("e", " × 10^").replace("+", "");
    // Up to 6 decimals, but no more than 10 meaningful digits.
    var dec = Math.max(0, Math.min(6, 9 - Math.floor(Math.log10(a))));
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: a < 0.01 ? 8 : dec > 4 ? 4 : dec }).format(n);
  }

  function fill() {
    var k = kindEl.value;
    [from, to].forEach(function (sel, i) {
      sel.textContent = "";
      KINDS[k].forEach(function (u, n) {
        var o = document.createElement("option");
        o.value = n;
        o.textContent = u[0];
        sel.appendChild(o);
      });
      sel.value = START[k][i];
    });
  }

  function update() {
    var k = kindEl.value, a = +from.value, b = +to.value, units = KINDS[k];
    var text = amount.value.replace(/[,\s]/g, "").replace(/^−/, "-");
    var ok = /^-?(\d+\.?\d*|\.\d+)$/.test(text), v = parseFloat(text), err = "";
    if (text && text !== "-" && text !== "." && !ok) err = "Use numbers only, such as 5 or 2.5.";
    else if (ok && v < 0 && k !== "temperature") err = "Use a number of zero or more.";
    else if (ok && k === "temperature" && toC(v, a) < -273.1500001) err = "Nothing can be colder than −273.15 °C.";
    $("un-error").textContent = err;
    ok = ok && !err;

    $("un-result").textContent = ok ? show(convert(v, a, b)) + " " + units[b][0] : "–";
    $("un-rate").textContent = k === "temperature"
      ? "Fahrenheit = Celsius × 9 ÷ 5 + 32. Kelvin = Celsius + 273.15."
      : a === b ? "" : "To turn " + units[a][0] + " into " + units[b][0] + ", multiply by " + show(convert(1, a, b)) + ".";

    var body = $("un-all");
    body.textContent = "";
    if (!ok) return;
    units.forEach(function (u, i) {
      var tr = document.createElement("tr"), n = document.createElement("td"), d = document.createElement("td");
      n.textContent = u[0];
      d.textContent = show(convert(v, a, i));
      d.className = "num";
      tr.appendChild(n);
      tr.appendChild(d);
      body.appendChild(tr);
    });
  }

  kindEl.addEventListener("change", function () { fill(); update(); });
  [from, to].forEach(function (e) { e.addEventListener("change", update); });
  amount.addEventListener("input", update);
  $("un-swap").addEventListener("click", function () {
    var x = from.value;
    from.value = to.value;
    to.value = x;
    update();
  });
  fill();
  update();
})();
