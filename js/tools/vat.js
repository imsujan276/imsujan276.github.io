/* VAT calculator: add VAT to a price or extract it from a VAT-inclusive total. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var modeEl = $("vat-mode");
  var amountEl = $("vat-amount");
  var rateEl = $("vat-rate");
  if (!modeEl) return;

  var fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var fmtR = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });
  function rs(n) { return "Rs. " + fmt.format(n); }

  // Work in whole paisa so the parts always add up to the total.
  function paisa(n) { return Math.round(n * 100); }

  function parseAmount(s) {
    s = String(s).replace(/[,\s]/g, "").replace(/^rs\.?/i, "");
    if (s === "" || !/^\d*\.?\d*$/.test(s) || s === ".") return NaN;
    return parseFloat(s);
  }

  function clearOut() {
    ["vat-net", "vat-tax", "vat-total"].forEach(function (id) { $(id).textContent = "-"; });
    $("vat-formula").textContent = "";
  }

  function update() {
    var extract = modeEl.value === "extract";
    $("vat-amount-label").textContent = extract
      ? "Price including VAT (Rs.)" : "Price before VAT (Rs.)";

    var amt = parseAmount(amountEl.value);
    var rate = rateEl.value.trim() === "" ? NaN : Number(rateEl.value);
    var err = "";
    if (amountEl.value.trim() === "") { $("vat-error").textContent = ""; clearOut(); return; }
    if (isNaN(amt)) err = "Enter an amount, such as 1000 or 1,000.50.";
    else if (amt > 1e13) err = "That amount is too large.";
    else if (!(rate >= 0 && rate <= 100)) err = "Enter a VAT rate between 0 and 100%.";
    $("vat-error").textContent = err;
    if (err) { clearOut(); return; }

    var r = rate / 100, net, tax, total;
    if (extract) {
      total = paisa(amt);
      net = Math.round(total / (1 + r));
      tax = total - net;
      $("vat-formula").textContent = "Before VAT = " + fmt.format(total / 100) + " ÷ " +
        fmtR.format(1 + r) + " = " + fmt.format(net / 100) + "; VAT = " +
        fmt.format(total / 100) + " − " + fmt.format(net / 100) + " = " + fmt.format(tax / 100);
    } else {
      net = paisa(amt);
      tax = Math.round(net * r);
      total = net + tax;
      $("vat-formula").textContent = "VAT = " + fmt.format(net / 100) + " × " + fmtR.format(rate) +
        " ÷ 100 = " + fmt.format(tax / 100) + "; total = " + fmt.format(net / 100) + " + " +
        fmt.format(tax / 100) + " = " + fmt.format(total / 100);
    }

    $("vat-net").textContent = rs(net / 100);
    $("vat-tax").textContent = rs(tax / 100);
    $("vat-total").textContent = rs(total / 100);
  }

  amountEl.addEventListener("blur", function () {
    var a = parseAmount(amountEl.value);
    if (!isNaN(a)) amountEl.value = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(a);
  });

  [amountEl, rateEl].forEach(function (el) { el.addEventListener("input", update); });
  modeEl.addEventListener("change", update);
  update();
})();
