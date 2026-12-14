/* QR code generator. Encoding by qrcode-generator, bundled in qr-code-styling
   (both MIT), loaded before this. Drawing is done here, as one path, so there
   are no hairline gaps between dots when the image is scaled.
   Everything runs in the browser; nothing is uploaded. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var form = $("qr");
  if (!form) return;
  var errEl = $("qr-error");
  var infoEl = $("qr-info");

  if (typeof window.QRCodeStyling !== "function") {
    errEl.textContent = "The QR code library didn't load. Please refresh the page.";
    return;
  }

  // Same cache-busting version as this script, for the lazily loaded PDF library.
  var ver = (function () {
    var s = document.currentScript && document.currentScript.src;
    var m = s && /[?&]v=([^&]+)/.exec(s);
    return m ? m[1] : "1";
  })();

  var ICON = {
    url: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z",
    wifi: "M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z",
    phone: "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z",
    email: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
    geo: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z",
    whatsapp: "M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z",
    heart: "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z",
    star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
    food: "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"
  };

  var TEMPLATES = [
    { name: "Classic", dots: "square", cs: "square", cd: "square", fg: "#000000", bg: "#ffffff" },
    { name: "Navy", dots: "rounded", cs: "extra-rounded", cd: "dot", fg: "#0a192f", bg: "#ffffff" },
    { name: "Ocean", dots: "dots", cs: "extra-rounded", cd: "dot", fg: "#0f4c81", fg2: "#0d9488", grad: "linear", angle: 45, bg: "#ffffff" },
    { name: "Sunset", dots: "classy-rounded", cs: "extra-rounded", cd: "dot", fg: "#be123c", fg2: "#c2410c", grad: "linear", angle: 135, bg: "#fff7ed" },
    { name: "Forest", dots: "rounded", cs: "square", cd: "square", fg: "#14532d", bg: "#f0fdf4" },
    { name: "Grape", dots: "extra-rounded", cs: "dot", cd: "dot", fg: "#5b21b6", eye: "#5b21b6", eyeDot: "#be185d", bg: "#ffffff" },
    { name: "Coffee", dots: "classy", cs: "extra-rounded", cd: "square", fg: "#78350f", bg: "#fef3c7" },
    { name: "Midnight", dots: "dots", cs: "dot", cd: "dot", fg: "#111827", fg2: "#4338ca", grad: "radial", bg: "#ffffff" },
    { name: "Teal", dots: "classy-rounded", cs: "classy", cd: "classy", fg: "#115e59", eye: "#0f172a", eyeDot: "#0d9488", bg: "#ffffff" },
    { name: "Berry", dots: "rounded", cs: "classy-rounded", cd: "rounded", fg: "#9d174d", fg2: "#6d28d9", grad: "linear", angle: 90, bg: "#fdf2f8" }
  ];

  var logo = null;       // uploaded logo (data URL)
  var logoRatio = 1;     // its width / height
  var logoIcon = null;   // or a built-in icon key
  var bgImage = null;    // background image (data URL)
  var userEcc = "M";     // restored when the logo is removed

  function val(id) { return $(id).value.trim(); }
  function radio(name) { var r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ""; }
  function setRadio(name, value) {
    var r = form.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r) r.checked = true;
  }
  function type() { return radio("qr-type"); }

  // Content ---------------------------------------------------------------

  function wifiEsc(s) { return s.replace(/([\\;,:"])/g, "\\$1"); }
  function vEsc(s) { return s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n"); }
  function phone(s) { return s.replace(/[^\d+]/g, ""); }
  function icsDate(v) { return v.replace(/[-:]/g, "").slice(0, 13) + "00"; } // 2026-12-14T10:00 -> 20261214T100000

  var SOCIAL = {
    facebook: "https://www.facebook.com/",
    instagram: "https://www.instagram.com/",
    tiktok: "https://www.tiktok.com/@",
    youtube: "https://www.youtube.com/@",
    x: "https://x.com/",
    linkedin: "https://www.linkedin.com/in/"
  };

  function build() {
    switch (type()) {
      case "url": {
        var u = val("qr-url");
        if (!u) return { hint: "Enter a website address." };
        if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u;
        return { data: u };
      }
      case "text": {
        var t = $("qr-text").value;
        return t.trim() ? { data: t } : { hint: "Enter some text." };
      }
      case "wifi": {
        var ssid = $("qr-ssid").value;
        if (!ssid) return { hint: "Enter the network name." };
        var sec = $("qr-wsec").value, pass = $("qr-wpass").value;
        if (sec !== "nopass" && !pass) return { hint: "Enter the Wi-Fi password, or choose an open network." };
        var w = "WIFI:T:" + sec + ";S:" + wifiEsc(ssid) + ";";
        if (sec !== "nopass") w += "P:" + wifiEsc(pass) + ";";
        if ($("qr-whidden").checked) w += "H:true;";
        return { data: w + ";" };
      }
      case "vcard": {
        var first = val("qr-vfirst"), last = val("qr-vlast");
        if (!first && !last && !val("qr-vorg")) return { hint: "Enter a name or a company." };
        var lines = ["BEGIN:VCARD", "VERSION:3.0",
          "N:" + vEsc(last) + ";" + vEsc(first) + ";;;",
          "FN:" + vEsc((first + " " + last).trim() || val("qr-vorg"))];
        if (val("qr-vorg")) lines.push("ORG:" + vEsc(val("qr-vorg")));
        if (val("qr-vtitle")) lines.push("TITLE:" + vEsc(val("qr-vtitle")));
        if (val("qr-vphone")) lines.push("TEL;TYPE=CELL:" + phone(val("qr-vphone")));
        if (val("qr-vemail")) lines.push("EMAIL:" + val("qr-vemail"));
        if (val("qr-vurl")) lines.push("URL:" + val("qr-vurl"));
        if (val("qr-vcity")) {
          var parts = val("qr-vcity").split(",");
          lines.push("ADR:;;;" + vEsc(parts[0].trim()) + ";;;" + vEsc(parts.slice(1).join(",").trim()));
        }
        lines.push("END:VCARD");
        return { data: lines.join("\r\n") };
      }
      case "email": {
        var to = val("qr-eto");
        if (!to) return { hint: "Enter an email address." };
        var q = [];
        if (val("qr-esub")) q.push("subject=" + encodeURIComponent(val("qr-esub")));
        if ($("qr-ebody").value.trim()) q.push("body=" + encodeURIComponent($("qr-ebody").value));
        return { data: "mailto:" + to + (q.length ? "?" + q.join("&") : "") };
      }
      case "phone": {
        var p = phone(val("qr-tel"));
        return p ? { data: "tel:" + p } : { hint: "Enter a phone number." };
      }
      case "sms": {
        var n = phone(val("qr-smsto"));
        if (!n) return { hint: "Enter a phone number." };
        return { data: "SMSTO:" + n + ":" + $("qr-smsbody").value };
      }
      case "whatsapp": {
        var wa = val("qr-wa").replace(/\D/g, "").replace(/^00/, "");
        if (!wa) return { hint: "Enter your WhatsApp number." };
        if (wa.length < 8) return { error: "Enter the full number with country code, e.g. 97798XXXXXXXX." };
        var msg = $("qr-wamsg").value.trim();
        return { data: "https://wa.me/" + wa + (msg ? "?text=" + encodeURIComponent(msg) : "") };
      }
      case "geo": {
        var lat = parseFloat(val("qr-lat")), lng = parseFloat(val("qr-lng"));
        if (!val("qr-lat") || !val("qr-lng")) return { hint: "Enter the latitude and longitude." };
        if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) {
          return { error: "Latitude must be between -90 and 90, longitude between -180 and 180." };
        }
        return { data: $("qr-geofmt").value === "geo"
          ? "geo:" + lat + "," + lng
          : "https://maps.google.com/?q=" + lat + "," + lng };
      }
      case "social": {
        var who = val("qr-socuser");
        if (!who) return { hint: "Enter a username or profile link." };
        if (/^https?:\/\//i.test(who)) return { data: who };
        who = who.replace(/^@/, "").replace(/\s+/g, "");
        return { data: SOCIAL[$("qr-soc").value] + encodeURIComponent(who).replace(/%2F/g, "/") };
      }
      case "event": {
        var title = val("qr-evtitle"), start = $("qr-evstart").value, end = $("qr-evend").value;
        if (!title) return { hint: "Enter the event name." };
        if (!start) return { hint: "Choose when the event starts." };
        if (end && end <= start) return { error: "The event must end after it starts." };
        var ev = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "SUMMARY:" + vEsc(title),
          "DTSTART:" + icsDate(start)];
        if (end) ev.push("DTEND:" + icsDate(end));
        if (val("qr-evloc")) ev.push("LOCATION:" + vEsc(val("qr-evloc")));
        if ($("qr-evnotes").value.trim()) ev.push("DESCRIPTION:" + vEsc($("qr-evnotes").value.trim()));
        ev.push("END:VEVENT", "END:VCALENDAR");
        return { data: ev.join("\r\n") };
      }
    }
    return { error: "Choose a type." };
  }

  // The library's byte mode writes one byte per JS char, so hand it UTF-8
  // bytes as a "binary string"; otherwise Nepali text comes out garbled.
  function utf8(s) {
    var bytes = new TextEncoder().encode(s), out = "";
    for (var i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  }

  // Colour helpers ----------------------------------------------------------

  function lum(hex) {
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    var la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function hsl2hex(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; };
    var a = s * Math.min(l, 1 - l);
    var f = function (n) {
      var v = l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
      return ("0" + Math.round(v * 255).toString(16)).slice(-2);
    };
    return "#" + f(0) + f(8) + f(4);
  }

  function colours() {
    var fg = $("qr-fg").value;
    var same = $("qr-eyesame").checked;
    return {
      fg: fg,
      fg2: $("qr-fg2").value,
      grad: $("qr-grad").checked,
      eye: same ? fg : $("qr-corner").value,
      eyeDot: same ? fg : $("qr-cornerdot").value,
      bg: $("qr-bg").value,
      transparent: $("qr-transparent").checked
    };
  }

  function iconDataUrl(key, colour) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="' +
      colour + '"/><g transform="translate(5.4 5.4) scale(0.55)"><path fill="#ffffff" d="' + ICON[key] + '"/></g></svg>';
    return "data:image/svg+xml;base64," + btoa(svg);
  }

  function currentLogo() {
    if (logo) return logo;
    if (logoIcon) return iconDataUrl(logoIcon, $("qr-fg").value);
    return undefined;
  }

  // Drawing ----------------------------------------------------------------

  var encoder = new window.QRCodeStyling({ type: "svg", width: 60, height: 60, data: "x" });

  // Encode `data` and return { n, dark(row, col) }.
  function encode(data, ecc) {
    encoder.update({ data: utf8(data), qrOptions: { errorCorrectionLevel: ecc, mode: "Byte" } });
    var qr = encoder._qr;
    return { n: qr.getModuleCount(), dark: function (r, c) { return qr.isDark(r, c); } };
  }

  function num(v) { return +v.toFixed(3); }

  // Rectangle with its own radius per corner: [top-left, top-right, bottom-right, bottom-left].
  function shape(x, y, w, h, r) {
    var arc = function (rad, ex, ey) { return rad ? "A" + num(rad) + "," + num(rad) + " 0 0 1 " + num(ex) + "," + num(ey) : ""; };
    return "M" + num(x + r[0]) + "," + num(y) + "H" + num(x + w - r[1]) + arc(r[1], x + w, y + r[1]) +
      "V" + num(y + h - r[2]) + arc(r[2], x + w - r[2], y + h) +
      "H" + num(x + r[3]) + arc(r[3], x, y + h - r[3]) +
      "V" + num(y + r[0]) + arc(r[0], x + r[0], y) + "Z";
  }

  // All dots as one path. `on(r, c)` says whether a dot is drawn there.
  function dotsPath(rows, cols, on, style, x0, y0, m) {
    var d = [];
    var big = style === "extra-rounded" || style === "classy-rounded";
    var classy = style === "classy" || style === "classy-rounded";
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (!on(r, c)) continue;
        var t = on(r - 1, c), b = on(r + 1, c), l = on(r, c - 1), rt = on(r, c + 1);
        var around = t + b + l + rt;
        var k = [0, 0, 0, 0];
        if (style === "dots") k = [0.5, 0.5, 0.5, 0.5];
        else if (style !== "square") {
          // Round a corner only where both sides next to it are empty.
          var rad = big && around === 2 && (t !== b) ? 1 : 0.5;
          k = [!t && !l ? rad : 0, !t && !rt ? rad : 0, !b && !rt ? rad : 0, !b && !l ? rad : 0];
          if (classy) { k[1] = 0; k[3] = 0; }
        }
        d.push(shape(x0 + c * m, y0 + r * m, m, m, k.map(function (v) { return v * m; })));
      }
    }
    return d.join("");
  }

  // Corner styles, as radii in dots for the top-left corner of the code.
  var EYE_FRAME = {
    square: [0, 0, 0, 0], rounded: [1.2, 1.2, 1.2, 1.2], "extra-rounded": [2.4, 2.4, 2.4, 2.4],
    dot: [3.5, 3.5, 3.5, 3.5], classy: [3, 0, 3, 0], "classy-rounded": [3, 3, 0, 3]
  };
  var EYE_DOT = {
    square: [0, 0, 0, 0], rounded: [0.5, 0.5, 0.5, 0.5], "extra-rounded": [1, 1, 1, 1],
    dot: [1.5, 1.5, 1.5, 1.5], classy: [1.4, 0, 1.4, 0], "classy-rounded": [1.4, 1.4, 0, 1.4]
  };

  // One corner marker. The shapes are mirrored so all three face the middle.
  function eye(x, y, m, cs, cd, frameCol, dotCol, mirrorX, mirrorY) {
    var turn = function (k) {
      if (mirrorX) k = [k[1], k[0], k[3], k[2]];
      if (mirrorY) k = [k[3], k[2], k[1], k[0]];
      return k;
    };
    var outer = turn(EYE_FRAME[cs]), px = function (v) { return v * m; };
    var inner = outer.map(function (v) { return Math.max(v - 1, 0); });
    return '<path fill-rule="evenodd" fill="' + frameCol + '" d="' + shape(x, y, 7 * m, 7 * m, outer.map(px)) +
      shape(x + m, y + m, 5 * m, 5 * m, inner.map(px)) + '"/><path fill="' + dotCol + '" d="' +
      shape(x + 2 * m, y + 2 * m, 3 * m, 3 * m, turn(EYE_DOT[cd]).map(px)) + '"/>';
  }

  var uid = 0;

  // The whole code as SVG markup inside a square of side S at (x, y).
  // st: { dots, cs, cd, fg, eye, eyeDot, grad, fg2, angle, margin, logo, ratio, logoSize, clear }
  function drawCode(q, st, x, y, S) {
    var n = q.n, m = S / (n + 2 * st.margin);
    if (m >= 12) m = Math.floor(m);           // whole pixels keep square dots crisp
    var L = n * m, x0 = x + (S - L) / 2, y0 = y + (S - L) / 2;
    var out = "", fill = st.fg, lw = 0, lh = 0;

    if (st.logo) {
      var side = L * st.logoSize;
      lw = st.ratio >= 1 ? side : side * st.ratio;
      lh = st.ratio >= 1 ? side / st.ratio : side;
    }
    var on = function (r, c) {
      if (r < 0 || c < 0 || r >= n || c >= n) return false;
      if ((r < 7 && (c < 7 || c >= n - 7)) || (r >= n - 7 && c < 7)) return false;   // corners
      if (lw && st.clear && Math.abs((c + 0.5) * m - L / 2) < lw / 2 + m * 0.6 &&
        Math.abs((r + 0.5) * m - L / 2) < lh / 2 + m * 0.6) return false;             // behind the logo
      return q.dark(r, c);
    };

    if (st.grad) {
      var id = "qrg" + (++uid), cx = x0 + L / 2, cy = y0 + L / 2;
      var stops = '<stop offset="0" stop-color="' + st.fg + '"/><stop offset="1" stop-color="' + st.fg2 + '"/>';
      if (st.grad === "radial") {
        out += '<defs><radialGradient id="' + id + '" gradientUnits="userSpaceOnUse" cx="' + num(cx) + '" cy="' +
          num(cy) + '" r="' + num(L / 2) + '">' + stops + "</radialGradient></defs>";
      } else {
        var a = (st.angle || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
        var half = (Math.abs(ux) + Math.abs(uy)) * L / 2;
        out += '<defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + num(cx - ux * half) +
          '" y1="' + num(cy - uy * half) + '" x2="' + num(cx + ux * half) + '" y2="' + num(cy + uy * half) + '">' +
          stops + "</linearGradient></defs>";
      }
      fill = "url(#" + id + ")";
    }
    out += '<path fill="' + fill + '" d="' + dotsPath(n, n, on, st.dots, x0, y0, m) + '"/>';
    var far = (n - 7) * m;
    out += eye(x0, y0, m, st.cs, st.cd, st.eye, st.eyeDot, false, false) +
      eye(x0 + far, y0, m, st.cs, st.cd, st.eye, st.eyeDot, true, false) +
      eye(x0, y0 + far, m, st.cs, st.cd, st.eye, st.eyeDot, false, true);
    if (st.logo) {
      out += '<image href="' + st.logo + '" xlink:href="' + st.logo + '" x="' + num(x0 + (L - lw) / 2) + '" y="' +
        num(y0 + (L - lh) / 2) + '" width="' + num(lw) + '" height="' + num(lh) + '"/>';
    }
    return out;
  }

  function svgTag(w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + w +
      '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' + body + "</svg>";
  }

  function currentStyle() {
    var c = colours();
    return {
      dots: radio("qr-dots"), cs: radio("qr-cs"), cd: radio("qr-cd"),
      fg: c.fg, fg2: c.fg2, eye: c.eye, eyeDot: c.eyeDot,
      grad: c.grad ? $("qr-gradtype").value : null, angle: +$("qr-gradangle").value,
      margin: +$("qr-margin").value,
      logo: currentLogo(), ratio: logo ? logoRatio : 1,
      logoSize: $("qr-logosize").value / 100, clear: $("qr-hidedots").checked
    };
  }

  // Sizes for an image `size` px wide, frame included.
  function layout(size) {
    var frame = radio("qr-frame");
    var p = frame === "none" ? 0 : Math.round(size * 0.05 / 1.1);
    var S = size - 2 * p;
    var cap = frame === "top" || frame === "bottom" || frame === "pill" ? Math.round(S * 0.22) : 0;
    return { frame: frame, p: p, S: S, cap: cap, W: size, H: S + 2 * p + cap };
  }

  // Composition: frame + background + background image + QR ----------------

  function xmlEsc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[ch];
    });
  }

  function roundRect(x, y, w, h, r) {
    return "M" + (x + r) + "," + y + "H" + (x + w - r) + "A" + r + "," + r + " 0 0 1 " + (x + w) + "," + (y + r) +
      "V" + (y + h - r) + "A" + r + "," + r + " 0 0 1 " + (x + w - r) + "," + (y + h) +
      "H" + (x + r) + "A" + r + "," + r + " 0 0 1 " + x + "," + (y + h - r) +
      "V" + (y + r) + "A" + r + "," + r + " 0 0 1 " + (x + r) + "," + y + "Z";
  }

  function captionText(x, y, maxW, fontSize, colour) {
    var text = $("qr-ftext").value.trim();
    if (!text) return "";
    var est = text.length * fontSize * 0.68;
    var fit = est > maxW ? ' textLength="' + maxW.toFixed(1) + '" lengthAdjust="spacingAndGlyphs"' : "";
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" fill="' + colour +
      '" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="' +
      fontSize.toFixed(1) + '" letter-spacing="' + (fontSize * 0.06).toFixed(2) +
      '" text-anchor="middle" dominant-baseline="central"' + fit + ">" + xmlEsc(text) + "</text>";
  }

  // `solid` is for formats without transparency (JPG, PDF): a frame with
  // rounded corners would leave white corners there, so it runs to the edge.
  function compose(q, size, solid) {
    var box = layout(size);
    var frame = box.frame, S = box.S, p = box.p, cap = box.cap, W = box.W, H = box.H;
    var c = colours();
    var fcol = $("qr-fcolor").value, tcol = $("qr-ftcolor").value;
    var parts = [];

    var qx = p, qy = frame === "top" ? p + cap : p;
    var rounded = $("qr-fround").checked && (!solid || frame === "pill");
    var r = rounded ? S * 0.06 : 0, ri = $("qr-fround").checked ? S * 0.035 : 0;

    var sw = Math.max(2, S * 0.018);   // border thickness; the panel ends under its middle
    var panel = frame === "border" || frame === "pill" ? { x: sw / 2, y: sw / 2, w: W - sw, h: S + 2 * p - sw, r: Math.max(r - sw / 2, 0) }
      : frame === "none" ? { x: 0, y: 0, w: W, h: S, r: 0 }
      : { x: qx, y: qy, w: S, h: S, r: ri };

    parts.push('<defs><clipPath id="qrf-clip"><rect x="' + panel.x + '" y="' + panel.y + '" width="' + panel.w +
      '" height="' + panel.h + '" rx="' + panel.r + '"/></clipPath></defs>');

    if (frame === "top" || frame === "bottom") {
      parts.push('<path fill-rule="evenodd" fill="' + fcol + '" d="' + roundRect(0, 0, W, H, r) + " " +
        roundRect(qx, qy, S, S, ri) + '"/>');
      var bandY = frame === "bottom" ? p + S : 0;
      parts.push(captionText(W / 2, bandY + (p + cap) / 2, W - 2 * p, cap * 0.42, tcol));
    }
    if (!c.transparent) {
      parts.push('<rect x="' + panel.x + '" y="' + panel.y + '" width="' + panel.w + '" height="' + panel.h +
        '" rx="' + panel.r + '" fill="' + c.bg + '"/>');
    }
    if (bgImage) {
      parts.push('<image href="' + bgImage + '" xlink:href="' + bgImage + '" x="' + panel.x + '" y="' + panel.y +
        '" width="' + panel.w + '" height="' + panel.h + '" preserveAspectRatio="xMidYMid slice" opacity="' +
        ($("qr-bgstrength").value / 100) + '" clip-path="url(#qrf-clip)"/>');
    }
    if (frame === "border" || frame === "pill") {
      parts.push('<rect x="' + (sw / 2) + '" y="' + (sw / 2) + '" width="' + (W - sw) + '" height="' +
        (S + 2 * p - sw) + '" rx="' + Math.max(r - sw / 2, 0) + '" fill="none" stroke="' + fcol + '" stroke-width="' + sw + '"/>');
    }
    if (frame === "pill") {
      var ph = cap * 0.68, fs = ph * 0.48;
      var tw = Math.min(W, Math.max(S * 0.45, $("qr-ftext").value.trim().length * fs * 0.68 + ph));
      var py = S + 2 * p + (cap - ph) / 2;
      parts.push('<rect x="' + ((W - tw) / 2).toFixed(1) + '" y="' + py.toFixed(1) + '" width="' + tw.toFixed(1) +
        '" height="' + ph.toFixed(1) + '" rx="' + (ph / 2).toFixed(1) + '" fill="' + fcol + '"/>');
      parts.push(captionText(W / 2, py + ph / 2, tw - ph * 0.6, fs, tcol));
    }

    parts.push(drawCode(q, currentStyle(), qx, qy, S));
    return { svg: svgTag(W, H, parts.join("")), width: W, height: H };
  }

  function make(data, size, solid) {
    return new Promise(function (resolve) { resolve(compose(encode(data, $("qr-ecc").value), size, solid)); });
  }

  // Scannability ----------------------------------------------------------

  function scannability() {
    var c = colours();
    var bg = c.transparent ? "#ffffff" : c.bg;
    var fgs = [c.fg, c.eye, c.eyeDot];
    if (c.grad) fgs.push(c.fg2);
    var score = 100, notes = [];

    var worst = Math.min.apply(null, fgs.map(function (f) { return contrast(f, bg); }));
    var inverted = fgs.some(function (f) { return lum(f) > lum(bg); });
    if (inverted) { score -= 30; notes.push("Dots lighter than the background are not read by some scanners."); }
    if (worst < 2) score -= 60;
    else if (worst < 3) score -= 40;
    else if (worst < 4.5) score -= 20;
    else if (worst < 7) score -= 6;
    if (worst < 4.5 && !inverted) notes.push("Use darker dots or a lighter background for more contrast.");

    if (bgImage) {
      var st = +$("qr-bgstrength").value;
      if (st > 20) score -= (st - 20) * 0.6;
      if (st > 50) notes.push("Lower the background image strength.");
    }
    if (logo || logoIcon) {
      var ls = +$("qr-logosize").value;
      if (ls > 25) { score -= (ls - 25) * 5; notes.push("A smaller logo scans more reliably."); }
      if ($("qr-ecc").value !== "H" && $("qr-ecc").value !== "Q") score -= 25;
    }
    var m = +$("qr-margin").value;
    if (m === 0) { score -= 15; notes.push("Add a margin around the code."); }
    else if (m < 4) score -= 5;
    if (c.transparent) { score -= 8; notes.push("With a transparent background, place it on a light surface."); }

    score = Math.max(5, Math.min(100, Math.round(score)));
    var label = score >= 80 ? "Excellent" : score >= 60 ? "Good" : score >= 40 ? "Fair: test it first" : "Poor: hard to scan";
    var colour = score >= 80 ? "var(--green-bright)" : score >= 60 ? "#84b81a" : score >= 40 ? "var(--warn)" : "var(--bad)";
    $("qr-meter-fill").style.width = score + "%";
    $("qr-meter-fill").style.background = colour;
    $("qr-meter-label").textContent = label;
    $("qr-meter-label").style.color = colour;
    infoEl.textContent = notes.join(" ");
  }

  // Preview ---------------------------------------------------------------

  var img = document.createElement("img");
  img.alt = "";
  $("qr-preview").appendChild(img);
  var hintEl = document.createElement("p");
  hintEl.className = "qr-hint";
  $("qr-preview").appendChild(hintEl);

  // Small screens: a floating copy of the preview while the real one is out
  // of view; tapping it jumps to the download panel.
  var mini = document.createElement("button");
  mini.type = "button";
  mini.className = "qr-mini";
  mini.setAttribute("aria-label", "Show preview and download");
  var miniImg = document.createElement("img");
  miniImg.alt = "";
  var miniTxt = document.createElement("span");
  miniTxt.textContent = "Download";
  mini.appendChild(miniImg);
  mini.appendChild(miniTxt);
  document.body.appendChild(mini);
  mini.addEventListener("click", function () {
    $("qr-s4").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  if ("IntersectionObserver" in window) {
    var seen = { side: false, form: false };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { seen[en.target === form ? "form" : "side"] = en.isIntersecting; });
      mini.classList.toggle("is-on", seen.form && !seen.side);
    });
    io.observe($("qr-preview"));
    io.observe(form);
  }
  var previewUrl = null, current = null, token = 0;

  function fail(msg) {
    errEl.textContent = msg;
    $("qr-preview").style.opacity = "0.25";
    setDownloads(false);
  }

  function render() {
    var r = build();
    errEl.textContent = "";
    // Nothing to encode yet: preview the design on a faded sample, with a hint.
    var waiting = !!r.hint;
    hintEl.textContent = r.hint || "";
    $("qr-preview").classList.toggle("is-waiting", waiting);
    mini.classList.toggle("is-waiting", waiting);
    if (r.error) return fail(r.error);
    if (waiting) {
      current = null;
      setDownloads(false);
      r = { data: SAMPLE };
    }

    var bytes = new TextEncoder().encode(r.data).length;
    var cap = { L: 2953, M: 2331, Q: 1663, H: 1273 }[$("qr-ecc").value];
    if (bytes > cap) {
      return fail("Too much content for one QR code (" + bytes + " of " + cap +
        " bytes). Shorten it, lower the damage protection under Advanced, or link to a web page instead.");
    }

    var mine = ++token, made;
    try { made = make(r.data, 600); } catch (e) { return fail("Couldn't create the QR code: " + (e.message || e)); }
    made.then(function (out) {
      if (mine !== token) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(new Blob([out.svg], { type: "image/svg+xml" }));
      img.src = previewUrl;
      miniImg.src = previewUrl;
      $("qr-preview").style.opacity = "1";
      $("qr-preview").classList.toggle("is-transparent", $("qr-transparent").checked);
      $("qr-preview").setAttribute("aria-label", waiting ? "Design preview. " + hintEl.textContent
        : "QR code for: " + r.data.slice(0, 120));
      if (waiting) return;
      current = r.data;
      setDownloads(true);
    }, function (e) {
      if (mine === token) fail("Couldn't create the QR code: " + (e && e.message ? e.message : e));
    });
    scannability();
  }

  // Downloads -------------------------------------------------------------

  var webpOk = (function () {
    var c = document.createElement("canvas");
    c.width = c.height = 1;
    return c.toDataURL("image/webp").indexOf("data:image/webp") === 0;
  })();
  if (!webpOk) form.querySelector('[data-ext="webp"]').title = "Your browser can't create WebP files";

  function setDownloads(on) {
    Array.prototype.forEach.call(form.querySelectorAll("[data-ext]"), function (b) {
      b.disabled = !on || (b.getAttribute("data-ext") === "webp" && !webpOk);
    });
  }

  function save(blob, ext) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "qr-code-" + type() + "." + (ext === "jpeg" ? "jpg" : ext);
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function rasterise(out, mime) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(new Blob([out.svg], { type: "image/svg+xml" }));
      var im = new Image();
      im.onload = function () {
        var cv = document.createElement("canvas");
        cv.width = out.width;
        cv.height = out.height;
        var ctx = cv.getContext("2d");
        if (mime === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height); }
        ctx.drawImage(im, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { if (b) resolve(b); else reject(new Error("no image")); }, mime, 0.92);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("no image")); };
      im.src = url;
    });
  }

  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "/js/vendor/pdf-lib.min.js?v=" + ver;
      s.onload = resolve;
      s.onerror = function () { reject(new Error("the PDF library didn't load")); };
      document.head.appendChild(s);
    });
  }

  function toPdf(out) {
    return Promise.all([rasterise(out, "image/png"), loadPdfLib()]).then(function (res) {
      return res[0].arrayBuffer();
    }).then(function (buf) {
      var lib = window.PDFLib;
      return lib.PDFDocument.create().then(function (doc) {
        return doc.embedPng(buf).then(function (png) {
          // Sized for print at 300 DPI: 72 points per inch.
          var w = out.width * 72 / 300, h = out.height * 72 / 300;
          doc.addPage([w, h]).drawImage(png, { x: 0, y: 0, width: w, height: h });
          doc.setTitle("QR code");
          return doc.save();
        });
      });
    }).then(function (bytes) { return new Blob([bytes], { type: "application/pdf" }); });
  }

  function download(ext, btn) {
    if (!current) return;
    var label = btn.textContent;
    btn.textContent = "…";
    btn.disabled = true;
    var done = function () { btn.textContent = label; btn.disabled = false; };
    make(current, +$("qr-size").value, ext === "jpeg" || ext === "pdf").then(function (out) {
      if (ext === "svg") return new Blob([out.svg], { type: "image/svg+xml" });
      if (ext === "pdf") return toPdf(out);
      return rasterise(out, "image/" + ext);
    }).then(function (blob) { save(blob, ext); done(); }, function (e) {
      errEl.textContent = "Couldn't create the file" + (e && e.message ? " (" + e.message + ")" : "") + ". Try SVG instead.";
      done();
    });
  }

  // Thumbnails (templates and shape pickers) ------------------------------

  var SAMPLE = "https://sujangainju.com.np";

  function buildTemplates() {
    var grid = $("qr-templates");
    var sample = encode(SAMPLE, "L");
    TEMPLATES.forEach(function (t, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "tpl";
      b.setAttribute("aria-label", "Use the " + t.name + " style");
      var box = document.createElement("span");
      box.className = "tpl__img";
      var name = document.createElement("span");
      name.className = "tpl__name";
      name.textContent = t.name;
      b.appendChild(box);
      b.appendChild(name);
      grid.appendChild(b);
      var ink = t.eye || t.fg;
      box.innerHTML = svgTag(148, 148, '<rect width="148" height="148" fill="' + t.bg + '"/>' + drawCode(sample, {
        dots: t.dots, cs: t.cs, cd: t.cd, fg: t.fg, fg2: t.fg2, eye: ink, eyeDot: t.eyeDot || ink,
        grad: t.grad || null, angle: t.angle || 0, margin: 2
      }, 0, 0, 148));
      b.addEventListener("click", function () { applyTemplate(t); markTemplate(i); });
    });
  }

  function markTemplate(i) {
    Array.prototype.forEach.call(document.querySelectorAll(".tpl"), function (b, j) {
      b.classList.toggle("is-active", j === i);
      b.setAttribute("aria-pressed", j === i ? "true" : "false");
    });
  }

  function applyTemplate(t) {
    setRadio("qr-dots", t.dots);
    setRadio("qr-cs", t.cs);
    setRadio("qr-cd", t.cd);
    $("qr-fg").value = t.fg;
    $("qr-bg").value = t.bg;
    $("qr-transparent").checked = false;
    $("qr-fcolor").value = t.fg;              // keep any frame in step with the style
    $("qr-ftcolor").value = "#ffffff";
    $("qr-grad").checked = !!t.grad;
    if (t.grad) {
      $("qr-fg2").value = t.fg2;
      $("qr-gradtype").value = t.grad;
      $("qr-gradangle").value = t.angle || 45;
    }
    var same = !t.eye && !t.eyeDot;
    $("qr-eyesame").checked = same;
    if (!same) {
      $("qr-corner").value = t.eye || t.fg;
      $("qr-cornerdot").value = t.eyeDot || t.eye || t.fg;
    }
    syncUi();
    render();
  }

  function surprise() {
    var pickOne = function (a) { return a[Math.floor(Math.random() * a.length)]; };
    var h = Math.floor(Math.random() * 360);
    var t = {
      dots: pickOne(["square", "rounded", "extra-rounded", "dots", "classy", "classy-rounded"]),
      cs: pickOne(Object.keys(EYE_FRAME)),
      cd: pickOne(Object.keys(EYE_DOT)),
      // Dark, saturated colours keep the code scannable on a pale background.
      fg: hsl2hex(h, 55 + Math.random() * 30, 20 + Math.random() * 10),
      bg: Math.random() < 0.6 ? "#ffffff" : hsl2hex(h, 70, 96)
    };
    if (Math.random() < 0.5) {
      t.grad = Math.random() < 0.7 ? "linear" : "radial";
      t.fg2 = hsl2hex((h + 30 + Math.random() * 60) % 360, 60 + Math.random() * 25, 22 + Math.random() * 8);
      t.angle = 15 * Math.floor(Math.random() * 24);
    }
    if (Math.random() < 0.4) {
      t.eye = hsl2hex((h + 180) % 360, 60, 22);
      t.eyeDot = Math.random() < 0.5 ? t.eye : t.fg;
    }
    markTemplate(-1);
    applyTemplate(t);
  }

  // Each picker shows only the part it changes: a patch of dots or one corner.
  function buildShapeThumbs() {
    var patch = ["11011", "10001", "11100", "00101", "10111"];
    var on = function (r, c) { return !!patch[r] && patch[r].charAt(c) === "1"; };
    Array.prototype.forEach.call(form.querySelectorAll(".pick__box[data-thumb]"), function (box) {
      var parts = box.getAttribute("data-thumb").split(":"), group = parts[0], v = parts[1];
      var ink = "#0a192f", faint = "#c3ccdd", body;
      if (group === "qr-dots") body = '<path fill="' + ink + '" d="' + dotsPath(5, 5, on, v, 10, 10, 16) + '"/>';
      else if (group === "qr-cs") body = eye(8, 8, 12, v, "square", ink, faint, false, false);
      else body = eye(8, 8, 12, "square", v, faint, ink, false, false);
      box.innerHTML = svgTag(100, 100, body);
    });
  }

  // UI state ---------------------------------------------------------------

  function syncUi() {
    var t = type();
    Array.prototype.forEach.call(form.querySelectorAll(".qr-panel"), function (p) {
      p.hidden = p.getAttribute("data-type") !== t;
    });
    var f = radio("qr-frame");
    Array.prototype.forEach.call(form.querySelectorAll(".qr-frame-opts"), function (el) { el.hidden = f === "none"; });
    Array.prototype.forEach.call(form.querySelectorAll(".qr-caption-opt"), function (el) { el.hidden = f === "border"; });
    form.querySelector(".qr-grad-opts").hidden = !$("qr-grad").checked;
    form.querySelector(".qr-angle").hidden = $("qr-gradtype").value !== "linear";
    form.querySelector(".qr-eye-opts").hidden = $("qr-eyesame").checked;
    $("qr-wpass").disabled = $("qr-wsec").value === "nopass";
    $("qr-gradangle-val").textContent = $("qr-gradangle").value + "°";
    var dims = layout(+$("qr-size").value);
    $("qr-size-val").textContent = dims.W + " \u00d7 " + dims.H + " px";
    $("qr-logosize-val").textContent = $("qr-logosize").value + "%";
    $("qr-bgstrength-val").textContent = $("qr-bgstrength").value + "%";
    $("qr-logoclear").disabled = !logo && !logoIcon;
    $("qr-bgclear").disabled = !bgImage;
    Array.prototype.forEach.call(form.querySelectorAll(".logo-icon"), function (b) {
      var on = b.getAttribute("data-icon") === logoIcon;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  // Changes that only affect the download, not the preview.
  var NO_RENDER = { "qr-size": true };

  form.addEventListener("change", function (e) {
    if (e.target.id === "qr-ecc" && !logo && !logoIcon) userEcc = e.target.value;
    if (/^qr-(dots|cs|cd|fg|fg2|bg|grad|gradtype|gradangle|eyesame|corner|cornerdot|transparent)$/.test(e.target.id || e.target.name)) {
      markTemplate(-1);
    }
    syncUi();
    if (e.target.type !== "file" && !NO_RENDER[e.target.id]) render();
  });

  var timer;
  form.addEventListener("input", function (e) {
    syncUi();
    if (e.target.type === "file" || e.target.type === "radio" || e.target.type === "checkbox" || NO_RENDER[e.target.id]) return;
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  });

  // Tabs -------------------------------------------------------------------

  var tabs = Array.prototype.slice.call(form.querySelectorAll('.qr-tabs [role="tab"]'));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
    // On narrow screens the tabs scroll sideways: bring the chosen one into view.
    var bar = tab.parentNode;
    bar.scrollLeft = tab.offsetLeft - bar.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
    if (focus) tab.focus({ preventScroll: true });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { selectTab(t); });
    t.addEventListener("keydown", function (e) {
      var j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 :
        e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
      if (j === null) return;
      e.preventDefault();
      selectTab(tabs[(j + tabs.length) % tabs.length], true);
    });
  });

  // Colour swatches, logo icons, files -----------------------------------

  Array.prototype.forEach.call(form.querySelectorAll(".swatch-btn"), function (b) {
    b.addEventListener("click", function () {
      $("qr-fg").value = b.getAttribute("data-color");
      $("qr-grad").checked = false;
      markTemplate(-1);
      syncUi();
      render();
    });
  });

  Array.prototype.forEach.call(form.querySelectorAll(".logo-icon"), function (b) {
    var key = b.getAttribute("data-icon");
    b.querySelector("path").setAttribute("d", ICON[key]);
    b.addEventListener("click", function () {
      if (!logo && !logoIcon) userEcc = $("qr-ecc").value;
      logo = null;
      $("qr-logo").value = "";
      logoIcon = logoIcon === key ? null : key;
      $("qr-ecc").value = logoIcon ? "H" : userEcc;
      syncUi();
      render();
    });
  });

  function readImage(input, maxMb, onload) {
    var f = input.files && input.files[0];
    if (!f) return;
    if (f.size > maxMb * 1024 * 1024) {
      errEl.textContent = "Please choose an image under " + maxMb + " MB.";
      input.value = "";
      return;
    }
    var reader = new FileReader();
    reader.onload = function () { onload(reader.result); };
    reader.readAsDataURL(f);
  }

  $("qr-logo").addEventListener("change", function () {
    readImage(this, 2, function (url) {
      if (!logo && !logoIcon) userEcc = $("qr-ecc").value;
      var probe = new Image();
      var use = function (ratio) {
        logo = url;
        logoRatio = ratio;
        logoIcon = null;
        $("qr-ecc").value = "H";
        syncUi();
        render();
      };
      probe.onload = function () { use(probe.naturalWidth && probe.naturalHeight ? probe.naturalWidth / probe.naturalHeight : 1); };
      probe.onerror = function () { errEl.textContent = "That file couldn't be opened as an image."; $("qr-logo").value = ""; };
      probe.src = url;
    });
  });

  $("qr-logoclear").addEventListener("click", function () {
    logo = null;
    logoIcon = null;
    $("qr-logo").value = "";
    $("qr-ecc").value = userEcc;
    syncUi();
    render();
  });

  $("qr-bgimg").addEventListener("change", function () {
    readImage(this, 5, function (url) {
      bgImage = url;
      if ($("qr-ecc").value === "L" || $("qr-ecc").value === "M") $("qr-ecc").value = "Q";
      syncUi();
      render();
    });
  });

  $("qr-bgclear").addEventListener("click", function () {
    bgImage = null;
    $("qr-bgimg").value = "";
    syncUi();
    render();
  });

  $("qr-surprise").addEventListener("click", surprise);

  Array.prototype.forEach.call(form.querySelectorAll("[data-ext]"), function (b) {
    b.addEventListener("click", function () { download(b.getAttribute("data-ext"), b); });
  });

  buildTemplates();
  markTemplate(1);
  buildShapeThumbs();
  syncUi();
  render();
})();
