/* Pinch to zoom for the PDF viewer and the PDF editor.

   Two fingers zoom around the point between them, and moving them moves the
   page. On a computer, pinching a trackpad or Ctrl + scroll does the same.
   While the fingers move, the page is only stretched with CSS; when they lift,
   the tool draws itself again at the new zoom and the page is scrolled so the
   point under the fingers stays where it was.

   PinchZoom(area, {
     zoom: function () { return current zoom },
     zoomTo: function (z) { draw at zoom z; may return a promise },
     min: 1, max: 5,
     live: element stretched while pinching,
     content: function (x, y) { element measured to keep the point in place },
     scrollBy: function (dx, dy) { scroll the page by this much },
     doubleTap: true to zoom in and out with a double tap
   });                                                                       */
(function () {
  "use strict";

  window.PinchZoom = function (area, o) {
    var min = o.min || 1, max = o.max || 5;
    var g = null;        // the gesture in progress
    var busy = false;    // drawing after the last gesture

    function clamp(k) {
      var z = o.zoom();
      return Math.max(min / z, Math.min(max / z, k));
    }

    function begin(x, y) {
      var c = o.content(x, y), live = o.live();
      if (!c || !live) return null;
      var r = c.getBoundingClientRect(), lr = live.getBoundingClientRect();
      live.style.transformOrigin = (x - lr.left) + "px " + (y - lr.top) + "px";
      live.style.willChange = "transform";
      return { x: x, y: y, cx: x, cy: y, k: 1, fx: (x - r.left) / r.width, fy: (y - r.top) / r.height,
        content: c, live: live };
    }

    function show() {
      g.live.style.transform = "translate(" + (g.cx - g.x) + "px," + (g.cy - g.y) + "px) scale(" + g.k + ")";
    }

    function finish() {
      var s = g;
      g = null;
      if (!s) return;
      var done = function () {
        s.live.style.transform = "";
        s.live.style.transformOrigin = "";
        s.live.style.willChange = "";
        // Keep the point that was under the fingers under them.
        var c = s.content.isConnected ? s.content : o.content(s.cx, s.cy);
        if (c) {
          var r = c.getBoundingClientRect();
          o.scrollBy(r.left + s.fx * r.width - s.cx, r.top + s.fy * r.height - s.cy);
        }
        busy = false;
      };
      if (Math.abs(s.k - 1) < 0.02) {
        // Only moved, not zoomed: move the page by the same amount.
        s.live.style.transform = "";
        o.scrollBy(s.x - s.cx, s.y - s.cy);
        s.live.style.transformOrigin = s.live.style.willChange = "";
        return;
      }
      busy = true;
      var p = o.zoomTo(o.zoom() * s.k);
      if (p && p.then) p.then(done, done); else done();
    }

    function mid(t) {
      return [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
    }
    function gap(t) {
      return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    }

    // Fingers --------------------------------------------------------------

    var startGap = 0, lastTap = null;
    area.addEventListener("touchstart", function (e) {
      if (e.touches.length === 2 && !busy) {
        var m = mid(e.touches);
        g = begin(m[0], m[1]);
        startGap = gap(e.touches);
      } else if (e.touches.length > 2 && g) {
        finish();
      }
    }, { passive: true });

    area.addEventListener("touchmove", function (e) {
      if (!g || e.touches.length !== 2) return;
      e.preventDefault();      // stop the browser zooming the whole site instead
      var m = mid(e.touches);
      g.cx = m[0];
      g.cy = m[1];
      g.k = clamp(gap(e.touches) / startGap);
      show();
    }, { passive: false });

    area.addEventListener("touchend", function (e) {
      if (g && e.touches.length < 2) { finish(); lastTap = null; return; }
      if (!o.doubleTap || e.touches.length || e.changedTouches.length !== 1 || busy) return;
      var t = e.changedTouches[0], now = Date.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
        lastTap = null;
        e.preventDefault();
        g = begin(t.clientX, t.clientY);
        if (g) { g.k = clamp(o.zoom() > 1.2 ? min / o.zoom() : 2.5 / o.zoom()); finish(); }
      } else {
        lastTap = { t: now, x: t.clientX, y: t.clientY };
      }
    });
    area.addEventListener("touchcancel", function () { if (g) finish(); });

    // Trackpad pinch and Ctrl + scroll on a computer ---------------------------

    var wheelTimer = null;
    area.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (busy) return;
      if (!g) g = begin(e.clientX, e.clientY);
      if (!g) return;
      g.k = clamp(g.k * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)));
      show();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(finish, 160);
    }, { passive: false });
  };
})();
