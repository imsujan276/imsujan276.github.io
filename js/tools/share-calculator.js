/* NEPSE share calculator: what a buy costs and what a sell brings in, after
   broker commission, SEBON fee, DP charge and capital gains tax.

   RATES are the figures to update when they change. The page lets people
   change the SEBON fee, DP charge and tax rate for their own case. */
(function () {
  "use strict";

  var RATES = {
    // Broker commission on equity shares: the whole amount pays the rate of the
    // band it falls in. [up to this amount, rate %]
    commission: [[50000, 0.36], [500000, 0.33], [2000000, 0.31], [10000000, 0.27], [Infinity, 0.24]],
    minCommission: 10,
    sebon: 0.015,          // % of the amount, on buying and selling
    dp: 25,                // Rs per company, per day, when selling
    // Capital gains tax on listed shares, from 22 September 2026 (Ashoj 6, 2083):
    // Ministry of Finance notice in the Nepal Gazette under Finance Act 2083.
    // Before that: 7.5% / 10% from Shrawan 1, 2083, and 5% / 7.5% until then.
    cgtLong: 3.75,         // % for a resident individual, held more than 365 days
    cgtShort: 5,           // % for a resident individual, held 365 days or less
    cgtEntity: 10          // % for a company or other entity
  };

  function commission(amount) {
    for (var i = 0; i < RATES.commission.length; i++) {
      if (amount <= RATES.commission[i][0]) {
        var rate = RATES.commission[i][1];
        return { fee: Math.max(amount * rate / 100, amount > 0 ? RATES.minCommission : 0), rate: rate };
      }
    }
  }

  // Costs of one side of a trade.
  function side(amount, sebonPct, dp) {
    var c = commission(amount);
    return { amount: amount, commission: c.fee, rate: c.rate, sebon: amount * sebonPct / 100, dp: dp };
  }

  function buyTotal(b) { return b.amount + b.commission + b.sebon + b.dp; }
  function sellNet(s) { return s.amount - s.commission - s.sebon - s.dp; }

  var api = { RATES: RATES, commission: commission, side: side, buyTotal: buyTotal, sellNet: sellNet };
  if (typeof module !== "undefined") { module.exports = api; return; }

  /* --- Page -------------------------------------------------------------------- */

  var $ = function (id) { return document.getElementById(id); };
  var qtyEl = $("sc-qty");
  if (!qtyEl) return;

  var fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  function rs(n) { return (n < 0 ? "- Rs. " : "Rs. ") + fmt.format(Math.abs(n)); }
  var copyText = "";

  function num(el) {
    var s = el.value.replace(/[,\s]/g, "").replace(/^rs\.?/i, "");
    if (s === "") return null;
    return /^\d*\.?\d+$|^\d+\.$/.test(s) ? parseFloat(s) : NaN;
  }

  function held() { return document.querySelector('input[name="sc-held"]:checked').value; }

  // Fill in the rate boxes from RATES, so the page and the code always agree.
  function defaultCgt() {
    return $("sc-entity").checked ? RATES.cgtEntity : held() === "long" ? RATES.cgtLong : RATES.cgtShort;
  }
  var cgtTouched = false;
  function syncCgt() { if (!cgtTouched) $("sc-cgt").value = defaultCgt(); }
  function resetRates() {
    $("sc-sebon").value = RATES.sebon;
    $("sc-dp").value = RATES.dp;
    cgtTouched = false;
    syncCgt();
  }
  function rateLabels() {
    var co = $("sc-entity").checked;
    $("sc-rate-short").textContent = "Tax " + (co ? RATES.cgtEntity : RATES.cgtShort) + "% of the profit";
    $("sc-rate-long").textContent = "Tax " + (co ? RATES.cgtEntity : RATES.cgtLong) + "% of the profit";
  }
  resetRates();
  rateLabels();
  $("sc-slabs").innerHTML = RATES.commission.map(function (r, i) {
    var from = i ? RATES.commission[i - 1][0] + 1 : 0;
    return "<tr><td>" + (r[0] === Infinity ? "Above Rs. " + whole.format(from - 1) : "Rs. " + whole.format(from) + " to " + whole.format(r[0])) +
      "</td><td class=\"num\">" + r[1] + "%</td></tr>";
  }).join("");
  $("sc-min").textContent = "Rs. " + RATES.minCommission;

  function rowsHtml(groups) {
    var dl = $("sc-detail");
    dl.textContent = "";
    groups.forEach(function (g) {
      var h = document.createElement("div");
      h.className = "sc-head";
      h.textContent = g[0];
      dl.appendChild(h);
      g[1].forEach(function (row) {
        var div = document.createElement("div");
        div.className = "sc-row" + (row[2] ? " sc-row--" + row[2] : "");
        var dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = row[0];
        dd.textContent = row[1];
        div.appendChild(dt);
        div.appendChild(dd);
        dl.appendChild(div);
      });
    });
    $("sc-more").hidden = false;
  }

  // Buying price, break-even and selling price on one line.
  function bar(points) {
    var el = $("sc-bar");
    var vals = points.map(function (p) { return p[1]; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo) * 0.18 || lo * 0.02 || 1;
    lo -= pad; hi += pad;
    el.textContent = "";
    var track = document.createElement("div");
    track.className = "sc-bar__track";
    el.appendChild(track);
    points.forEach(function (p, i) {
      var m = document.createElement("div");
      m.className = "sc-bar__mark sc-bar__mark--" + p[2];
      m.style.left = ((p[1] - lo) / (hi - lo) * 100).toFixed(2) + "%";
      m.innerHTML = "<span></span><b></b><i></i>";
      m.querySelector("b").textContent = p[0];
      m.querySelector("i").textContent = "Rs. " + fmt.format(p[1]);
      if (i === 1) m.classList.add("sc-bar__mark--below");
      el.appendChild(m);
    });
    var legend = $("sc-legend");
    legend.textContent = "";
    points.forEach(function (p) {
      var item = document.createElement("span");
      item.className = "sc-legend__item sc-legend__item--" + p[2];
      item.textContent = p[0] + " Rs. " + fmt.format(p[1]);
      legend.appendChild(item);
    });
    $("sc-bar-box").hidden = false;
  }

  function even(price, selling) {
    $("sc-even").textContent = rs(price);
    $("sc-even-note").textContent = selling
      ? "Selling above Rs. " + fmt.format(price) + " a share is a profit after every fee."
      : "Sell above this price per share to make a profit after every fee.";
    $("sc-even-box").hidden = false;
  }

  function clearOut() {
    $("sc-main").textContent = "-";
    $("sc-l0").textContent = "Your result";
    $("sc-sub").textContent = "Enter the number of shares and the buying price.";
    $("sc-result").className = "sc-panel sc-result";
    ["sc-s1", "sc-s2", "sc-s3", "sc-s4"].forEach(function (id) { $(id).textContent = "-"; });
    $("sc-detail").textContent = "";
    $("sc-more").hidden = true;
    $("sc-bar-box").hidden = true;
    $("sc-even-box").hidden = true;
    $("sc-note").textContent = "";
    $("sc-copy").disabled = true;
    copyText = "";
  }

  function setStat(i, label, value) {
    $("sc-l" + i).textContent = label;
    $("sc-s" + i).textContent = value;
  }

  function update() {
    var qty = num(qtyEl), bp = num($("sc-buy")), sp = num($("sc-sell"));
    var sebonPct = num($("sc-sebon")), dp = num($("sc-dp")), cgt = num($("sc-cgt"));
    var dpBuy = $("sc-dp-buy").checked ? dp : 0;
    var err = "";
    if (qty === null || bp === null) { $("sc-error").textContent = ""; clearOut(); return; }
    if (isNaN(qty) || qty <= 0 || Math.floor(qty) !== qty) err = "Enter the number of shares (kitta) as a whole number.";
    else if (isNaN(bp) || bp <= 0) err = "Enter the buying price per share, such as 520 or 1,250.50.";
    else if (sp !== null && (isNaN(sp) || sp <= 0)) err = "Enter the selling price per share, or leave it empty.";
    else if (qty * Math.max(bp, sp || 0) > 1e11) err = "That amount is too large.";
    else if (!(sebonPct >= 0 && sebonPct < 5) || !(dp >= 0 && dp < 10000) || !(cgt >= 0 && cgt < 100)) err = "Check the rates under \u201cRates used\u201d.";
    $("sc-error").textContent = err;
    if (err) { clearOut(); return; }

    var b = side(qty * bp, sebonPct, dpBuy), cost = buyTotal(b);
    // Lowest selling price per share with no loss after every fee.
    var lo = 0, hi = Math.max(bp * 3, 10);
    for (var k = 0; k < 60; k++) {
      var mid = (lo + hi) / 2;
      if (sellNet(side(qty * mid, sebonPct, dp)) >= cost) hi = mid; else lo = mid;
    }
    var breakEven = Math.ceil(hi * 100) / 100;
    var buyRows = [
      ["Share amount (" + whole.format(qty) + " × " + fmt.format(bp) + ")", rs(b.amount)],
      ["Broker commission (" + b.rate + "%)", rs(b.commission)],
      ["SEBON fee (" + sebonPct + "%)", rs(b.sebon)]
    ];
    if (dpBuy) buyRows.push(["DP charge", rs(dpBuy)]);
    buyRows.push(["Total paid", rs(cost), "total"]);

    if (sp === null) {
      $("sc-l0").textContent = "Total to pay";
      $("sc-main").textContent = rs(cost);
      $("sc-sub").textContent = "Cost per share after fees: Rs. " + fmt.format(cost / qty) + ".";
      $("sc-result").className = "sc-panel sc-result";
      setStat(1, "Share amount", rs(b.amount));
      setStat(2, "Cost per share", rs(cost / qty));
      setStat(3, "Buying costs", rs(cost - b.amount));
      setStat(4, "Capital gains tax", "On selling only");
      even(breakEven, false);
      rowsHtml([["Buying", buyRows]]);
      bar([["Buy", bp, "buy"], ["Break-even", breakEven, "even"]]);
      $("sc-note").textContent = "Add a selling price to see your profit after every fee and tax.";
      copyText = "Buy " + qty + " shares at Rs. " + fmt.format(bp) + ": total " + rs(cost) + ", break-even " + rs(breakEven);
      $("sc-copy").disabled = false;
      return;
    }

    var s = side(qty * sp, sebonPct, dp), proceeds = sellNet(s);
    var gain = proceeds - cost, tax = gain > 0 ? gain * cgt / 100 : 0;
    var profit = gain - tax, receive = proceeds - tax;
    $("sc-l0").textContent = profit >= 0 ? "Net profit" : "Net loss";
    $("sc-main").textContent = (profit >= 0 ? "+ " : "") + rs(profit);
    $("sc-sub").textContent = profit >= 0
      ? "▲ " + (profit / cost * 100).toFixed(2) + "% return on what you invested"
      : "▼ " + (-profit / cost * 100).toFixed(2) + "% lost on what you invested";
    $("sc-result").className = "sc-panel sc-result " + (profit >= 0 ? "is-gain" : "is-loss");
    setStat(1, "Total invested", rs(cost));
    setStat(2, "Net proceeds", rs(proceeds));
    setStat(3, "Buying costs", rs(cost - b.amount));
    setStat(4, "Capital gains tax", rs(tax));
    even(breakEven, true);
    rowsHtml([
      ["Buying", buyRows],
      ["Selling", [
        ["Share amount (" + whole.format(qty) + " × " + fmt.format(sp) + ")", rs(s.amount)],
        ["Broker commission (" + s.rate + "%)", "- " + rs(s.commission)],
        ["SEBON fee (" + sebonPct + "%)", "- " + rs(s.sebon)],
        ["DP charge", "- " + rs(s.dp)],
        ["Net proceeds", rs(proceeds), "total"]
      ]],
      ["Tax and result", [
        ["Gain before tax", rs(gain)],
        ["Capital gains tax (" + cgt + "% of the gain)", "- " + rs(tax)],
        ["You receive", rs(receive)],
        ["Net profit or loss", rs(profit), profit >= 0 ? "gain" : "loss"]
      ]]
    ]);
    bar([["Buy", bp, "buy"], ["Break-even", breakEven, "even"], ["Sell", sp, profit >= 0 ? "gain" : "loss"]]);
    $("sc-note").textContent = gain <= 0 ? "There is no capital gains tax on a loss." : "";
    copyText = qty + " shares, bought at Rs. " + fmt.format(bp) + ", sold at Rs. " + fmt.format(sp) + ": paid " + rs(cost) +
      ", receive " + rs(receive) + ", tax " + rs(tax) + ", net " + rs(profit) + ". Break-even " + rs(breakEven) + ".";
    $("sc-copy").disabled = false;
  }

  ["sc-qty", "sc-buy", "sc-sell", "sc-sebon", "sc-dp", "sc-cgt"].forEach(function (id) {
    $(id).addEventListener("input", update);
  });
  $("sc-cgt").addEventListener("input", function () { cgtTouched = true; });
  $("sc-dp-buy").addEventListener("change", update);
  Array.prototype.forEach.call(document.querySelectorAll('input[name="sc-held"]'), function (r) {
    r.addEventListener("change", function () { syncCgt(); update(); });
  });
  $("sc-entity").addEventListener("change", function () { rateLabels(); syncCgt(); update(); });
  $("sc-reset").addEventListener("click", function () { resetRates(); update(); });
  $("sc-copy").addEventListener("click", function () {
    if (!copyText || !navigator.clipboard) return;
    var btn = this;
    navigator.clipboard.writeText(copyText).then(function () {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy result"; }, 1500);
    });
  });
  update();
})();
