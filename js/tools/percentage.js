/* Percentage calculators: X% of Y, X as % of Y, % change, and discount. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  if (!$("pct")) return;

  var fmtN = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 });
  var fmtM = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function clean(n) { return Math.abs(n) < 1e-12 ? 0 : n; }
  function n(v) { return fmtN.format(clean(v)); }
  function rs(v) { return "Rs. " + fmtM.format(clean(v)); }

  // Returns a finite number, or null if the field is empty or not a number.
  function val(id) {
    var s = String($(id).value).trim();
    if (s === "") return null;
    var v = Number(s);
    return isFinite(v) ? v : null;
  }

  // A calculator with an empty box is unfinished, not wrong: no message yet.
  function unfinished(prefix) {
    return Array.prototype.some.call($("pct").querySelectorAll("input[id^='" + prefix + "-']"), function (el) {
      return el.value.trim() === "" && !el.validity.badInput;
    });
  }

  function show(prefix, err, outs, formula) {
    $(prefix + "-error").textContent = err && !unfinished(prefix) ? err : "";
    Object.keys(outs).forEach(function (id) {
      $(id).textContent = err ? "-" : outs[id];
    });
    $(prefix + "-formula").textContent = err ? "" : formula;
  }

  function calc1() {
    var x = val("p1-x"), y = val("p1-y");
    if (x === null || y === null) return show("p1", "Enter both numbers.", { "p1-out": "" });
    var r = x / 100 * y;
    show("p1", "", { "p1-out": n(r) },
      n(x) + " ÷ 100 × " + n(y) + " = " + n(r));
  }

  function calc2() {
    var x = val("p2-x"), y = val("p2-y");
    if (x === null || y === null) return show("p2", "Enter both numbers.", { "p2-out": "" });
    if (y === 0) return show("p2", "The whole (Y) cannot be zero.", { "p2-out": "" });
    var r = x / y * 100;
    show("p2", "", { "p2-out": n(r) + "%" },
      n(x) + " ÷ " + n(y) + " × 100 = " + n(r) + "%");
  }

  function calc3() {
    var x = val("p3-x"), y = val("p3-y");
    var outs = { "p3-out": "", "p3-diff": "" };
    $("p3-label").textContent = "Change";
    if (x === null || y === null) return show("p3", "Enter both values.", outs);
    if (x === 0) return show("p3", "The old value cannot be zero: a change from zero has no percentage.", outs);
    var diff = y - x;
    var r = diff / Math.abs(x) * 100;
    $("p3-label").textContent = r > 0 ? "Increase" : r < 0 ? "Decrease" : "No change";
    show("p3", "", {
      "p3-out": n(Math.abs(r)) + "%",
      "p3-diff": (diff > 0 ? "+" : "") + n(diff)
    }, "(" + n(y) + " − " + n(x) + ") ÷ " + (x < 0 ? "|" + n(x) + "|" : n(x)) +
      " × 100 = " + n(r) + "%");
  }

  function calc4() {
    var p = val("p4-price"), d = val("p4-off");
    var outs = { "p4-final": "", "p4-save": "" };
    if (p === null || d === null) return show("p4", "Enter the price and the discount.", outs);
    if (p < 0) return show("p4", "The price cannot be negative.", outs);
    if (d < 0 || d > 100) return show("p4", "Enter a discount between 0 and 100%.", outs);
    var save = p * d / 100;
    show("p4", "", { "p4-final": rs(p - save), "p4-save": rs(save) },
      "Saving = " + n(p) + " × " + n(d) + " ÷ 100 = " + fmtM.format(save) +
      "; final = " + n(p) + " − " + fmtM.format(save) + " = " + fmtM.format(p - save));
  }

  var groups = { p1: calc1, p2: calc2, p3: calc3, p4: calc4 };
  Object.keys(groups).forEach(function (g) {
    var inputs = $("pct").querySelectorAll("input[id^='" + g + "-']");
    Array.prototype.forEach.call(inputs, function (el) {
      el.addEventListener("input", groups[g]);
    });
    groups[g]();
  });
})();
