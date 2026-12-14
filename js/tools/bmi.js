/* BMI calculator: WHO adult categories and the healthy weight range for a height. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var unitsEl = $("bmi-units");
  if (!unitsEl) return;

  var LB = 0.45359237;   // kg per pound (exact)
  var INCH = 0.0254;     // metres per inch (exact)
  var fmt1 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function num(id) {
    var s = String($(id).value).trim();
    return s === "" ? NaN : Number(s);
  }

  function category(b) {
    if (b < 18.5) return "Underweight";
    if (b < 25) return "Normal weight";
    if (b < 30) return "Overweight";
    if (b < 35) return "Obese (class I)";
    if (b < 40) return "Obese (class II)";
    return "Obese (class III)";
  }

  function clearOut() {
    ["bmi-out", "bmi-cat", "bmi-range"].forEach(function (id) { $(id).textContent = "–"; });
    $("bmi-note").textContent = "";
  }

  function update() {
    var imperial = unitsEl.value === "imperial";
    $("bmi-metric").hidden = imperial;
    $("bmi-imperial").hidden = !imperial;

    var m, kg, err = "";
    if (imperial) {
      var ft = num("bmi-ft"), inch = $("bmi-in").value.trim() === "" ? 0 : num("bmi-in"), lb = num("bmi-lb");
      if (!(ft >= 0) || !(inch >= 0) || inch >= 12) err = "Enter your height in feet, plus 0 to 11 inches.";
      else if (!(lb > 0)) err = "Enter your weight in pounds.";
      m = (ft * 12 + inch) * INCH;
      kg = lb * LB;
    } else {
      var cm = num("bmi-cm");
      kg = num("bmi-kg");
      if (!(cm > 0)) err = "Enter your height in centimetres.";
      else if (!(kg > 0)) err = "Enter your weight in kilograms.";
      m = cm / 100;
    }
    if (!err && (m < 0.5 || m > 2.75)) err = "Enter a height between 50 cm (1 ft 8 in) and 275 cm (9 ft).";
    else if (!err && (kg < 2 || kg > 650)) err = "Enter a weight between 2 kg (4.4 lb) and 650 kg (1,433 lb).";

    // No message while the boxes are still being filled in.
    var need = imperial ? ["bmi-ft", "bmi-lb"] : ["bmi-cm", "bmi-kg"];
    if (need.some(function (id) { return $(id).value.trim() === "" && !$(id).validity.badInput; })) {
      $("bmi-error").textContent = "";
      clearOut();
      return;
    }
    $("bmi-error").textContent = err;
    if (err) { clearOut(); return; }

    var bmi = kg / (m * m);
    // Categorise the value as displayed, so 24.96 (shown as 25.0) is not called "normal".
    var shown = Math.round(bmi * 10) / 10;
    var lo = 18.5 * m * m, hi = 24.9 * m * m;

    $("bmi-out").textContent = fmt1.format(shown);
    $("bmi-cat").textContent = category(shown);
    $("bmi-range").textContent = imperial
      ? fmt1.format(lo / LB) + "–" + fmt1.format(hi / LB) + " lb"
      : fmt1.format(lo) + "–" + fmt1.format(hi) + " kg";

    var asian = shown >= 27.5
      ? "at or above 27.5, the point the 2004 WHO expert consultation suggested as high risk for Asian populations."
      : shown >= 23
        ? "at or above 23, the point the 2004 WHO expert consultation suggested as increased risk for Asian populations."
        : "below 23, the lower public-health action point suggested for Asian populations.";
    $("bmi-note").textContent = "This BMI is " + asian +
      " BMI is a screening measure for adults, not a diagnosis.";
  }

  unitsEl.addEventListener("change", update);
  ["bmi-cm", "bmi-kg", "bmi-ft", "bmi-in", "bmi-lb"].forEach(function (id) {
    $(id).addEventListener("input", update);
  });
  update();
})();
