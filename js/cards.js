/* Shared pieces for the card games (Call Break, Kitty).

   window.Cards gives:
   - a 52-card deck, a fair shuffle and card elements;
   - the seat setup ("Person" or "Bot" for each seat) and the names that
     go with it: people are "Player 1", "Player 2"…, bots "Bot 1"…;
   - seat positions round an oval table, turned so that the person holding
     the device always sits at the bottom;
   - a cover to pass the device between people, so nobody sees another
     player's cards. */
(function () {
  "use strict";

  var SUITS = ["S", "H", "C", "D"];
  var SYMBOL = { S: "♠", H: "♥", C: "♣", D: "♦" };
  var SUIT_NAME = { S: "spades", H: "hearts", C: "clubs", D: "diamonds" };
  var RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" };

  function deck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 2; r <= 14; r++) d.push({ s: s, r: r }); });
    return d;
  }

  function random(n) {
    var buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  }

  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = random(i + 1), t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  }

  function rankText(r) { return RANK[r] || String(r); }
  function name(c) { return rankText(c.r) + SYMBOL[c.s]; }
  function longName(c) {
    var words = { 11: "jack", 12: "queen", 13: "king", 14: "ace" };
    return (words[c.r] || String(c.r)) + " of " + SUIT_NAME[c.s];
  }

  // A face-up card: <span> (or <button>) with the rank in two corners and the suit.
  function cardEl(c, tag) {
    var e = document.createElement(tag || "span");
    e.className = "card" + (c.s === "H" || c.s === "D" ? " is-red" : "");
    e.innerHTML = '<span class="card__corner"><b></b><i></i></span><span class="card__suit"></span>';
    e.querySelector("b").textContent = rankText(c.r);
    e.querySelector("i").textContent = SYMBOL[c.s];
    e.querySelector(".card__suit").textContent = SYMBOL[c.s];
    e.setAttribute("aria-label", longName(c));
    if (tag === "button") e.type = "button";
    return e;
  }

  function backEl() {
    var e = document.createElement("span");
    e.className = "card card--back";
    e.setAttribute("aria-hidden", "true");
    return e;
  }

  /* --- Seats ------------------------------------------------------------------- */

  // types: ["human", "cpu", …] → ["Player 1", "Bot 1", …]
  function names(types) {
    var p = 0, c = 0;
    return types.map(function (t) { return t === "human" ? "Player " + (++p) : "Bot " + (++c); });
  }

  // Seat setup inside `box` (a .g-seats grid): a tile per seat with Person / Bot
  // (and Empty when the game allows fewer players). opts: { min, max,
  // start: ["human","cpu",…], storageKey, onChange(types) }.
  function setup(box, opts) {
    var max = opts.max, min = opts.min || max;
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(opts.storageKey) || "null"); } catch (e) { saved = null; }
    var types = Array.isArray(saved) && saved.length === max ? saved : opts.start.slice();
    box.textContent = "";
    box.classList.add("g-seats");
    var rows = [];
    for (var i = 0; i < max; i++) (function (i) {
      var row = document.createElement("div");
      row.className = "g-seat";
      var who = document.createElement("div");
      who.className = "g-seat__who";
      who.innerHTML = "<span class=\"g-seat__av\"></span><strong></strong><small></small>";
      who.lastChild.textContent = "Seat " + (i + 1);
      row.appendChild(who);
      var group = document.createElement("div");
      group.className = "g-choices g-choices--sm";
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", "Seat " + (i + 1));
      var choices = [["human", "Person"], ["cpu", "Bot"]];
      if (i >= min) choices.push(["off", "Empty"]);
      choices.forEach(function (ch) {
        var l = document.createElement("label");
        l.className = "g-choice";
        l.innerHTML = '<input type="radio"><span></span>';
        var input = l.firstChild;
        input.name = (opts.storageKey || "seats") + "-" + i;
        input.value = ch[0];
        input.checked = types[i] === ch[0];
        l.lastChild.textContent = ch[1];
        input.addEventListener("change", function () {
          types[i] = ch[0];
          // Seats fill from the front: an empty seat cannot come before a taken one.
          for (var k = 0; k < max; k++) {
            if (k > i && types[i] === "off" && types[k] !== "off") types[k] = "off";
            if (k < i && types[i] !== "off" && types[k] === "off") types[k] = "cpu";
          }
          sync();
        });
        group.appendChild(l);
      });
      row.appendChild(group);
      box.appendChild(row);
      rows.push(row);
    })(i);

    function sync() {
      var on = types.filter(function (t) { return t !== "off"; });
      var nms = names(on), k = 0;
      rows.forEach(function (row, i) {
        Array.prototype.forEach.call(row.querySelectorAll("input"), function (inp) { inp.checked = inp.value === types[i]; });
        var av = row.querySelector(".g-seat__av"), nm = row.querySelector(".g-seat__who strong");
        av.textContent = "";
        if (types[i] !== "off") { av.appendChild(avatar(types[i], i)); nm.textContent = nms[k++]; }
        else nm.textContent = "Nobody";
        row.classList.toggle("is-off", types[i] === "off");
      });
      try { localStorage.setItem(opts.storageKey, JSON.stringify(types)); } catch (e) { /* private mode */ }
      if (opts.onChange) opts.onChange(on);
    }
    sync();
    return { types: function () { return types.filter(function (t) { return t !== "off"; }); } };
  }

  // Where seat i of n sits round the table, as percentages, with `viewer` at the
  // bottom. Play goes anticlockwise (bottom, right, top, left), as in Nepal.
  function place(i, n, viewer, radius) {
    var k = (i - viewer + n) % n;
    var a = (90 - k * 360 / n) * Math.PI / 180;
    var rx = radius ? radius[0] : 42, ry = radius ? radius[1] : 40;
    return { x: 50 + rx * Math.cos(a), y: 50 + ry * Math.sin(a), k: k };
  }

  // Puts a seat label at its place; seats near the left or right edge are held
  // against that edge, so a long name never runs off the table.
  function seatAt(el, pos) {
    el.style.top = pos.y + "%";
    if (pos.x > 75) { el.style.left = "auto"; el.style.right = "8px"; el.style.transform = "translateY(-50%)"; }
    else if (pos.x < 25) { el.style.left = "8px"; el.style.transform = "translateY(-50%)"; }
    else el.style.left = pos.x + "%";
  }

  // Small screens: cards go right under each player's name instead of in the middle.
  function narrow(table) { return table.clientWidth < 520; }

  // Puts `el` (a played card or a hand) just under a seat label, in percentages.
  function under(table, seat, el) {
    var t = table.getBoundingClientRect(), r = seat.getBoundingClientRect();
    el.style.left = ((r.left + r.width / 2 - t.left) / t.width * 100).toFixed(2) + "%";
    el.style.top = ((r.bottom - t.top + 4) / t.height * 100).toFixed(2) + "%";
    el.style.transform = "translate(-50%, 0)";
    el.classList.add("is-under");
  }

  // Card movement on the table (positions are percentages of the table).
  function fly(el, from, ms) {
    if (!el.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var tilt = (Math.random() * 16 - 8).toFixed(1);
    var end = el.style.transform || "translate(-50%, -50%)";
    el.animate([
      { left: from.x + "%", top: from.y + "%", opacity: 0.4, transform: end + " scale(0.7) rotate(" + tilt * 3 + "deg)" },
      { left: el.style.left, top: el.style.top, opacity: 1, transform: end + " rotate(" + tilt / 4 + "deg)" }
    ], { duration: ms || 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }

  function gather(els, to, done) {
    var ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
    if (ms) els.forEach(function (el) {
      if (el.animate) el.animate([{}, { left: to.x + "%", top: to.y + "%", opacity: 0, transform: "translate(-50%, -50%) scale(0.55)" }],
        { duration: ms, easing: "cubic-bezier(0.55, 0, 0.7, 0.4)", fill: "forwards" });
    });
    setTimeout(done, ms);
  }

  // Small round avatars: a person for players, a robot for computers.
  var AVATAR = {
    human: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/>',
    cpu: '<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 8V5M10 4.5h4"/><circle cx="9.3" cy="13" r="1.2"/><circle cx="14.7" cy="13" r="1.2"/><path d="M3 12v3M21 12v3"/>'
  };
  var COLORS = ["#4fc3f7", "#ff8a65", "#ba68c8", "#ffd54f", "#81c784", "#f06292"];

  function avatar(type, seat) {
    var e = document.createElement("span");
    e.className = "avatar";
    e.style.setProperty("--av", COLORS[seat % COLORS.length]);
    e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (AVATAR[type] || AVATAR.cpu) + "</svg>";
    return e;
  }

  // A seat label: avatar, name and a short badge (e.g. "1/3" tricks won of the call).
  function seatEl(name, type, seat, badge, title) {
    var el = document.createElement("div");
    el.className = "ct-seat";
    el.appendChild(avatar(type, seat));
    var txt = document.createElement("span");
    txt.className = "ct-seat__text";
    txt.innerHTML = "<strong></strong><span class=\"ct-seat__badge\"></span>";
    txt.firstChild.textContent = name;
    txt.lastChild.textContent = badge || "";
    txt.lastChild.hidden = !badge;
    el.appendChild(txt);
    if (title) el.title = title;
    return el;
  }

  function sfx(name) { if (window.Sfx) window.Sfx.play(name); }
  function result(kind, el) {
    if (window.Sfx && window.Sfx.result) window.Sfx.result(kind, el);
    else sfx(kind === "draw" ? "home" : kind);
  }

  /* --- Passing the device ------------------------------------------------------- */

  // Covers `host` until the named person taps to see their cards.
  function pass(host, who, note, done) {
    var cover = document.createElement("div");
    cover.className = "pass";
    cover.innerHTML = '<div class="pass__box"><p class="pass__title"></p><p class="pass__note"></p>' +
      '<button type="button" class="btn">Show my cards</button></div>';
    cover.querySelector(".pass__title").textContent = "Pass the device to " + who;
    cover.querySelector(".pass__note").textContent = note || "Other players, please look away.";
    cover.querySelector("button").textContent = "I am " + who + ": show my cards";
    sfx("notify");
    if (window.Sfx && window.Sfx.buzz) window.Sfx.buzz([60, 40, 60]);
    cover.querySelector("button").addEventListener("click", function () {
      sfx("open");
      cover.remove();
      done();
    });
    host.appendChild(cover);
    cover.querySelector("button").focus({ preventScroll: true });
  }

  /* --- Full screen and sideways play on phones -------------------------------------
     A button with data-fullscreen inside a .ct-game makes the game fill the screen
     and, where the browser allows it (Android), turns it sideways. iPhones cannot
     do either from a web page, so the game fills the window instead and a hint
     asks to turn the phone. */

  /* --- Dragging cards ---------------------------------------------------------------
     dragSort(row, { onMove(from, to), onDrop(index, target) }): cards in `row`
     can be dragged to a new place in the row (onMove), or dropped on any element
     marked data-drop (onDrop, e.g. the three hands in Kitty). A tap that does not
     move stays a normal click. Works with a mouse, a finger or a pen. */

  var drag = null;          // the card being dragged, if any

  function rowCards(row) {
    return Array.prototype.filter.call(row.children, function (c) { return c.classList.contains("card") && !c.classList.contains("card--empty"); });
  }

  function dragSort(row, opts) {
    row._dragOpts = opts;
    if (row.dataset.dragSort) return;
    row.dataset.dragSort = "1";
    // No long-press menu on cards (phones), so a held finger can drag.
    row.addEventListener("contextmenu", function (e) { if (e.target.closest(".card")) e.preventDefault(); });
    row.addEventListener("pointerdown", function (e) {
      var el = e.target.closest(".card");
      if (!el || el.parentNode !== row || e.button > 0 || el.classList.contains("card--back")) return;
      drag = { row: row, el: el, x: e.clientX, y: e.clientY, from: rowCards(row).indexOf(el), on: false, id: e.pointerId };
    });
  }

  window.addEventListener("pointermove", function (e) {
    var d = drag;
    if (!d || e.pointerId !== d.id) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      var min = e.pointerType === "mouse" ? 6 : 9;
      if (Math.abs(dx) < min && Math.abs(dy) < min) return;
      d.on = true;
      var r = d.el.getBoundingClientRect();
      d.gx = d.x - r.left;
      d.gy = d.y - r.top;
      d.el.classList.add("is-dragging");
      document.documentElement.classList.add("ct-dragging");
      try { d.el.setPointerCapture(d.id); } catch (err) { /* fine */ }
      sfx("pick");
    }
    e.preventDefault();
    // Move the card in its row when it passes the middle of a neighbour.
    var list = rowCards(d.row), i = list.indexOf(d.el), prev = list[i - 1], next = list[i + 1];
    if (prev && e.clientX < prev.getBoundingClientRect().left + prev.offsetWidth / 2) d.row.insertBefore(d.el, prev);
    else if (next && e.clientX > next.getBoundingClientRect().left + next.offsetWidth / 2) d.row.insertBefore(next, d.el);
    // Keep the card under the pointer.
    d.el.style.transform = "none";
    var home = d.el.getBoundingClientRect();
    d.el.style.transform = "translate(" + (e.clientX - d.gx - home.left) + "px, " + (e.clientY - d.gy - home.top) + "px) rotate(4deg) scale(1.06)";
    // Light up a drop target under the pointer.
    d.el.style.pointerEvents = "none";
    var under = document.elementFromPoint(e.clientX, e.clientY);
    d.el.style.pointerEvents = "";
    var target = under && under.closest("[data-drop]");
    if (target && (target === d.row || target.contains(d.row))) target = null;
    if (d.target !== target) {
      if (d.target) d.target.classList.remove("is-drop");
      if (target) target.classList.add("is-drop");
      d.target = target;
    }
  }, { passive: false });

  function endDrag(e) {
    var d = drag;
    if (!d || (e && e.pointerId !== d.id)) return;
    drag = null;
    if (!d.on) return;
    d.el.classList.remove("is-dragging");
    d.el.style.transform = "";
    document.documentElement.classList.remove("ct-dragging");
    if (d.target) d.target.classList.remove("is-drop");
    // The click that follows a drag is not a tap.
    var stop = function (ev) { ev.stopImmediatePropagation(); ev.preventDefault(); };
    document.addEventListener("click", stop, true);
    setTimeout(function () { document.removeEventListener("click", stop, true); }, 60);
    var o = d.row._dragOpts || {};
    if (d.target && o.onDrop) { sfx("card"); o.onDrop(d.from, d.target); return; }
    var to = rowCards(d.row).indexOf(d.el);
    if (to !== d.from && o.onMove) { sfx("place"); o.onMove(d.from, to); }
  }
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  // Move one item of an array (for onMove).
  function move(list, from, to) {
    var x = list.splice(from, 1)[0];
    list.splice(to, 0, x);
    return list;
  }

  // Overlap the cards of a hand so they fit on one row.
  function fit(hand) {
    var first = hand.querySelector(".card"), count = hand.querySelectorAll(".card").length;
    if (!first || count < 2) { hand.style.removeProperty("--ov"); return; }
    var w = first.offsetWidth, room = hand.clientWidth - 12, gap = 6;
    hand.style.setProperty("--ov", Math.min(gap, Math.floor((room - count * w) / (count - 1))) + "px");
  }
  window.addEventListener("resize", function () {
    Array.prototype.forEach.call(document.querySelectorAll(".ct-hand"), fit);
  });

  function enter(game) { if (window.Sfx && window.Sfx.fullscreen) window.Sfx.fullscreen(game, true); }

  // "Turn your phone sideways": shown above the table on phones held upright.
  function hint() {
    Array.prototype.forEach.call(document.querySelectorAll(".ct-game"), function (game) {
      if (game.querySelector(".ct-rotate")) return;
      var tip = document.createElement("div");
      tip.className = "ct-rotate";
      tip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 14a9 9 0 0 0 6 6M21 10a9 9 0 0 0-6-6"/></svg>' +
        '<span>Turn sideways for a bigger table</span>' +
        '<button type="button" class="btn btn--sm">Full screen</button>' +
        '<button type="button" class="ct-rotate__close" aria-label="Hide this tip">×</button>';
      tip.querySelector(".btn").addEventListener("click", function () { enter(game); });
      tip.querySelector(".ct-rotate__close").addEventListener("click", function () {
        try { sessionStorage.setItem("ct-rotate", "off"); } catch (e) { /* private mode */ }
        tip.remove();
      });
      var bar = game.querySelector(".ct-bar");
      if (bar) bar.parentNode.insertBefore(tip, bar.nextSibling);
    });
  }
  var hidden = false;
  try { hidden = sessionStorage.getItem("ct-rotate") === "off"; } catch (e) { hidden = false; }
  if (!hidden) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hint);
    else hint();
  }

  /* --- Leaving a game (js/game-stage.js) -------------------------------------------
     leave(game): removes a "pass the device" cover and stops turn reminders. */

  function leave(game) {
    Array.prototype.forEach.call(game.querySelectorAll(".pass"), function (c) { c.remove(); });
    if (window.Sfx && window.Sfx.endTurn) window.Sfx.endTurn();
  }

  window.Cards = {
    SUITS: SUITS, SYMBOL: SYMBOL, RANK: RANK, deck: deck, shuffle: shuffle, random: random,
    name: name, longName: longName, rankText: rankText, cardEl: cardEl, backEl: backEl,
    names: names, setup: setup, place: place, seatAt: seatAt, fit: fit, dragSort: dragSort, move: move, narrow: narrow, under: under, avatar: avatar, seatEl: seatEl, sfx: sfx, result: result, fly: fly, gather: gather, pass: pass,
    leave: leave
  };
})();
