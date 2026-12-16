/* Shared pieces for the board games (Bagh-Chal, Tic-Tac-Toe, Snakes and Ladders).

   window.GameUI gives:
   - names(types): ["human", "cpu", "human"] -> ["Player 1", "Computer 1", "Player 2"];
   - avatar(type, seat, color): a small round SVG avatar, a person for players
     and a robot for computers;
   - player(info): a player label (avatar, short name and a small badge);
   - ask(after, text, yes, onYes, onNo): an inline "are you sure?" box;
   - results(box, opts): the session's finished games in a scrollable table,
     with a running tally of wins (and draws);
   - sfx(name): plays a sound from js/sfx.js when it is loaded;
   - result(kind, el): the end-of-game sound and effect ("win", "lose", "draw");
   - turn(el) / endTurn(): buzz (and later remind) when a person's turn starts;
   - turnChip(box): the label in `box` of the player whose turn it is;
   - clock(opts): the turn timers (Sfx.timer in js/sfx.js), with time-outs
     counted per seat and the "away" state after three in a row. */
(function () {
  "use strict";

  var COLORS = ["#4fc3f7", "#ff8a65", "#ba68c8", "#ffd54f"];
  var ICON = {
    human: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/>',
    cpu: '<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 8V5M10 4.5h4"/><circle cx="9.3" cy="13" r="1.2"/><circle cx="14.7" cy="13" r="1.2"/><path d="M3 12v3M21 12v3"/>'
  };

  function names(types) {
    var p = 0, c = 0;
    return types.map(function (t) { return t === "cpu" ? "Computer " + (++c) : "Player " + (++p); });
  }

  function avatar(type, seat, color) {
    var e = document.createElement("span");
    e.className = "gav";
    e.style.setProperty("--av", color || COLORS[(seat || 0) % COLORS.length]);
    e.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICON[type] || ICON.human) + "</svg>";
    return e;
  }

  // info: { name, type, seat, color, badge }
  function player(info) {
    var el = document.createElement("div");
    el.className = "g-player";
    el.appendChild(avatar(info.type, info.seat, info.color));
    var t = document.createElement("span");
    t.className = "g-player__text";
    t.innerHTML = "<strong></strong><span class=\"g-player__badge\"></span>";
    t.firstChild.textContent = info.name;
    t.lastChild.textContent = info.badge || "";
    el.appendChild(t);
    return el;
  }

  function sfx(name) { if (window.Sfx) window.Sfx.play(name); }

  // End of a game, from the people's side: "win", "lose" or "draw", with the
  // matching sound and effect on `el` (the board) when sfx.js offers them.
  function result(kind, el) {
    var S = window.Sfx;
    if (!S) return;
    if (typeof S.result === "function") S.result(kind, el);
    else S.play(kind === "draw" ? "trick" : kind);
  }

  // A person's turn starts: a short buzz on phones and reminders if they stay idle.
  // Not before the first tap on the page: browsers block vibration until then.
  function turn(el) {
    var S = window.Sfx, ua = navigator.userActivation;
    if (ua && !ua.hasBeenActive) return;
    if (S && S.turn) S.turn({ el: el });
  }
  function endTurn() { var S = window.Sfx; if (S && S.endTurn) S.endTurn(); }

  function reduced() { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; }

  // An inline question under `after`: "Start a new game?" [Yes] [Keep playing].
  function ask(after, text, yes, onYes, onNo) {
    var old = after.parentNode.querySelector(".g-ask");
    if (old) old.remove();
    var box = document.createElement("div");
    box.className = "g-ask";
    box.setAttribute("role", "group");
    box.innerHTML = '<p class="g-ask__text"></p><div class="g-ask__btns">' +
      '<button type="button" class="btn btn--sm"></button>' +
      '<button type="button" class="btn btn--sm btn--ghost">Keep playing</button></div>';
    box.querySelector("p").textContent = text;
    box.setAttribute("aria-label", text);
    var btns = box.querySelectorAll("button");
    btns[0].textContent = yes || "Yes, new game";
    function close(fn) { box.remove(); if (fn) fn(); }
    btns[0].addEventListener("click", function () { close(onYes); });
    btns[1].addEventListener("click", function () { close(onNo); });
    box.addEventListener("keydown", function (e) { if (e.key === "Escape") close(onNo); });
    after.parentNode.insertBefore(box, after.nextSibling);
    sfx("tap");
    btns[0].focus({ preventScroll: true });
    return box;
  }

  /* --- Results -------------------------------------------------------------------- */

  // opts: { key (sessionStorage), draws: true/false, col: "Moves" }
  function results(box, opts) {
    var list = [], current = [];
    try { list = JSON.parse(sessionStorage.getItem(opts.key) || "[]") || []; } catch (e) { list = []; }

    box.classList.add("g-results");
    box.innerHTML =
      '<div class="g-results__head"><p class="g-results__title">Results</p>' +
      '<button type="button" class="btn btn--sm btn--ghost g-results__clear">Clear</button></div>' +
      '<ul class="g-tally" aria-label="Wins so far"></ul>' +
      '<div class="g-results__scroll" tabindex="0" role="region" aria-label="Games played">' +
      '<table class="g-results__table"><thead><tr><th scope="col">Game</th><th scope="col">Winner</th>' +
      '<th scope="col" class="num"></th></tr></thead><tbody></tbody></table>' +
      '<p class="g-results__empty">No finished games yet.</p></div>';
    box.querySelector("th.num").textContent = opts.col || "Moves";
    var tally = box.querySelector(".g-tally"), body = box.querySelector("tbody");
    var empty = box.querySelector(".g-results__empty"), clear = box.querySelector(".g-results__clear");

    function save() { try { sessionStorage.setItem(opts.key, JSON.stringify(list)); } catch (e) { /* private mode */ } }

    function render() {
      // Tally: today's players first, then anyone else who has won this session.
      var people = current.slice(), seen = {};
      people.forEach(function (p) { seen[p.name] = true; });
      list.forEach(function (g) { if (g.winner && !seen[g.winner.name]) { seen[g.winner.name] = true; people.push(g.winner); } });
      tally.textContent = "";
      people.forEach(function (p) {
        var wins = list.filter(function (g) { return g.winner && g.winner.name === p.name; }).length;
        var li = document.createElement("li");
        li.appendChild(avatar(p.type, p.seat, p.color));
        li.appendChild(document.createTextNode(p.name));
        var b = document.createElement("b");
        b.textContent = wins;
        li.appendChild(b);
        li.setAttribute("aria-label", p.name + ": " + wins + (wins === 1 ? " win" : " wins"));
        tally.appendChild(li);
      });
      if (opts.draws) {
        var d = list.filter(function (g) { return !g.winner; }).length, li = document.createElement("li");
        li.className = "g-tally__draws";
        li.innerHTML = "Draws <b></b>";
        li.lastChild.textContent = d;
        tally.appendChild(li);
      }
      body.textContent = "";
      list.slice().reverse().forEach(function (g) {
        var tr = document.createElement("tr");
        tr.innerHTML = '<td class="num"></td><td></td><td class="num"></td>';
        tr.children[0].textContent = g.n;
        if (g.winner) {
          var w = document.createElement("span");
          w.className = "g-results__who";
          w.appendChild(avatar(g.winner.type, g.winner.seat, g.winner.color));
          w.appendChild(document.createTextNode(g.label || g.winner.name));
          tr.children[1].appendChild(w);
        } else tr.children[1].textContent = g.label || "Draw";
        tr.children[2].textContent = g.detail;
        body.appendChild(tr);
      });
      empty.hidden = list.length > 0;
      clear.disabled = !list.length;
    }

    clear.addEventListener("click", function () {
      list = [];
      save();
      render();
    });

    render();
    return {
      // Who is playing now, so they show in the tally even with no wins.
      players: function (ps) { current = ps.map(function (p) { return { name: p.name, type: p.type, seat: p.seat, color: p.color }; }); render(); },
      // winner: { name, type, seat, color } or null for a draw.
      add: function (winner, label, detail) {
        list.push({
          n: list.length ? list[list.length - 1].n + 1 : 1,
          winner: winner ? { name: winner.name, type: winner.type, seat: winner.seat, color: winner.color } : null,
          label: label, detail: String(detail)
        });
        if (list.length > 200) list.shift();
        save();
        render();
        body.parentNode.parentNode.scrollTop = 0;
      }
    };
  }

  /* --- Turn timers -----------------------------------------------------------------
     clock(opts) runs Sfx.timer for one game. opts: { host (the game's root, for the
     "is away" bar), box (where the player labels are), back(seat) (called when an
     away seat taps I'm back) }. It gives:
       person(seat, name, seconds, solo, onTimeout)  a person's turn, with a ring on
         their label. When time runs out, onTimeout(away) runs: away is true once the
         seat has timed out three times in a row (it then plays as a computer);
       cpu(seconds, onTimeout)  a computer's safety limit (no ring);
       acted(seat)  the person played themselves: their time-outs go back to 0;
       stop()  ends the running timer (a move made, the game over);
       attach()  after the labels are drawn again: moves the ring to the new label;
       isAway(seat), reset() (a new game: no time-outs, nobody away);
       picker(box)  the Turn timer setting; a change restarts the current turn.
     When the page is hidden the timer stops; the turn starts again, with its full
     time, when the page is seen again. */

  function turnChip(box) { return box ? box.querySelector(".is-turn") : null; }

  function clock(opts) {
    var T = function () { return window.Sfx && window.Sfx.timer; };
    var id = 0, ring = null, spec = null, strikes = {}, away = {}, bars = {};

    // The ring sits round the label's avatar, whatever its size.
    function fit(el) {
      if (!ring || !el) return;
      if (ring.parentNode !== el) {
        if (getComputedStyle(el).position === "static") el.style.position = "relative";
        el.appendChild(ring);
      }
      var av = el.querySelector(".gav, .avatar");
      if (av && av.offsetWidth) {
        el.style.setProperty("--fx-tw", av.offsetWidth + "px");
        ring.style.left = (av.offsetLeft - 5) + "px";
      }
    }

    function run(s) {
      var t = T();
      id++;
      ring = null;
      spec = s;
      if (!t) return;
      if (document.hidden) { t.stop(); return; }
      var my = id, el = s.cpu ? null : turnChip(opts.box);
      t.start({
        seconds: s.seconds, el: el, solo: s.solo, cpu: s.cpu,
        onTimeout: function () {
          if (my !== id) return;
          ring = null;
          spec = null;
          s.fire();
        }
      });
      var rings = el ? el.querySelectorAll(".fx-timer") : [];
      ring = rings.length ? rings[rings.length - 1] : null;
      fit(el);
    }

    function stop() {
      id++;
      ring = null;
      spec = null;
      if (T()) T().stop();
    }

    // Away bars stack up from the bottom when more than one seat is away.
    function restack() {
      Object.keys(bars).forEach(function (k, n) { if (bars[k].el) bars[k].el.style.bottom = (16 + n * 58) + "px"; });
    }

    function goAway(seat, name) {
      var t = T();
      away[seat] = true;
      if (!t || bars[seat]) return;
      var host = opts.host || document.body;
      var remove = t.away(host, name, function () {
        delete bars[seat];
        away[seat] = false;
        strikes[seat] = 0;
        restack();
        if (opts.back) opts.back(seat);
      });
      var all = host.querySelectorAll(".fx-away");
      bars[seat] = { remove: remove, el: all[all.length - 1] };
      restack();
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        id++;
        ring = null;
        if (T()) T().stop();
      } else if (spec) run(spec);
    });
    window.addEventListener("resize", function () { fit(turnChip(opts.box)); });

    return {
      person: function (seat, name, seconds, solo, onTimeout) {
        run({
          seconds: seconds, solo: solo, fire: function () {
            strikes[seat] = (strikes[seat] || 0) + 1;
            var gone = strikes[seat] >= 3;
            if (gone) goAway(seat, name);
            onTimeout(gone);
          }
        });
      },
      cpu: function (seconds, onTimeout) { run({ seconds: seconds, cpu: true, fire: onTimeout }); },
      acted: function (seat) { strikes[seat] = 0; },
      stop: stop,
      attach: function () { fit(turnChip(opts.box)); },
      isAway: function (seat) { return !!away[seat]; },
      reset: function () {
        stop();
        Object.keys(bars).forEach(function (k) { bars[k].remove(); });
        bars = {};
        strikes = {};
        away = {};
      },
      picker: function (box) {
        if (box && T()) T().picker(box, function () { if (spec) run(spec); });
      }
    };
  }

  window.GameUI = { COLORS: COLORS, names: names, avatar: avatar, player: player, ask: ask, results: results, sfx: sfx, result: result, turn: turn, endTurn: endTurn, reduced: reduced, turnChip: turnChip, clock: clock };
})();
