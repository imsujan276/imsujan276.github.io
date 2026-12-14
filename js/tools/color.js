/* Flutter colour converter: hex / rgb() / 0xAARRGGBB -> Flutter and CSS. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var hexEl = $("c-hex");
  if (!hexEl) return;
  var picker = $("c-picker");
  var alphaEl = $("c-alpha");
  var out = $("c-out");

  // Current colour, channels 0-255, alpha 0-255.
  var c = { r: 33, g: 150, b: 243, a: 255 };

  function hex2(n) { return ("0" + Math.round(n).toString(16)).slice(-2).toUpperCase(); }

  function parse(input) {
    var s = String(input).trim();
    var m;
    // Flutter / Dart style: 0xAARRGGBB (or 0xRRGGBB, treated as opaque).
    if ((m = /^0x([0-9a-f]{8}|[0-9a-f]{6})$/i.exec(s))) {
      var h = m[1].length === 6 ? "FF" + m[1] : m[1];
      return { a: parseInt(h.slice(0, 2), 16), r: parseInt(h.slice(2, 4), 16),
        g: parseInt(h.slice(4, 6), 16), b: parseInt(h.slice(6, 8), 16) };
    }
    // CSS style: #RGB, #RGBA, #RRGGBB, #RRGGBBAA (alpha last).
    if ((m = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s))) {
      var x = m[1];
      if (x.length <= 4) x = x.split("").map(function (ch) { return ch + ch; }).join("");
      return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16),
        b: parseInt(x.slice(4, 6), 16), a: x.length === 8 ? parseInt(x.slice(6, 8), 16) : 255 };
    }
    // rgb(33, 150, 243) / rgba(33,150,243,0.5) / rgb(33 150 243 / 50%)
    if ((m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(s))) {
      var r = +m[1], g = +m[2], b = +m[3];
      if (r > 255 || g > 255 || b > 255) return null;
      var a = 1;
      if (m[4] !== undefined) {
        a = m[4].slice(-1) === "%" ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
        if (!(a >= 0 && a <= 1)) return null;
      }
      return { r: r, g: g, b: b, a: Math.round(a * 255) };
    }
    return null;
  }

  function toHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
  }

  function trim(n, dp) { return String(parseFloat(n.toFixed(dp))); }
  function unit(n) { return trim(n / 255, 3); }
  function withDot(s) { return s.indexOf(".") === -1 ? s + ".0" : s; }

  function lines() {
    var A = hex2(c.a), R = hex2(c.r), G = hex2(c.g), B = hex2(c.b);
    var opacity = trim(c.a / 255, 2);
    var hsl = toHsl(c.r, c.g, c.b);
    var opaque = c.a === 255;
    return [
      ["Flutter hex", "Color(0x" + A + R + G + B + ")"],
      ["fromARGB", "Color.fromARGB(" + c.a + ", " + c.r + ", " + c.g + ", " + c.b + ")"],
      ["fromRGBO", "Color.fromRGBO(" + c.r + ", " + c.g + ", " + c.b + ", " + withDot(opacity) + ")"],
      ["Color.from", "Color.from(alpha: " + withDot(unit(c.a)) + ", red: " + withDot(unit(c.r)) +
        ", green: " + withDot(unit(c.g)) + ", blue: " + withDot(unit(c.b)) + ")"],
      ["CSS hex", "#" + R + G + B + (opaque ? "" : A)],
      ["CSS rgb", opaque ? "rgb(" + c.r + ", " + c.g + ", " + c.b + ")"
        : "rgba(" + c.r + ", " + c.g + ", " + c.b + ", " + opacity + ")"],
      ["CSS hsl", opaque ? "hsl(" + hsl[0] + ", " + hsl[1] + "%, " + hsl[2] + "%)"
        : "hsla(" + hsl[0] + ", " + hsl[1] + "%, " + hsl[2] + "%, " + opacity + ")"]
    ];
  }

  function render(skip) {
    $("c-swatch").style.setProperty("--swatch",
      "rgba(" + c.r + "," + c.g + "," + c.b + "," + c.a / 255 + ")");
    if (skip !== "picker") picker.value = "#" + (hex2(c.r) + hex2(c.g) + hex2(c.b)).toLowerCase();
    if (skip !== "alpha") alphaEl.value = Math.round((c.a / 255) * 100);
    $("c-alpha-val").textContent = Math.round((c.a / 255) * 100) + "%";

    out.innerHTML = "";
    lines().forEach(function (pair) {
      var li = document.createElement("li");
      li.className = "copy-line";
      var label = document.createElement("span");
      label.className = "copy-line__label";
      label.textContent = pair[0];
      var code = document.createElement("code");
      code.textContent = pair[1];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.textContent = "Copy";
      btn.setAttribute("aria-label", "Copy " + pair[0]);
      btn.addEventListener("click", function () { copy(pair[1], btn); });
      li.appendChild(label); li.appendChild(code); li.appendChild(btn);
      out.appendChild(li);
    });
  }

  function copy(text, btn) {
    function done() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy"; }, 1400);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "absolute";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
  }

  // Nothing chosen yet: no swatch and no code to copy.
  function clear() {
    $("c-error").textContent = "";
    $("c-swatch").style.removeProperty("--swatch");
    $("c-alpha-val").textContent = Math.round((c.a / 255) * 100) + "%";
    out.textContent = "";
  }

  hexEl.addEventListener("input", function () {
    var p = parse(hexEl.value);
    if (!hexEl.value.trim()) { clear(); return; }
    if (!p) {
      $("c-error").textContent = hexEl.value.trim()
        ? "That doesn't look like a colour. Try #2196F3, 0xFF2196F3 or rgb(33, 150, 243)." : "";
      return;
    }
    $("c-error").textContent = "";
    c = p;
    render();
  });

  picker.addEventListener("input", function () {
    var p = parse(picker.value);
    c.r = p.r; c.g = p.g; c.b = p.b;
    hexEl.value = "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (c.a === 255 ? "" : hex2(c.a));
    $("c-error").textContent = "";
    render("picker");
  });

  alphaEl.addEventListener("input", function () {
    c.a = Math.round((alphaEl.value / 100) * 255);
    if (!hexEl.value.trim()) { clear(); return; }
    hexEl.value = "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (c.a === 255 ? "" : hex2(c.a));
    $("c-error").textContent = "";
    render("alpha");
  });

  var initial = parse(hexEl.value);
  if (initial) {
    c = initial;
    render();
  } else clear();
})();
