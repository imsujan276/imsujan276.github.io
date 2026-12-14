/* Nepal personal income tax (salary income, resident individuals).
   2083/84: Inland Revenue Department rate notice, 22 Saun 2083.
   2082/83: Finance Act 2082 bands, from published summaries. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  if (!$("tax-income")) return;

  // Bands are [width in rupees, rate in %]; the last one has no upper limit.
  var SAME = [[1000000, 1], [500000, 10], [1000000, 20], [1500000, 27], [Infinity, 29]];
  var RULES = {
    "2083": { single: SAME, couple: SAME, school: true },
    "2082": {
      single: [[500000, 1], [200000, 10], [300000, 20], [1000000, 30], [3000000, 36], [Infinity, 39]],
      couple: [[600000, 1], [200000, 10], [300000, 20], [900000, 30], [3000000, 36], [Infinity, 39]],
      school: false
    }
  };
  var CAP = { retirement: 500000, life: 40000, health: 20000, school: 25000 };

  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  function rs(n) { return "Rs. " + fmt.format(Math.round(n)); }

  function parse(id) {
    var s = $(id).value.replace(/[,\s]/g, "").replace(/^rs\.?/i, "");
    if (s === "") return 0;
    return /^\d*\.?\d+$|^\d+\.$/.test(s) ? parseFloat(s) : NaN;
  }

  // Tax on `taxable`, band by band.
  function bandTax(bands, taxable, waiveFirst) {
    var left = taxable, from = 0, rows = [], total = 0;
    bands.forEach(function (b, i) {
      var part = Math.min(left, b[0]);
      var rate = i === 0 && waiveFirst ? 0 : b[1];
      var tax = part * rate / 100;
      rows.push({ from: from, to: from + b[0], rate: rate, part: part, tax: tax, waived: i === 0 && waiveFirst });
      left -= part;
      from += b[0];
      total += tax;
    });
    return { rows: rows, total: total };
  }

  function row(cells, strong) {
    var tr = document.createElement("tr");
    cells.forEach(function (text, i) {
      var td = document.createElement("td");
      if (i) td.className = "num";
      if (strong) {
        var b = document.createElement("strong");
        b.textContent = text;
        td.appendChild(b);
      } else td.textContent = text;
      tr.appendChild(td);
    });
    return tr;
  }

  function update() {
    var year = $("tax-year").value, rules = RULES[year], couple = $("tax-status").value === "couple";
    $("tax-school-field").hidden = !rules.school;

    var ids = ["tax-income", "tax-bonus", "tax-ret", "tax-life", "tax-health", "tax-school"];
    var v = ids.map(parse), err = "";
    if (v.some(isNaN)) err = "Use numbers only, such as 100000 or 1,00,000.";
    else if (v.some(function (n) { return n > 1e12; })) err = "One of the amounts is too large.";
    $("tax-error").textContent = err;
    if (err) {
      ["tax-total", "tax-monthly", "tax-taxable", "tax-share"].forEach(function (id) { $(id).textContent = "–"; });
      $("tax-bands").textContent = "";
      $("tax-note").textContent = "";
      $("tax-status-note").textContent = "";
      return;
    }

    var gross = v[0] * Number($("tax-period").value) + v[1];
    var blank = !gross;   // nothing entered yet: show the rates, no amounts
    var d = {
      retirement: Math.min(v[2], CAP.retirement, gross / 3),
      life: Math.min(v[3], CAP.life),
      health: Math.min(v[4], CAP.health),
      school: rules.school ? Math.min(v[5] * 0.25, CAP.school) : 0
    };
    var deducted = d.retirement + d.life + d.health + d.school;
    var taxable = Math.max(gross - deducted, 0);
    var waive = $("tax-ssf").checked, woman = $("tax-woman").checked;

    var res = bandTax(couple ? rules.couple : rules.single, taxable, waive);
    var rebate = woman ? res.total * 0.1 : 0;
    var tax = res.total - rebate;

    var amount = function (n) { return blank ? "–" : rs(n); };
    $("tax-total").textContent = amount(tax);
    $("tax-monthly").textContent = amount(tax / 12);
    $("tax-taxable").textContent = amount(taxable);
    $("tax-share").textContent = blank ? "–" : (tax / gross * 100).toFixed(1) + "%";

    var body = $("tax-bands");
    body.textContent = "";
    res.rows.forEach(function (r) {
      var label = r.to === Infinity ? "Above " + rs(r.from)
        : r.from === 0 ? "Up to " + rs(r.to) : rs(r.from) + " to " + fmt.format(r.to);
      body.appendChild(row([label, r.waived ? "0% (fund)" : r.rate + "%", amount(r.part), amount(r.tax)]));
    });
    if (rebate && !blank) body.appendChild(row(["10% off for women", "", "", "− " + rs(rebate)]));
    body.appendChild(row(["Total", "", amount(taxable), amount(tax)], true));

    // Say which limits were applied, so the taxable income can be followed.
    var bits = ["Income for the year: " + rs(gross) + "."];
    if (deducted) bits.push("Deductions counted: " + rs(deducted) + ".");
    if (v[2] > d.retirement + 0.5) bits.push("Retirement payments are limited to " + rs(d.retirement) + ".");
    if (v[3] > CAP.life) bits.push("Life insurance is limited to " + rs(CAP.life) + ".");
    if (v[4] > CAP.health) bits.push("Health insurance is limited to " + rs(CAP.health) + ".");
    if (d.school) bits.push("School fees: " + rs(d.school) + " counted (a quarter, up to " + rs(CAP.school) + ").");
    $("tax-note").textContent = blank ? "" : bits.join(" ");

    var msg = "";
    if (year === "2083") {
      msg = "In 2083/84 the rates are the same for single and married, so this choice doesn’t change the tax.";
    } else if (couple && !blank) {
      var save = (bandTax(rules.single, taxable, waive).total - res.total) * (woman ? 0.9 : 1);
      msg = save >= 0.5 ? "Filing as married saves " + rs(save) + " compared with single."
        : "At this income, the tax is the same as for single.";
    }
    $("tax-status-note").textContent = msg;
  }

  $("tax").addEventListener("input", update);
  $("tax").addEventListener("change", update);
  ["tax-income", "tax-bonus", "tax-ret", "tax-life", "tax-health", "tax-school"].forEach(function (id) {
    $(id).addEventListener("blur", function () {
      var n = parse(id);
      if ($(id).value.trim() !== "" && !isNaN(n)) {
        $(id).value = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
      }
    });
  });
  update();
})();
