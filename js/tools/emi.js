/* EMI calculator: standard reducing-balance EMI with a yearly schedule. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var amountEl = $("emi-amount");
  var rateEl = $("emi-rate");
  var yearsEl = $("emi-years");
  var monthsEl = $("emi-months");
  if (!amountEl) return;

  // Nepali/Indian digit grouping: 25,00,000.
  var fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  function rs(n) { return "Rs. " + fmt.format(Math.round(n)); }

  function parseAmount(s) {
    return parseFloat(String(s).replace(/[^0-9.]/g, ""));
  }

  function emi(p, yearlyRate, n) {
    var r = yearlyRate / 12 / 100;
    if (r === 0) return p / n;
    var f = Math.pow(1 + r, n);
    return (p * r * f) / (f - 1);
  }

  function clearOut() {
    ["emi-out", "emi-interest", "emi-total"].forEach(function (id) {
      $(id).textContent = "–";
    });
    $("emi-schedule").textContent = "";
    $("emi-bar-a").style.flex = "1";
    $("emi-bar-b").style.flex = "0";
  }

  function update() {
    var p = parseAmount(amountEl.value);
    var rate = parseFloat(rateEl.value);
    var n = (parseInt(yearsEl.value, 10) || 0) * 12 + (parseInt(monthsEl.value, 10) || 0);
    var err = "";

    // Nothing to report until the three main boxes are filled in.
    if ([amountEl, rateEl, yearsEl].some(function (el) { return el.value.trim() === "" && !el.validity.badInput; }) &&
      !(n > 0 && amountEl.value.trim() && rateEl.value.trim())) {
      $("emi-error").textContent = "";
      clearOut();
      return;
    }

    if (!(p > 0)) err = "Enter a loan amount greater than zero.";
    else if (!(rate >= 0) || rate > 50) err = "Enter an interest rate between 0 and 50%.";
    else if (!(n > 0)) err = "Enter a tenure of at least one month.";
    else if (n > 600) err = "Tenure can be at most 50 years.";

    $("emi-error").textContent = err;
    if (err) { clearOut(); return; }

    var m = emi(p, rate, n);
    var total = m * n;
    var interest = total - p;

    $("emi-out").textContent = rs(m);
    $("emi-interest").textContent = rs(interest);
    $("emi-total").textContent = rs(total);

    $("emi-bar-a").style.flex = String(p);
    $("emi-bar-b").style.flex = String(Math.max(interest, 0));
    $("emi-legend-a").textContent = "Principal " + Math.round((p / total) * 100) + "%";
    $("emi-legend-b").textContent = "Interest " + Math.round((interest / total) * 100) + "%";

    // Year-by-year schedule.
    var r = rate / 12 / 100;
    var balance = p;
    var rows = [];
    for (var y = 0; y * 12 < n; y++) {
      var pp = 0, ip = 0;
      for (var k = 0; k < 12 && y * 12 + k < n; k++) {
        var i = balance * r;
        var principal = Math.min(m - i, balance);
        ip += i;
        pp += principal;
        balance -= principal;
      }
      if (balance < 0.5) balance = 0;
      rows.push(
        "<tr><td>" + (y + 1) + "</td><td class=\"num\">" + rs(pp) +
        "</td><td class=\"num\">" + rs(ip) + "</td><td class=\"num\">" + rs(balance) + "</td></tr>"
      );
    }
    $("emi-schedule").innerHTML = rows.join("");
  }

  // Re-group the amount as the user leaves the field, e.g. 2500000 -> 25,00,000.
  amountEl.addEventListener("blur", function () {
    var p = parseAmount(amountEl.value);
    if (p > 0) amountEl.value = fmt.format(p);
  });

  [amountEl, rateEl, yearsEl, monthsEl].forEach(function (el) {
    el.addEventListener("input", update);
  });
  update();
})();
