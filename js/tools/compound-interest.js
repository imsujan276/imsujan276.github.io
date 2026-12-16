/* Compound interest and SIP: a starting amount plus optional monthly deposits,
   with interest added 1, 2, 4 or 12 times a year. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var startEl = $("ci-start");
  if (!startEl) return;

  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  function rs(n) { return "Rs. " + fmt.format(Math.round(n)); }

  function amount(el) {
    var s = el.value.replace(/[,\s]/g, "").replace(/^rs\.?/i, "");
    if (s === "") return 0;
    return /^\d*\.?\d+$|^\d+\.$/.test(s) ? parseFloat(s) : NaN;
  }

  function clearOut() {
    ["ci-total", "ci-paid", "ci-interest"].forEach(function (id) { $(id).textContent = "-"; });
    $("ci-note").textContent = "";
    $("ci-table").hidden = true;
  }

  function update() {
    var P = amount(startEl), M = amount($("ci-monthly"));
    var rRaw = $("ci-rate").value.trim(), yRaw = $("ci-years").value.trim();
    var r = Number(rRaw) / 100, years = Number(yRaw), n = Number($("ci-freq").value);
    var err = "";
    var started = startEl.value.trim() || $("ci-monthly").value.trim();
    if (!started || rRaw === "" || yRaw === "") { $("ci-error").textContent = ""; clearOut(); return; }
    if (isNaN(P) || isNaN(M)) err = "Enter amounts as numbers, such as 100000 or 1,00,000.";
    else if (P === 0 && M === 0) err = "Enter a starting amount, a monthly deposit, or both.";
    else if (P > 1e13 || M > 1e12) err = "That amount is too large.";
    else if (!(r >= 0 && r <= 1)) err = "Enter an interest rate between 0 and 100%.";
    else if (!(years >= 1 && years <= 60 && Math.floor(years) === years)) err = "Enter a whole number of years from 1 to 60.";
    $("ci-error").textContent = err;
    if (err) { clearOut(); return; }

    // Month by month: deposit at the start, interest earned through the month and
    // added at the end of each period.
    var balance = P, owed = 0, paid = P, per = 12 / n, rows = [], doubled = 0;
    for (var m = 1; m <= years * 12; m++) {
      balance += M;
      paid += M;
      owed += balance * r / 12;
      if (m % per === 0) { balance += owed; owed = 0; }
      if (!doubled && P > 0 && M === 0 && balance >= 2 * P) doubled = m;
      if (m % 12 === 0) rows.push([m / 12, paid, balance - paid, balance]);
    }
    // With no monthly deposits the balance is steady within a period, so this
    // gives exactly P × (1 + r/n)^(n × t).

    $("ci-total").textContent = rs(balance);
    $("ci-paid").textContent = rs(paid);
    $("ci-interest").textContent = rs(balance - paid);
    $("ci-note").textContent = paid > 0
      ? "Interest makes up " + ((balance - paid) / balance * 100).toFixed(1) + "% of the final amount." +
        (doubled ? " The starting amount doubles in about " + (doubled / 12).toFixed(1) + " years." : "")
      : "";

    var body = $("ci-rows");
    body.textContent = "";
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      row.forEach(function (v, i) {
        var td = document.createElement("td");
        if (i) td.className = "num";
        td.textContent = i ? rs(v) : String(v);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    $("ci-table").hidden = false;
  }

  ["ci-start", "ci-monthly", "ci-rate", "ci-years", "ci-freq"].forEach(function (id) {
    $(id).addEventListener("input", update);
    $(id).addEventListener("change", update);
  });
})();
