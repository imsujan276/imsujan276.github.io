/* Start and exit for every game: the setup first, the game screen only after Start.

   Markup, inside the game's form:
     data-stage-part="setup"   shown before the game starts (choices, results, Start)
     data-stage-part="play"    the board, shown only once the game has started
     data-stage-bar            inside the play part, shown only once the game has started
                               (the status line and its buttons)
     data-stage-start          the Start button (in the setup)
     data-stage-exit           the "End game" button (in the game's bar); add
                               data-leave-online and the text "Leave game" in an online room

   JavaScript, in the game's own file:
     var stage = GameStage.init(form, {
       start: function () { ... },  // Start pressed: begin a new game with the chosen settings
       exit: function () { ... },   // Exit confirmed: stop timers, the computer and sounds
       busy: function () { return true; }, // a game is under way, so ask before leaving
       preview: function () { ... } // reset to the starting position while the setup shows
     });
     stage.play();   // show the game screen without pressing Start (an online room is ready)
     stage.setup();  // back to the setup without asking (the online room closed)
     stage.playing() // true while the game screen is shown

   Only the choices that change how the game is played are hidden while playing;
   the page heading and navigation stay. The game screen is scrolled into view. */
(function () {
  "use strict";

  function sfx(name) { if (window.Sfx) window.Sfx.play(name); }

  function parts(root, name) {
    return Array.prototype.slice.call(root.querySelectorAll('[data-stage-part="' + name + '"]'));
  }

  // The site header can be hidden while scrolling down and come back when the page
  // scrolls up, so always leave room for its full height.
  function inView(el) {
    var nav = document.querySelector(".nav");
    var top = (nav ? nav.offsetHeight : 62) + 12;
    var y = el.getBoundingClientRect().top + window.pageYOffset - top;
    window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
  }

  function leaveFullscreen(root) {
    var max = root.querySelector(".fx-max") || (root.classList.contains("fx-max") ? root : null);
    if (!max) return;
    var b = max.querySelector("[data-fullscreen]");
    if (b) b.click();
  }

  function init(root, opts) {
    opts = opts || {};
    var state = "setup", askBox = null;

    function show(name) {
      state = name;
      root.dataset.stage = name;
      document.documentElement.classList.toggle("g-playing", name === "play");
      var on = name === "play";
      parts(root, "setup").forEach(function (el) { el.hidden = on; });
      parts(root, "play").forEach(function (el) { el.hidden = !on; });
      Array.prototype.forEach.call(root.querySelectorAll("[data-stage-bar]"), function (el) { el.hidden = !on; });
      closeAsk();
      window.dispatchEvent(new Event("resize"));
    }

    function closeAsk() {
      if (askBox) { askBox.remove(); askBox = null; }
    }

    function play() {
      show("play");
      var first = parts(root, "play")[0] || root;
      inView(first);
    }

    function setup() {
      leaveFullscreen(root);
      show("setup");
      if (opts.preview) opts.preview();
      inView(root);
    }

    function start() {
      if (opts.start) opts.start();
      play();
    }

    function exit() {
      closeAsk();
      if (opts.exit) opts.exit();
      setup();
    }

    // "End this game?", or with data-leave-online on the button (an online room)
    // "Leave this game?". opts.askText / opts.askYes can change the words.
    function ask(btn) {
      if (askBox) { closeAsk(); return; }
      var online = btn.hasAttribute("data-leave-online");
      var text = opts.askText || (online ? "Leave this game?" : "End this game?");
      var yes = opts.askYes || (online ? "Leave game" : "End game");
      askBox = document.createElement("div");
      askBox.className = "g-leave";
      askBox.setAttribute("role", "alertdialog");
      askBox.setAttribute("aria-label", text);
      askBox.innerHTML = '<span class="g-leave__text"></span>' +
        '<button type="button" class="btn btn--sm btn--ghost" data-leave="no">Keep playing</button>' +
        '<button type="button" class="btn btn--sm" data-leave="yes"></button>';
      askBox.firstChild.textContent = text;
      askBox.lastChild.textContent = yes;
      askBox.addEventListener("click", function (e) {
        var b = e.target.closest("[data-leave]");
        if (!b) return;
        if (b.dataset.leave === "yes") exit();
        else { closeAsk(); btn.focus(); }
      });
      // Inside the full-screen area when there is one, so it can be seen there too.
      var host = btn.closest("[data-stage-part='play']") || root;
      host.appendChild(askBox);
      askBox.querySelector('[data-leave="no"]').focus({ preventScroll: true });
    }

    root.addEventListener("click", function (e) {
      var s = e.target.closest("[data-stage-start]");
      if (s && root.contains(s)) { e.preventDefault(); sfx("toggle"); start(); return; }
      var x = e.target.closest("[data-stage-exit]");
      if (x && root.contains(x)) {
        e.preventDefault();
        sfx("toggle");
        if (opts.busy && opts.busy()) ask(x);
        else exit();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && askBox) closeAsk();
    });

    show("setup");
    if (opts.preview) opts.preview();
    return { play: play, setup: setup, playing: function () { return state === "play"; }, exit: exit };
  }

  window.GameStage = { init: init };
})();
