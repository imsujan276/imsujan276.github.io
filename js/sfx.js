/* Sound effects for the games, made with the Web Audio API (no sound files).

   window.Sfx.play(name) with name one of: tap, card, deal, flip, trick, win,
   lose, error, dice, move, capture, home, check, tick.
   Sound starts after the first tap on the page (browsers require that) and
   can be switched off with any button marked data-sfx-toggle; the choice is
   kept in localStorage ("sfx"). */
(function () {
  "use strict";

  var ctx = null, on = true;
  try { on = localStorage.getItem("sfx") !== "off"; } catch (e) { on = true; }

  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // One note: frequency (Hz, or [from, to] for a slide), start offset and length (s).
  function tone(a, freq, at, len, type, vol) {
    var o = a.createOscillator(), g = a.createGain(), t = a.currentTime + (at || 0);
    o.type = type || "sine";
    if (Array.isArray(freq)) {
      o.frequency.setValueAtTime(freq[0], t);
      o.frequency.exponentialRampToValueAtTime(freq[1], t + len);
    } else o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.18, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  // A short burst of filtered noise: card swishes, dice.
  function noise(a, at, len, freq, vol) {
    var n = Math.floor(a.sampleRate * len), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + (at || 0);
    src.buffer = buf;
    f.type = "bandpass";
    f.frequency.value = freq || 2500;
    f.Q.value = 0.8;
    g.gain.value = vol || 0.3;
    src.connect(f);
    f.connect(g);
    g.connect(a.destination);
    src.start(t);
  }

  var SOUNDS = {
    tap: function (a) { tone(a, 660, 0, 0.06, "triangle", 0.1); },
    tick: function (a) { tone(a, 1200, 0, 0.03, "square", 0.04); },
    card: function (a) { noise(a, 0, 0.09, 3200, 0.35); tone(a, 220, 0, 0.05, "triangle", 0.06); },
    flip: function (a) { noise(a, 0, 0.06, 4200, 0.25); },
    deal: function (a) { for (var i = 0; i < 6; i++) noise(a, i * 0.055, 0.06, 3000 + i * 150, 0.22); },
    trick: function (a) { tone(a, 523, 0, 0.1, "triangle", 0.12); tone(a, 784, 0.08, 0.16, "triangle", 0.12); },
    win: function (a) { [523, 659, 784, 1047].forEach(function (f, i) { tone(a, f, i * 0.11, 0.22, "triangle", 0.14); }); },
    lose: function (a) { [392, 330, 262].forEach(function (f, i) { tone(a, f, i * 0.14, 0.24, "sine", 0.13); }); },
    error: function (a) { tone(a, 180, 0, 0.12, "square", 0.06); tone(a, 140, 0.1, 0.14, "square", 0.06); },
    dice: function (a) { for (var i = 0; i < 5; i++) noise(a, i * 0.05 + Math.random() * 0.02, 0.045, 1800 + Math.random() * 1500, 0.3); },
    move: function (a) { tone(a, [300, 420], 0, 0.08, "sine", 0.12); },
    capture: function (a) { noise(a, 0, 0.12, 900, 0.4); tone(a, [500, 160], 0, 0.18, "sawtooth", 0.07); },
    home: function (a) { tone(a, 659, 0, 0.1, "triangle", 0.13); tone(a, 988, 0.09, 0.2, "triangle", 0.13); },
    check: function (a) { tone(a, 880, 0, 0.09, "square", 0.07); tone(a, 880, 0.13, 0.09, "square", 0.07); },

    // Interface
    toggle: function (a) { tone(a, 520, 0, 0.04, "triangle", 0.08); tone(a, 780, 0.04, 0.05, "triangle", 0.08); },
    open: function (a) { tone(a, [380, 620], 0, 0.12, "sine", 0.09); },
    start: function (a) { [392, 523, 659].forEach(function (f, i) { tone(a, f, i * 0.07, 0.12, "triangle", 0.11); }); },
    notify: function (a) { tone(a, 988, 0, 0.08, "sine", 0.1); tone(a, 1319, 0.1, 0.14, "sine", 0.09); },
    join: function (a) { tone(a, 587, 0, 0.08, "triangle", 0.1); tone(a, 880, 0.08, 0.14, "triangle", 0.1); },
    leave: function (a) { tone(a, 880, 0, 0.08, "triangle", 0.09); tone(a, 587, 0.08, 0.16, "triangle", 0.09); },
    // Turns and the timer
    turn: function (a) { tone(a, 740, 0, 0.07, "sine", 0.1); tone(a, 988, 0.07, 0.1, "sine", 0.08); },
    hurry: function (a) { tone(a, 1046, 0, 0.05, "square", 0.05); tone(a, 1046, 0.12, 0.05, "square", 0.05); },
    timeout: function (a) { tone(a, [440, 220], 0, 0.35, "sawtooth", 0.07); },
    away: function (a) { [659, 523, 392].forEach(function (f, i) { tone(a, f, i * 0.1, 0.12, "sine", 0.08); }); },
    back: function (a) { [392, 523, 659].forEach(function (f, i) { tone(a, f, i * 0.08, 0.1, "sine", 0.09); }); },
    // Cards
    shuffle: function (a) { for (var i = 0; i < 14; i++) noise(a, i * 0.035, 0.05, 2600 + (i % 4) * 400, 0.18); },
    pick: function (a) { noise(a, 0, 0.07, 2400, 0.28); tone(a, [260, 340], 0, 0.06, "triangle", 0.05); },
    discard: function (a) { noise(a, 0, 0.1, 1800, 0.32); tone(a, 180, 0.02, 0.06, "triangle", 0.06); },
    chips: function (a) { for (var i = 0; i < 4; i++) tone(a, 2200 + i * 260, i * 0.035, 0.04, "square", 0.035); },
    lost: function (a) { tone(a, [360, 300], 0, 0.14, "triangle", 0.08); },
    // Boards and tokens
    step: function (a) { tone(a, 1500 + Math.random() * 200, 0, 0.025, "triangle", 0.06); },
    enter: function (a) { tone(a, [330, 660], 0, 0.14, "triangle", 0.11); },
    finish: function (a) { [784, 988, 1175, 1568].forEach(function (f, i) { tone(a, f, i * 0.06, 0.1, "triangle", 0.1); }); },
    ladder: function (a) { [523, 587, 659, 784, 880, 1047].forEach(function (f, i) { tone(a, f, i * 0.05, 0.07, "triangle", 0.09); }); },
    snake: function (a) { tone(a, [900, 160], 0, 0.5, "sawtooth", 0.06); noise(a, 0, 0.4, 600, 0.12); },
    castle: function (a) { tone(a, [300, 420], 0, 0.07, "sine", 0.12); tone(a, [300, 420], 0.1, 0.07, "sine", 0.12); },
    promote: function (a) { [523, 784, 1047].forEach(function (f, i) { tone(a, f, i * 0.06, 0.14, "sine", 0.1); }); },
    place: function (a) { tone(a, [240, 330], 0, 0.06, "sine", 0.13); noise(a, 0, 0.04, 1200, 0.15); },
    // Shells, striker, balls
    shake: function (a) { for (var i = 0; i < 8; i++) noise(a, i * 0.04, 0.035, 3200 + Math.random() * 1200, 0.16); },
    throw: function (a) { for (var i = 0; i < 9; i++) noise(a, 0.05 + i * 0.045 + Math.random() * 0.02, 0.04, 1600 + Math.random() * 2000, 0.22); },
    strike: function (a) { noise(a, 0, 0.05, 2600, 0.5); tone(a, 520, 0, 0.04, "triangle", 0.12); },
    clack: function (a) { tone(a, 1900 + Math.random() * 300, 0, 0.03, "triangle", 0.11); noise(a, 0, 0.03, 4200, 0.18); },
    cushion: function (a) { tone(a, [180, 120], 0, 0.08, "sine", 0.12); },
    pocket: function (a) { tone(a, [420, 200], 0, 0.16, "sine", 0.13); noise(a, 0.05, 0.12, 700, 0.2); },
    foul: function (a) { tone(a, 220, 0, 0.12, "square", 0.07); tone(a, 220, 0.16, 0.18, "square", 0.07); },
    // Results
    draw: function (a) { tone(a, 523, 0, 0.18, "sine", 0.1); tone(a, 659, 0.12, 0.3, "sine", 0.09); },
    roundwin: function (a) { [659, 784, 1047].forEach(function (f, i) { tone(a, f, i * 0.08, 0.14, "triangle", 0.12); }); },
    roundlose: function (a) { tone(a, 440, 0, 0.14, "sine", 0.1); tone(a, 349, 0.12, 0.22, "sine", 0.1); }
  };

  function play(name) {
    if (!on || !SOUNDS[name]) return;
    var a = audio();
    if (!a) return;
    try { SOUNDS[name](a); } catch (e) { /* audio not available */ }
  }

  function sync() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-sfx-toggle]"), function (b) {
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.setAttribute("aria-label", on ? "Sound on. Turn sound off" : "Sound off. Turn sound on");
      b.title = on ? "Sound on" : "Sound off";
      b.textContent = on ? "🔊" : "🔇";
    });
  }

  function set(v) {
    on = !!v;
    try { localStorage.setItem("sfx", on ? "on" : "off"); } catch (e) { /* private mode */ }
    sync();
    if (on) play("tap");
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-sfx-toggle]");
    if (b) { e.preventDefault(); set(!on); }
  });
  // Unlock audio on the first touch, as phones require.
  ["pointerdown", "keydown"].forEach(function (ev) {
    document.addEventListener(ev, function unlock() {
      if (on) audio();
      document.removeEventListener(ev, unlock, true);
    }, true);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sync);
  else sync();

  /* --- Win, loss and draw effects ---------------------------------------------- */

  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Confetti over the whole page for about two seconds.
  function confetti() {
    if (calm) return;
    var cv = document.createElement("canvas");
    cv.className = "fx-confetti";
    cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    var dpr = Math.min(window.devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    var c = cv.getContext("2d");
    c.scale(dpr, dpr);
    var colors = ["#64ffda", "#ffd666", "#ff8a65", "#4fc3f7", "#ba68c8", "#81c784", "#ffffff"];
    var bits = [];
    for (var i = 0; i < 160; i++) {
      var left = i % 2 === 0;
      bits.push({
        x: left ? -10 : W + 10, y: H * (0.55 + Math.random() * 0.3),
        vx: (left ? 1 : -1) * (4 + Math.random() * 7), vy: -(9 + Math.random() * 9),
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        w: 6 + Math.random() * 6, h: 4 + Math.random() * 6, color: colors[i % colors.length]
      });
    }
    var start = performance.now();
    (function frame(t) {
      var age = t - start;
      c.clearRect(0, 0, W, H);
      c.globalAlpha = age > 1800 ? Math.max(0, 1 - (age - 1800) / 600) : 1;
      bits.forEach(function (b) {
        b.vy += 0.32;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.r += b.vr;
        c.save();
        c.translate(b.x, b.y);
        c.rotate(b.r);
        c.fillStyle = b.color;
        c.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.r * 2)));
        c.restore();
      });
      if (age < 2400) requestAnimationFrame(frame);
      else cv.remove();
    })(start);
  }

  // A short coloured wash over the page, and a class on `el` for its own effect.
  function wash(kind, el) {
    var d = document.createElement("div");
    d.className = "fx-wash fx-wash--" + kind;
    d.setAttribute("aria-hidden", "true");
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 1400);
    if (el && !calm) {
      el.classList.remove("fx-shake", "fx-glow", "fx-pop");
      void el.offsetWidth;
      var cls = kind === "lose" ? "fx-shake" : kind === "draw" ? "fx-glow" : "fx-pop";
      el.classList.add(cls);
      setTimeout(function () { el.classList.remove(cls); }, 1300);
    }
  }

  // The end of a game, seen by the person playing: "win", "lose" or "draw".
  function result(kind, el) {
    if (kind === "win") { play("win"); confetti(); wash("win", el); }
    else if (kind === "lose") { play("lose"); wash("lose", el); }
    else { play("draw"); wash("draw", el); }
  }

  // The styles for these effects, added once.
  (function () {
    var st = document.createElement("style");
    st.textContent =
      ".fx-confetti{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999}" +
      ".fx-wash{position:fixed;inset:0;pointer-events:none;z-index:9998;animation:fx-wash 1.4s ease-out forwards}" +
      ".fx-wash--win{background:radial-gradient(circle at 50% 45%,rgba(100,255,218,.22),transparent 65%)}" +
      ".fx-wash--lose{background:radial-gradient(circle at 50% 45%,transparent 35%,rgba(10,15,30,.55));-webkit-backdrop-filter:grayscale(.85);backdrop-filter:grayscale(.85)}" +
      ".fx-wash--draw{background:radial-gradient(circle at 50% 45%,rgba(255,214,102,.18),transparent 65%)}" +
      "@keyframes fx-wash{0%{opacity:0}20%{opacity:1}100%{opacity:0}}" +
      ".fx-shake{animation:fx-shake .5s ease-in-out}" +
      "@keyframes fx-shake{20%{transform:translateX(-8px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(3px)}}" +
      ".fx-pop{animation:fx-pop .6s cubic-bezier(.34,1.3,.64,1)}" +
      "@keyframes fx-pop{40%{transform:scale(1.03)}}" +
      ".fx-glow{animation:fx-glow 1.2s ease-in-out}" +
      "@keyframes fx-glow{50%{box-shadow:0 0 0 4px rgba(255,214,102,.55),0 0 40px rgba(255,214,102,.35)}}" +
      ".fx-nudge{animation:fx-nudge 1.5s ease-in-out}" +
      "@keyframes fx-nudge{15%,45%,75%{box-shadow:0 0 0 4px rgba(255,214,102,.7)}30%,60%{box-shadow:0 0 0 0 rgba(255,214,102,0)}}" +
      "[data-vibrate-toggle].is-off{opacity:.5}" +
      "html.ct-locked,html.ct-locked body{overflow:hidden}" +
      "form.tool.fx-max,form.tool:fullscreen{position:fixed;inset:0;z-index:1000;width:auto;max-width:none;margin:0;border-radius:0;overflow:auto;-webkit-overflow-scrolling:touch;" +
      "padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:var(--navy)}" +
      "form.tool:fullscreen::backdrop{background:var(--navy)}" +
      "[data-fullscreen]{min-width:38px;justify-content:center}" +
      ".fx-ghost{position:fixed;z-index:1300;pointer-events:none;line-height:1}" +
      ".fx-timer{position:absolute;left:-5px;top:50%;width:calc(var(--fx-tw,34px) + 10px);height:calc(var(--fx-tw,34px) + 10px);transform:translateY(-50%);pointer-events:none;z-index:2}" +
      ".fx-timer svg{width:100%;height:100%;transform:rotate(-90deg)}" +
      ".fx-timer__track{fill:none;stroke:rgba(255,255,255,.18);stroke-width:3}" +
      ".fx-timer__bar{fill:none;stroke:#64ffda;stroke-width:3;stroke-linecap:round;stroke-dasharray:100;transition:stroke-dashoffset .25s linear,stroke .3s}" +
      ".fx-timer.is-low .fx-timer__bar{stroke:#ffd666}.fx-timer.is-out .fx-timer__bar{stroke:#ff6b6b}" +
      ".fx-timer__n{position:absolute;right:-6px;bottom:-4px;min-width:18px;padding:0 4px;border-radius:9px;background:#0a192f;color:#e6f1ff;font:700 11px/16px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 1px rgba(255,255,255,.25)}" +
      ".fx-timer.is-low .fx-timer__n{background:#ffd666;color:#3a2a00}.fx-timer.is-out .fx-timer__n{background:#ff6b6b;color:#2a0505}" +
      ".fx-speed{display:grid;gap:6px;margin:0 0 14px}" +
      ".fx-speed__label{color:var(--light-slate);font-size:15px;font-weight:600}" +
      ".fx-speed__opts{display:flex;flex-wrap:wrap;gap:4px;padding:3px;border:1px solid var(--lightest-navy);border-radius:999px;background:var(--navy);width:max-content;max-width:100%}" +
      ".fx-speed__opt{min-height:34px;padding:4px 12px;border:0;border-radius:999px;background:transparent;color:var(--light-slate);font:inherit;font-size:14px;cursor:pointer}" +
      ".fx-speed__opt.is-on{background:var(--green-bright);color:var(--on-accent);font-weight:700}" +
      ".fx-speed__opt:focus-visible{outline:2px solid var(--green-bright);outline-offset:2px}" +
      ".fx-speed__note{color:var(--slate);font-size:13px}" +
      ".fx-away{position:fixed;left:50%;bottom:16px;z-index:1250;display:flex;align-items:center;gap:10px;max-width:min(92vw,460px);padding:8px 8px 8px 14px;border-radius:14px;background:var(--light-navy);color:var(--lightest-slate);font-size:14px;box-shadow:0 12px 30px -10px rgba(0,0,0,.6);transform:translateX(-50%);animation:fx-in .28s cubic-bezier(.22,1,.36,1)}" +
      ".fx-away{--fx-x:-50%}.fx-max .fx-away{position:absolute}" +
      ".ct-panel:not([hidden]),.pass__box,.fx-ask__box,.chess-confirm:not([hidden]),.g-ask:not([hidden]){animation:fx-in .28s cubic-bezier(.22,1,.36,1)}" +
      ".ct-game:not([hidden]),.ct-setup:not([hidden]){animation:fx-fade .3s ease-out}" +
      "@keyframes fx-in{from{opacity:0;transform:translate(var(--fx-x,0),var(--fx-y,0)) scale(.94)}}" +
      ".ct-panel{--fx-x:-50%;--fx-y:-50%}" +
      "@keyframes fx-fade{from{opacity:0}}" +
      ".fx-ask{position:absolute;inset:0;z-index:1200;display:grid;place-items:center;padding:16px;background:rgba(2,12,27,.55)}" +
      ".fx-ask--page{position:fixed}" +
      ".fx-ask__box{width:min(100%,340px);padding:18px;border-radius:16px;background:var(--light-navy);box-shadow:0 20px 40px -12px rgba(0,0,0,.6);text-align:center}" +
      ".doc .fx-ask__text,.fx-ask__text{margin:0 0 14px;color:var(--lightest-slate);font-size:17px;font-weight:600}" +
      ".fx-ask__buttons{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}" +
      "@media (prefers-reduced-motion:reduce){.fx-wash,.fx-shake,.fx-pop,.fx-glow,.fx-nudge,.ct-panel,.pass__box,.fx-ask__box,.ct-game,.ct-setup{animation:none!important}}";
    document.head.appendChild(st);
  })();

  /* --- Vibration on phones --------------------------------------------------------
     turn() gives a short buzz when it becomes a person's turn, and a stronger
     reminder (with a soft sound) if they have not tapped after 20 and 45 seconds.
     Phones without vibration (iPhones) get the sound only. A button marked
     data-vibrate-toggle switches vibration off; it hides where not supported. */

  var canBuzz = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  var buzzOn = true, idle = [];
  try { buzzOn = localStorage.getItem("vibrate") !== "off"; } catch (e) { buzzOn = true; }

  function buzz(pattern) {
    if (!canBuzz || !buzzOn || document.visibilityState === "hidden") return;
    // Browsers refuse (and log an error) before the first tap on the page.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch (e) { /* not allowed yet */ }
  }

  function calmDown() {
    idle.forEach(clearTimeout);
    idle = [];
  }

  // opts: { el } to pulse while waiting.
  function turn(opts) {
    calmDown();
    buzz(40);
    var el = opts && opts.el;
    [20000, 45000].forEach(function (ms) {
      idle.push(setTimeout(function () {
        buzz([90, 70, 90]);
        play("check");
        if (el && !calm) {
          el.classList.remove("fx-nudge");
          void el.offsetWidth;
          el.classList.add("fx-nudge");
          setTimeout(function () { el.classList.remove("fx-nudge"); }, 1600);
        }
      }, ms));
    });
  }

  ["pointerdown", "keydown"].forEach(function (ev) { document.addEventListener(ev, calmDown, true); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") calmDown(); });

  function syncBuzz() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-vibrate-toggle]"), function (b) {
      b.hidden = !canBuzz;
      b.setAttribute("aria-pressed", buzzOn ? "true" : "false");
      b.setAttribute("aria-label", buzzOn ? "Vibration on. Turn vibration off" : "Vibration off. Turn vibration on");
      b.title = buzzOn ? "Vibration on" : "Vibration off";
      b.classList.toggle("is-off", !buzzOn);
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-vibrate-toggle]");
    if (!b) return;
    e.preventDefault();
    buzzOn = !buzzOn;
    try { localStorage.setItem("vibrate", buzzOn ? "on" : "off"); } catch (err) { /* private mode */ }
    syncBuzz();
    buzz(30);
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", syncBuzz);
  else syncBuzz();

  /* --- Full screen for every game ----------------------------------------------
     A button marked data-fullscreen makes its game fill the screen: the nearest
     [data-fs-root], else the card table (.ct-game), else the game's form. Card
     tables also turn sideways where the browser allows it (Android). iPhones
     cannot go full screen from a page, so the game fills the window instead. */

  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }

  function rootOf(btn) { return btn.closest("[data-fs-root]") || btn.closest(".ct-game") || btn.closest("form.tool"); }

  function mark(root, on) {
    root.classList.toggle("is-max", on);
    root.classList.toggle("fx-max", on);
    document.documentElement.classList.toggle("ct-locked", on);
    Array.prototype.forEach.call(root.querySelectorAll("[data-fullscreen]"), function (b) {
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.setAttribute("aria-label", on ? "Leave full screen" : "Full screen");
      b.title = on ? "Leave full screen" : "Full screen";
      b.textContent = on ? "✕" : "⛶";
    });
    window.dispatchEvent(new Event("resize"));
  }

  // If a game hides its full-screen area (New game goes back to the seat
  // choices), leave full screen instead of showing an empty screen.
  var watch = window.MutationObserver ? new MutationObserver(function (list) {
    list.forEach(function (m) {
      var r = m.target;
      if (r.classList.contains("fx-max") && (r.hidden || getComputedStyle(r).display === "none")) fullscreen(r, false);
    });
  }) : null;

  function fullscreen(root, on) {
    if (!root) return;
    if (on) {
      mark(root, true);
      if (watch) watch.observe(root, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
      var req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (!req) return;
      try {
        var p = req.call(root, { navigationUI: "hide" });
        var turnIt = function () {
          if (root.matches(".ct-game, [data-fs-landscape]") && screen.orientation && screen.orientation.lock) {
            screen.orientation.lock("landscape").catch(function () { /* not allowed here */ });
          }
        };
        if (p && p.then) p.then(turnIt, function () { /* the window-filling view stays */ });
        else turnIt();
      } catch (e) { /* the window-filling view stays */ }
    } else {
      if (screen.orientation && screen.orientation.unlock) { try { screen.orientation.unlock(); } catch (e) { /* ignore */ } }
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (fsElement() && exit) { try { var q = exit.call(document); if (q && q.catch) q.catch(function () { /* already out */ }); } catch (e) { /* already out */ } }
      mark(root, false);
      if (watch) watch.disconnect();
    }
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-fullscreen]");
    if (!b) return;
    var root = rootOf(b);
    if (!root) return;
    e.preventDefault();
    play("toggle");
    // Already filling the window because the phone is sideways: go truly full screen.
    if (root.dataset.autoMax && !fsElement()) {
      var req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (req) {
        try {
          var p = req.call(root, { navigationUI: "hide" });
          if (p && p.then) p.then(function () { delete root.dataset.autoMax; mark(root, true); }, function () { /* stays as it is */ });
        } catch (err) { /* stays as it is */ }
      }
      return;
    }
    fullscreen(root, !root.classList.contains("fx-max"));
  });
  ["fullscreenchange", "webkitfullscreenchange"].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (fsElement()) return;
      Array.prototype.forEach.call(document.querySelectorAll(".fx-max"), function (r) { mark(r, false); });
      setTimeout(autoFocus, 50);
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || fsElement()) return;
    var r = document.querySelector(".fx-max");
    if (r) fullscreen(r, false);
  });

  /* --- Smooth movement -----------------------------------------------------------
     slide(el, from): el glides from where `from` is to its own place.
     ghost(el, text): a copy of a taken piece fades and rises away from el.
     flip(box): call before a redraw of `box`; it returns a function to call after
     the redraw, which glides each card or piece from its old place to its new
     one and deals new ones in, one after another. Items are matched by
     data-key, or aria-label (counted, so identical cards stay distinct). */

  function canMove(el) { return el && el.animate && !calm; }

  function slide(el, from, ms) {
    if (!canMove(el) || !from) return;
    var a = from.getBoundingClientRect ? from.getBoundingClientRect() : from, b = el.getBoundingClientRect();
    var dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
    if (!dx && !dy) return;
    el.animate([
      { transform: "translate(" + dx + "px, " + dy + "px) scale(1.12)", zIndex: 5 },
      { transform: "translate(" + dx * 0.15 + "px, " + dy * 0.15 + "px) scale(1.06)", offset: 0.8, zIndex: 5 },
      { transform: "none", zIndex: 5 }
    ], { duration: ms || 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }

  function ghost(el, text) {
    if (!canMove(el)) return;
    var r = el.getBoundingClientRect(), g = document.createElement("span");
    g.className = "fx-ghost";
    g.textContent = text;
    g.style.left = r.left + r.width / 2 + "px";
    g.style.top = r.top + r.height / 2 + "px";
    g.style.fontSize = Math.max(18, r.height * 0.6) + "px";
    (document.querySelector(".fx-max") || document.body).appendChild(g);
    g.animate([
      { opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
      { opacity: 0, transform: "translate(-50%, -150%) scale(0.6) rotate(-25deg)" }
    ], { duration: 650, easing: "ease-in" }).onfinish = function () { g.remove(); };
  }

  function keysOf(box) {
    var seen = {}, out = [];
    Array.prototype.forEach.call(box.querySelectorAll(".card[aria-label], [data-key]"), function (el) {
      var k = el.dataset.key || el.getAttribute("aria-label");
      if (!k) return;
      seen[k] = (seen[k] || 0) + 1;
      out.push([k + "#" + seen[k], el]);
    });
    return out;
  }

  function flip(box) {
    if (!box || !canMove(box)) return function () {};
    var before = {};
    keysOf(box).forEach(function (p) { before[p[0]] = p[1].getBoundingClientRect(); });
    var had = Object.keys(before).length;
    return function () {
      var fresh = 0;
      keysOf(box).forEach(function (p) {
        var el = p[1], old = before[p[0]], now = el.getBoundingClientRect();
        if (old) {
          var dx = old.left - now.left, dy = old.top - now.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            el.animate([{ transform: "translate(" + dx + "px, " + dy + "px)" }, { transform: "none" }],
              { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
          }
        } else {
          // A new card: dealt in (a whole new hand comes in one card at a time).
          var delay = had ? 0 : fresh * 45;
          fresh++;
          el.animate([
            { opacity: 0, transform: "translateY(-60px) scale(0.7) rotate(-8deg)" },
            { opacity: 1, transform: "none" }
          ], { duration: 360, delay: delay, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
        }
      });
    };
  }

  /* --- Asking before leaving a game ---------------------------------------------
     ask(message, yesLabel) shows a small panel inside the game (or over the page)
     and resolves to true or false. The browser's own confirm box is avoided: it
     can throw a game out of full screen. */

  function ask(message, yesLabel) {
    return new Promise(function (resolve) {
      var host = document.querySelector(".fx-max") || document.body;
      var box = document.createElement("div");
      box.className = "fx-ask" + (host === document.body ? " fx-ask--page" : "");
      box.setAttribute("role", "alertdialog");
      box.setAttribute("aria-modal", "true");
      box.innerHTML = '<div class="fx-ask__box"><p class="fx-ask__text"></p><div class="fx-ask__buttons">' +
        '<button type="button" class="btn btn--sm btn--ghost" data-no>Keep playing</button>' +
        '<button type="button" class="btn btn--sm" data-yes></button></div></div>';
      box.querySelector(".fx-ask__text").textContent = message;
      box.querySelector("[data-yes]").textContent = yesLabel || "New game";
      var last = document.activeElement;
      function done(v) {
        box.remove();
        document.removeEventListener("keydown", key, true);
        if (last && last.focus) last.focus({ preventScroll: true });
        resolve(v);
      }
      function key(e) { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); done(false); } }
      box.querySelector("[data-no]").addEventListener("click", function () { done(false); });
      box.querySelector("[data-yes]").addEventListener("click", function () { done(true); });
      box.addEventListener("click", function (e) { if (e.target === box) done(false); });
      document.addEventListener("keydown", key, true);
      host.appendChild(box);
      play("open");
      box.querySelector("[data-no]").focus({ preventScroll: true });
    });
  }

  // For a game's New game button: ask only while a game is going on.
  function askThen(busy, message, go) {
    if (!busy) return go();
    ask(message).then(function (ok) { if (ok) go(); });
  }

  /* --- Turn timer -------------------------------------------------------------------
     timer.start({ seconds, el, onTimeout, solo, cpu }) runs one turn's countdown:
       seconds   the game's Normal time for this kind of turn
       el        the player's avatar or label; a ring round it counts down
       onTimeout called once when time runs out (the game then makes a move)
       solo      true when only one person plays (Auto speed turns the timer off)
       cpu       a computer's turn: a quiet safety limit, no ring
     timer.stop() ends it. timer.seconds(base, solo) gives the time, or 0 when off.
     timer.picker(box, onChange) draws the Turn timer setting: Auto, Off,
     Relaxed (double), Normal, Fast (half). Auto: off when one person plays
     against the computer, Normal otherwise. Kept in localStorage "turn-speed".
     timer.away(host, name, onBack) shows "Player 2 is away · I'm back". */

  var SPEEDS = [["auto", "Auto"], ["off", "No limit"], ["relaxed", "Slow"], ["normal", "Normal"], ["fast", "Fast"]];
  var active = null;

  function speed() {
    var v = null;
    try { v = localStorage.getItem("turn-speed"); } catch (e) { v = null; }
    return SPEEDS.some(function (s) { return s[0] === v; }) ? v : "auto";
  }

  function seconds(base, solo) {
    var s = speed();
    if (s === "off" || (s === "auto" && solo)) return 0;
    return Math.round(base * (s === "relaxed" ? 2 : s === "fast" ? 0.5 : 1));
  }

  function stopTimer() {
    if (!active) return;
    clearInterval(active.tick);
    clearTimeout(active.end);
    if (active.ring) active.ring.remove();
    active = null;
  }

  function startTimer(o) {
    stopTimer();
    var total = o.cpu ? Math.max(8, seconds(o.seconds, false) || o.seconds) : seconds(o.seconds, o.solo);
    if (!total || !o.onTimeout) return { stop: stopTimer, remaining: function () { return Infinity; } };
    var t = { started: Date.now(), total: total * 1000 };
    active = t;
    if (o.el && !o.cpu) {
      var ring = document.createElement("span");
      ring.className = "fx-timer";
      ring.setAttribute("aria-hidden", "true");
      ring.innerHTML = '<svg viewBox="0 0 36 36"><circle class="fx-timer__track" cx="18" cy="18" r="16"/>' +
        '<circle class="fx-timer__bar" cx="18" cy="18" r="16" pathLength="100"/></svg><b class="fx-timer__n"></b>';
      if (getComputedStyle(o.el).position === "static") o.el.style.position = "relative";
      o.el.appendChild(ring);
      t.ring = ring;
    }
    function draw() {
      var left = Math.max(0, t.total - (Date.now() - t.started)), frac = left / t.total;
      if (t.ring) {
        t.ring.querySelector(".fx-timer__bar").style.strokeDashoffset = String(100 - frac * 100);
        t.ring.querySelector(".fx-timer__n").textContent = Math.ceil(left / 1000);
        t.ring.classList.toggle("is-low", frac <= 0.25);
        t.ring.classList.toggle("is-out", frac <= 0.1);
      }
      if (!o.cpu && frac <= 0.25 && !t.warned) { t.warned = true; play("hurry"); }
    }
    draw();
    t.tick = setInterval(draw, 250);
    t.end = setTimeout(function () {
      if (active !== t) return;
      stopTimer();
      calmDown();
      if (!o.cpu) play("timeout");
      o.onTimeout();
    }, t.total);
    return { stop: function () { if (active === t) stopTimer(); }, remaining: function () { return Math.max(0, t.total - (Date.now() - t.started)); } };
  }

  function picker(box, onChange) {
    if (!box) return;
    box.classList.add("fx-speed");
    box.innerHTML = '<span class="fx-speed__label">Time for each turn</span><div class="fx-speed__opts" role="radiogroup" aria-label="Time for each turn"></div>' +
      '<span class="fx-speed__note"></span>';
    var opts = box.querySelector(".fx-speed__opts");
    function sync() {
      var v = speed();
      Array.prototype.forEach.call(opts.children, function (b) {
        var on = b.dataset.v === v;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-checked", on ? "true" : "false");
      });
      box.querySelector(".fx-speed__note").textContent = {
        auto: "No limit when you play a bot. Normal time when friends play.",
        off: "Take as long as you like on every turn.",
        relaxed: "Twice the normal time, for a calm game.",
        normal: "A countdown on each turn. If it runs out, a move is made for you.",
        fast: "Half the normal time, for a quick game."
      }[v];
    }
    SPEEDS.forEach(function (s) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "fx-speed__opt";
      b.dataset.v = s[0];
      b.setAttribute("role", "radio");
      b.textContent = s[1];
      b.addEventListener("click", function () {
        try { localStorage.setItem("turn-speed", s[0]); } catch (e) { /* private mode */ }
        play("toggle");
        sync();
        if (onChange) onChange(s[0]);
      });
      opts.appendChild(b);
    });
    sync();
  }

  // "Player 2 is away": a computer plays for them until they tap I'm back.
  function away(host, name, onBack) {
    var bar = document.createElement("div");
    bar.className = "fx-away";
    bar.setAttribute("role", "status");
    bar.innerHTML = '<span></span><button type="button" class="btn btn--sm">I\'m back</button>';
    bar.firstChild.textContent = name + " is away. A bot is playing for them.";
    bar.querySelector("button").addEventListener("click", function () {
      bar.remove();
      play("back");
      if (onBack) onBack();
    });
    (host || document.querySelector(".fx-max") || document.body).appendChild(bar);
    play("away");
    buzz([60, 40, 60]);
    return function () { bar.remove(); };
  }

  var timer = { start: startTimer, stop: stopTimer, seconds: seconds, speed: speed, picker: picker, away: away };

  // A phone turned sideways: the game fills the window by itself (no page header,
  // text or rules around it), and turning back upright brings the page back.
  var sideways = window.matchMedia ? matchMedia("(orientation: landscape) and (max-height: 520px)") : null;
  function autoFocus() {
    if (!sideways) return;
    Array.prototype.forEach.call(document.querySelectorAll("[data-fullscreen]"), function (b) {
      var root = rootOf(b);
      if (!root) return;
      var shown = !root.hidden && root.offsetParent !== null || root.classList.contains("fx-max");
      var visible = shown && !root.hidden && getComputedStyle(root).display !== "none";
      if (sideways.matches && visible && !root.classList.contains("fx-max")) {
        root.dataset.autoMax = "1";
        mark(root, true);
        // The button offers real full screen here, not "leave".
        Array.prototype.forEach.call(root.querySelectorAll("[data-fullscreen]"), function (x) {
          x.textContent = "⛶";
          x.setAttribute("aria-label", "Full screen");
          x.title = "Full screen";
          x.setAttribute("aria-pressed", "false");
        });
      } else if (root.dataset.autoMax && (!sideways.matches || !visible)) {
        delete root.dataset.autoMax;
        if (!fsElement()) mark(root, false);
      }
    });
  }
  if (sideways) {
    if (sideways.addEventListener) sideways.addEventListener("change", autoFocus);
    else if (sideways.addListener) sideways.addListener(autoFocus);
    document.addEventListener("click", function () { setTimeout(autoFocus, 60); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoFocus);
    else setTimeout(autoFocus, 0);
  }

  window.Sfx = { play: play, set: set, result: result, turn: turn, endTurn: calmDown, buzz: buzz, fullscreen: fullscreen, ask: ask, askThen: askThen, slide: slide, ghost: ghost, flip: flip, timer: timer, on: function () { return on; } };
})();
