/* ==========================================================================
   A little gift for Michie — application logic
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   *  Safe config access
   * ------------------------------------------------------------------ */
  if (typeof CONFIG === "undefined" || !CONFIG) {
    console.error("config.js could not be loaded.");
    return;
  }

  /* ------------------------------------------------------------------ *
   *  Constants & tiny helpers
   * ------------------------------------------------------------------ */
  const STORAGE = {
    quiz: "michie.quiz.v1",
    christmasRead: "michie.christmas.read.v1",
    birthdayRead: "michie.birthday.read.v1",
    special: "michie.christmas.special.v1"
  };

  const params = new URLSearchParams(window.location.search);
  const PREVIEW = params.get("preview") === "true" || params.get("preview") === "1";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /*
   * Birthday lock: locked before March 8, 2027 (local time) and open from
   * that date onward. Keeping the unlock year explicit means the gift stays
   * locked right now instead of re-opening immediately after a past March 8.
   */
  const BIRTHDAY_UNLOCK_YEAR = Number.isInteger(CONFIG.birthdayUnlockYear)
    ? CONFIG.birthdayUnlockYear
    : 2027;
  const BIRTHDAY_MONTH = Number.isInteger(CONFIG.birthdayMonth) ? CONFIG.birthdayMonth : 3;
  const BIRTHDAY_DAY = Number.isInteger(CONFIG.birthdayDay) ? CONFIG.birthdayDay : 8;

  function birthdayUnlockDate() {
    return new Date(BIRTHDAY_UNLOCK_YEAR, BIRTHDAY_MONTH - 1, BIRTHDAY_DAY, 0, 0, 0, 0);
  }

  function isBirthdayUnlocked() {
    if (PREVIEW) return true;
    return Date.now() >= birthdayUnlockDate().getTime();
  }

  function formatUnlockDate() {
    return birthdayUnlockDate().toLocaleDateString(undefined, {
      month: "long",
      day: "numeric"
    });
  }

  function formatUnlockDateLong() {
    return birthdayUnlockDate().toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  }

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  const escapeHtml = (value) =>
    String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const pad2 = (number) => String(Math.max(0, number)).padStart(2, "0");

  function safeGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* Storage can be unavailable in private mode — the page still works. */
    }
  }

  function readJSON(key) {
    const raw = safeGet(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Application state
   * ------------------------------------------------------------------ */
  const state = {
    view: "quiz",
    quiz: { answers: [], completed: false, acknowledged: false },
    read: { christmas: new Set(), birthday: new Set() },
    specialUnlocked: false,
    specialAttempts: 0,
    pendingIanReveal: false,
    lastFocused: null,
    openModalId: null,
    transitioning: false
  };

  const quizQuestions = Array.isArray(CONFIG.quizQuestions) ? CONFIG.quizQuestions : [];
  const christmasLetters = Array.isArray(CONFIG.christmasLetters) ? CONFIG.christmasLetters : [];
  const birthdayLetters = Array.isArray(CONFIG.birthdayLetters) ? CONFIG.birthdayLetters : [];

  /* ------------------------------------------------------------------ *
   *  Persistence
   * ------------------------------------------------------------------ */
  function loadState() {
    const savedQuiz = readJSON(STORAGE.quiz);
    if (savedQuiz && Array.isArray(savedQuiz.answers)) {
      const answers = savedQuiz.answers
        .slice(0, quizQuestions.length)
        .map((choice, index) => {
          const question = quizQuestions[index];
          const max = question && Array.isArray(question.options) ? question.options.length : 0;
          return Number.isInteger(choice) && choice >= 0 && choice < max ? choice : null;
        });
      const cleaned = answers.filter((choice) => choice !== null);
      if (cleaned.length === answers.length) {
        state.quiz.answers = answers;
        state.quiz.completed =
          (Boolean(savedQuiz.completed) || answers.length === quizQuestions.length) &&
          answers.length === quizQuestions.length;
        state.quiz.acknowledged = Boolean(savedQuiz.acknowledged);
        if (!state.quiz.completed) state.quiz.acknowledged = false;
      }
    }

    const savedChristmas = readJSON(STORAGE.christmasRead);
    if (Array.isArray(savedChristmas)) {
      state.read.christmas = new Set(
        savedChristmas.filter(
          (index) => Number.isInteger(index) && index >= 0 && index < christmasLetters.length
        )
      );
    }

    const savedBirthday = readJSON(STORAGE.birthdayRead);
    if (Array.isArray(savedBirthday)) {
      state.read.birthday = new Set(
        savedBirthday.filter(
          (index) => Number.isInteger(index) && index >= 0 && index < birthdayLetters.length
        )
      );
    }

    state.specialUnlocked = safeGet(STORAGE.special) === "1";
  }

  function saveQuiz() {
    safeSet(
      STORAGE.quiz,
      JSON.stringify({
        answers: state.quiz.answers,
        completed: state.quiz.completed,
        acknowledged: state.quiz.acknowledged
      })
    );
  }

  function saveRead(collection) {
    const key = collection === "christmas" ? STORAGE.christmasRead : STORAGE.birthdayRead;
    safeSet(key, JSON.stringify(Array.from(state.read[collection]).sort((a, b) => a - b)));
  }

  /* ------------------------------------------------------------------ *
   *  Toast
   * ------------------------------------------------------------------ */
  let toastTimer = null;

  function toast(message, duration) {
    const element = $("#toast");
    if (!element) return;
    element.textContent = message;
    element.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(
      () => element.classList.remove("show"),
      typeof duration === "number" ? duration : 4200
    );
  }

  /* ------------------------------------------------------------------ *
   *  Theme
   * ------------------------------------------------------------------ */
  function applyTheme(theme) {
    const birthday = theme === "birthday";
    document.body.classList.toggle("theme-birthday", birthday);
    document.body.classList.toggle("theme-christmas", !birthday);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", birthday ? "#fbe9ef" : "#0f291e");

    FX.setMode(birthday ? "petals" : "snow");
  }

  /* ------------------------------------------------------------------ *
   *  Ambient particle canvas (snow / confetti)
   * ------------------------------------------------------------------ */
  const FX = (function () {
    const canvas = $("#fxCanvas");
    if (!canvas) {
      return { setMode() {}, start() {} };
    }
    const ctx = canvas.getContext("2d");
    let width = 0;
    let height = 0;
    let dpr = 1;
    let mode = "snow";
    let particles = [];
    let frameHandle = null;
    let lastTime = 0;
    let clock = 0;
    let fadeTimer = null;

    const random = (min, max) => min + Math.random() * (max - min);

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildParticles();
    }

    const SNOW_GLYPHS = ["❄", "❅", "✳", "✦", "⭐", "🌟", "🎄", "🌿", "🎁", "🔔"];
    const PETAL_GLYPHS = ["🌸", "🌺", "🌷", "💮", "🌹", "🌼", "🏵️", "💐"];

    function buildParticles() {
      particles = [];
      if (reduceMotion || width === 0 || height === 0) return;
      const density = Math.min(1.4, Math.max(0.6, (width * height) / (1280 * 800)));

      if (mode === "snow") {
        // Large festive icons — 50+ on a typical desktop, plenty on mobile.
        const count = Math.round(64 * density) + 8;
        for (let i = 0; i < count; i += 1) {
          const depth = random(0.65, 1.3);
          particles.push({
            kind: Math.random() < 0.24 ? "spark" : "glyph",
            glyph: SNOW_GLYPHS[Math.floor(Math.random() * SNOW_GLYPHS.length)],
            x: random(0, width),
            y: random(-height * 0.3, height),
            size: random(18, 42) * depth,
            vy: random(12, 38) * depth,
            vx: random(-8, 8),
            sway: random(12, 38),
            phase: random(0, Math.PI * 2),
            speed: random(0.3, 0.9),
            rot: random(0, Math.PI * 2),
            vr: random(-0.9, 0.9),
            alpha: random(0.35, 0.9),
            color: Math.random() < 0.4 ? "#f0d98a" : "#ffffff"
          });
        }
      } else if (mode === "petals") {
        const petalColors = ["#f7b6c2", "#f4a7b9", "#f9cdd6", "#efb9c1", "#fbdfe4", "#f2c1ad"];
        // A full bouquet of large flowers and drifting petals.
        const count = Math.round(60 * density) + 10;
        for (let i = 0; i < count; i += 1) {
          const depth = random(0.65, 1.3);
          particles.push({
            kind: Math.random() < 0.58 ? "glyph" : "petal",
            glyph: PETAL_GLYPHS[Math.floor(Math.random() * PETAL_GLYPHS.length)],
            x: random(0, width),
            y: random(-height * 0.3, height),
            size: random(18, 40) * depth,
            w: random(14, 26),
            h: random(22, 40),
            vy: random(12, 34) * depth,
            vx: random(-10, 10),
            sway: random(16, 40),
            phase: random(0, Math.PI * 2),
            speed: random(0.3, 0.9),
            rot: random(0, Math.PI * 2),
            vr: random(-1.1, 1.1),
            alpha: random(0.45, 0.95),
            color: petalColors[Math.floor(Math.random() * petalColors.length)]
          });
        }
      } else {
        const colors = ["#d4af37", "#e5a79a", "#f3c8bb", "#b7cdb0", "#fff0c9", "#c9a13b"];
        const count = Math.round(38 * density);
        for (let i = 0; i < count; i += 1) {
          particles.push({
            kind: Math.random() < 0.2 ? "spark" : "confetti",
            x: random(0, width),
            y: random(-height, height),
            w: random(3, 7),
            h: random(5, 11),
            vy: random(18, 46),
            vx: random(-8, 8),
            sway: random(10, 26),
            phase: random(0, Math.PI * 2),
            speed: random(0.4, 1.2),
            rot: random(0, Math.PI * 2),
            vr: random(-1.5, 1.5),
            alpha: random(0.35, 0.85),
            color: colors[Math.floor(Math.random() * colors.length)]
          });
        }
      }
    }

    function updateSnow(particle, dt) {
      particle.y += particle.vy * dt;
      particle.x +=
        particle.vx * dt +
        Math.sin(clock * particle.speed + particle.phase) * particle.sway * dt;
      particle.rot += particle.vr * dt;
      if (particle.y > height + 60) {
        particle.y = random(-120, -30);
        particle.x = random(0, width);
      }
      if (particle.x < -70) particle.x = width + 70;
      if (particle.x > width + 70) particle.x = -70;
    }

    function updateConfetti(particle, dt) {
      particle.y += particle.vy * dt;
      particle.x +=
        particle.vx * dt +
        Math.sin(clock * particle.speed + particle.phase) * particle.sway * dt;
      particle.rot += particle.vr * dt;
      if (particle.y > height + 70) {
        particle.y = random(-140, -30);
        particle.x = random(0, width);
      }
      if (particle.x < -70) particle.x = width + 70;
      if (particle.x > width + 70) particle.x = -70;
    }

    function drawSparkle(particle) {
      const size = particle.size ? particle.size * 0.62 : particle.w * 1.7;
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rot);
      ctx.globalAlpha =
        particle.alpha * (0.55 + 0.45 * Math.sin(clock * 2 + particle.phase));
      ctx.shadowColor = "rgba(240, 217, 138, 0.9)";
      ctx.shadowBlur = size * 0.8;
      ctx.fillStyle = particle.color || "#f0d98a";
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.18, -size * 0.18, size, 0);
      ctx.quadraticCurveTo(size * 0.18, size * 0.18, 0, size);
      ctx.quadraticCurveTo(-size * 0.18, size * 0.18, -size, 0);
      ctx.quadraticCurveTo(-size * 0.18, -size * 0.18, 0, -size);
      ctx.fill();
      ctx.restore();
    }

    function drawPetal(particle) {
      const h = particle.size || particle.h;
      const w = h * 0.64;
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rot);
      ctx.globalAlpha =
        particle.alpha * (0.82 + 0.18 * Math.sin(clock * 1.4 + particle.phase));
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.bezierCurveTo(w / 2, -h / 4, w / 2, h / 4, 0, h / 2);
      ctx.bezierCurveTo(-w / 2, h / 4, -w / 2, -h / 4, 0, -h / 2);
      ctx.fill();
      ctx.restore();
    }

    function drawGlyph(particle) {
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rot);
      ctx.globalAlpha =
        particle.alpha * (0.85 + 0.15 * Math.sin(clock * 1.5 + particle.phase));
      ctx.font =
        particle.size +
        'px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(20, 35, 25, 0.28)";
      ctx.shadowBlur = particle.size * 0.22;
      ctx.shadowOffsetY = particle.size * 0.08;
      ctx.fillText(particle.glyph, 0, 0);
      ctx.restore();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i];

        if (particle.kind === "spark") {
          drawSparkle(particle);
          continue;
        }

        if (particle.kind === "petal") {
          drawPetal(particle);
          continue;
        }

        if (particle.kind === "confetti") {
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate(particle.rot);
          ctx.globalAlpha = particle.alpha;
          ctx.fillStyle = particle.color;
          ctx.fillRect(-particle.w / 2, -particle.h / 2, particle.w, particle.h);
          ctx.restore();
          continue;
        }

        drawGlyph(particle);
      }

      ctx.globalAlpha = 1;
    }

    function frame(timestamp) {
      if (!lastTime) lastTime = timestamp;
      const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
      lastTime = timestamp;
      clock += dt;

      for (let i = 0; i < particles.length; i += 1) {
        if (mode === "snow") updateSnow(particles[i], dt);
        else updateConfetti(particles[i], dt);
      }

      draw();
      frameHandle = window.requestAnimationFrame(frame);
    }

    function start() {
      if (reduceMotion || frameHandle) return;
      lastTime = 0;
      frameHandle = window.requestAnimationFrame(frame);
    }

    function stop() {
      if (!frameHandle) return;
      window.cancelAnimationFrame(frameHandle);
      frameHandle = null;
    }

    function setMode(nextMode) {
      if (nextMode === mode) {
        start();
        return;
      }
      mode = nextMode;
      canvas.style.opacity = "0";
      window.clearTimeout(fadeTimer);
      fadeTimer = window.setTimeout(() => {
        buildParticles();
        canvas.style.opacity = "1";
      }, reduceMotion ? 0 : 520);
    }

    function refresh() {
      resize();
      if (reduceMotion) {
        ctx.clearRect(0, 0, width, height);
        stop();
      } else {
        start();
      }
    }

    window.addEventListener("resize", resize, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stop();
      } else if (!reduceMotion) {
        lastTime = 0;
        start();
      }
    });

    refresh();

    return { setMode, start, refresh };
  })();

  /* ------------------------------------------------------------------ *
   *  Modals
   * ------------------------------------------------------------------ */
  function openModal(id, returnFocus) {
    const modal = document.getElementById(id);
    if (!modal) return;
    if (state.openModalId && state.openModalId !== id) closeModal(state.openModalId);

    state.lastFocused =
      returnFocus && typeof returnFocus.focus === "function" ? returnFocus : document.activeElement;
    state.openModalId = id;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("modal-open");

    window.setTimeout(() => {
      const closeButton = $(".modal-x", modal);
      if (closeButton) closeButton.focus();
    }, 80);
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    if (state.openModalId === id) state.openModalId = null;
    if (!document.querySelector(".modal.open")) {
      document.documentElement.classList.remove("modal-open");
    }

    if (state.lastFocused && typeof state.lastFocused.focus === "function") {
      const target = state.lastFocused;
      state.lastFocused = null;
      window.setTimeout(() => {
        if (document.contains(target)) target.focus();
      }, 120);
    }

    if (id === "letterModal" && state.pendingIanReveal) {
      state.pendingIanReveal = false;
      window.setTimeout(() => {
        if (overlayTransition) showView("ian");
        else playFlowerCurtain(() => showView("ian"));
      }, 200);
    }
  }

  /* ------------------------------------------------------------------ *
   *  View transitions
   * ------------------------------------------------------------------ */
  let overlayTransition = false;

  const CHRISTMAS_GLYPHS = ["❄", "❅", "✳", "✦", "⭐", "🌟", "🎄", "🌿", "🎁", "🔔"];
  const FLOWER_GLYPHS = ["🌸", "🌺", "🌷", "💮", "🌹"];

  const FLOWER_SVG =
    '<svg viewBox="0 0 64 64" aria-hidden="true">' +
    '<g fill="#f472a0">' +
    '<ellipse cx="32" cy="15" rx="10" ry="15"/>' +
    '<ellipse cx="32" cy="49" rx="10" ry="15"/>' +
    '<ellipse cx="15" cy="32" rx="15" ry="10"/>' +
    '<ellipse cx="49" cy="32" rx="15" ry="10"/>' +
    "</g>" +
    '<circle cx="32" cy="32" r="8" fill="#ffe08a"/>' +
    "</svg>";

  function playChristmasBurst(onCovered) {
    const overlay = $("#christmasBurst");
    if (!overlay || reduceMotion || overlayTransition) {
      if (!overlayTransition && onCovered) onCovered();
      return;
    }

    overlayTransition = true;
    const layer = $("#xmasBurstParticles");

    if (layer) {
      const count = Math.max(90, Math.round(window.innerWidth / 9));
      let html = "";
      for (let i = 0; i < count; i += 1) {
        const glyph = CHRISTMAS_GLYPHS[Math.floor(Math.random() * CHRISTMAS_GLYPHS.length)];
        const size = 18 + Math.random() * 26;
        const left = Math.random() * 100;
        const delay = Math.random() * 0.45;
        const duration = 1.15 + Math.random() * 0.55;
        const sway = (Math.random() * 26 - 13).toFixed(1);
        const spin = Math.round(140 + Math.random() * 380);
        html +=
          '<span style="--x:' +
          left.toFixed(1) +
          "vw;--s:" +
          size.toFixed(1) +
          "px;--delay:" +
          delay.toFixed(2) +
          "s;--dur:" +
          duration.toFixed(2) +
          "s;--sway:" +
          sway +
          "vw;--spin:" +
          spin +
          'deg">' +
          glyph +
          "</span>";
      }
      layer.innerHTML = html;
    }

    overlay.classList.add("show");

    window.setTimeout(() => {
      if (onCovered) onCovered();
    }, 420);

    window.setTimeout(() => overlay.classList.remove("show"), 1500);

    window.setTimeout(() => {
      if (layer) layer.innerHTML = "";
      overlayTransition = false;
    }, 2050);
  }

  function playFlowerCurtain(onCovered) {
    const layer = $("#petalSweep");
    if (!layer || reduceMotion || overlayTransition) {
      if (!overlayTransition && onCovered) onCovered();
      return;
    }

    overlayTransition = true;
    layer.classList.remove("run", "is-parting");
    layer.innerHTML = "";

    const viewportW = window.innerWidth || 1280;
    const viewportH = window.innerHeight || 800;
    const count = Math.max(90, Math.round((viewportW * viewportH) / 7200));
    const cols = Math.max(1, Math.round(Math.sqrt(count * (viewportW / viewportH))));
    const rows = Math.ceil(count / cols);
    const flowers = [];

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (flowers.length >= count) break;
        flowers.push({
          x: ((col + 0.5) / cols) * 100 + (Math.random() * 10 - 5),
          y: ((row + 0.5) / rows) * 100 + (Math.random() * 12 - 6),
          size: 54 + Math.random() * 58,
          rot: Math.round(Math.random() * 44 - 22),
          drift: (Math.random() * 18 - 9).toFixed(1)
        });
      }
    }

    let html = "";
    flowers.forEach((flower, index) => {
      const content = index % 9 === 0 ? FLOWER_SVG : FLOWER_GLYPHS[index % FLOWER_GLYPHS.length];
      html +=
        '<span class="flower" style="--x:' +
        flower.x.toFixed(1) +
        "vw;--y:" +
        flower.y.toFixed(1) +
        "vh;--fs:" +
        flower.size.toFixed(0) +
        "px;--rot:" +
        flower.rot +
        "deg;--delay:" +
        (Math.random() * 0.12).toFixed(2) +
        "s;--fall-delay:" +
        (Math.random() * 0.34).toFixed(2) +
        "s;--drift:" +
        flower.drift +
        'vw">' +
        content +
        "</span>";
    });

    layer.innerHTML = html;
    void layer.offsetWidth;
    layer.classList.add("run");

    // Reveal the birthday view while the flowers have the screen covered.
    if (onCovered) window.setTimeout(onCovered, 60);

    // Part the curtain after ~1.2s so the birthday view appears underneath.
    window.setTimeout(() => layer.classList.add("is-parting"), 1200);

    window.setTimeout(() => {
      layer.classList.remove("run", "is-parting");
      layer.innerHTML = "";
      overlayTransition = false;
    }, 2500);
  }

  function spawnIntroParticles() {
    const layer = $("#introParticles");
    if (!layer || reduceMotion) return;

    const glyphs = ["❄", "❅", "✦", "⭐", "🌟", "🎄", "🌿", "🎁", "🔔", "✧"];
    const count = Math.max(36, Math.round(window.innerWidth / 26));
    let html = "";

    for (let i = 0; i < count; i += 1) {
      const size = 18 + Math.random() * 26;
      const left = Math.random() * 100;
      const duration = 7 + Math.random() * 7;
      const delay = -Math.random() * 14;
      const sway = (Math.random() * 18 - 9).toFixed(1);
      const spin = Math.round(Math.random() * 360);
      const alpha = (0.35 + Math.random() * 0.5).toFixed(2);
      html +=
        '<span style="--x:' +
        left.toFixed(1) +
        "vw;--s:" +
        size.toFixed(1) +
        "px;--dur:" +
        duration.toFixed(1) +
        "s;--delay:" +
        delay.toFixed(1) +
        "s;--sway:" +
        sway +
        "vw;--spin:" +
        spin +
        "deg;--o:" +
        alpha +
        '">' +
        glyphs[i % glyphs.length] +
        "</span>";
    }

    layer.innerHTML = html;
  }

  function updateTabs(name) {
    const activeTab = name === "music" ? "music" : name === "memories" ? "memories" : "hub";
    $$(".app-tab").forEach((tab) => {
      const active = tab.getAttribute("data-tab") === activeTab;
      tab.classList.toggle("is-active", active);
      if (active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
  }

  function setTabsVisible(visible) {
    const tabs = $("#appTabs");
    if (!tabs) return;
    tabs.classList.toggle("hidden", !visible);
  }

  function revealMemoriesTab() {
    const tab = $("#tabMemories");
    if (tab) tab.classList.remove("hidden");
    const cta = $("#memoriesCta");
    if (cta) cta.classList.remove("hidden");
  }

  function showView(name) {
    if (name === state.view || state.transitioning) return;

    const current = document.getElementById("view-" + state.view);
    const next = document.getElementById("view-" + name);
    if (!current || !next) return;

    state.transitioning = true;
    pauseAllMusic();
    if (name === "music") MusicTab.activate();
    else MusicTab.stop();
    if (name !== "memories") Memories.stop();
    if (name === "closing") revealMemoriesTab();

    const birthdayTheme = name === "birthday" || name === "ian" || name === "memories";
    applyTheme(birthdayTheme ? "birthday" : "christmas");
    updateTabs(name);
    setTabsVisible(name !== "quiz");

    current.classList.remove("is-active");
    current.classList.add("view-out");

    window.setTimeout(() => {
      current.classList.add("hidden");
      current.classList.remove("view-out");

      next.classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "auto" });

      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          next.classList.add("is-active");
          if (name === "memories") Memories.start();
        });
      });

      state.view = name;
      window.setTimeout(() => {
        state.transitioning = false;
      }, 520);
    }, reduceMotion ? 10 : 250);
  }

  /* ------------------------------------------------------------------ *
   *  Step 1 — check-in quiz
   * ------------------------------------------------------------------ */
  function quizScore() {
    return state.quiz.answers.reduce((total, choice, index) => {
      const question = quizQuestions[index];
      if (!question || !Array.isArray(question.options)) return total;
      const option = question.options[choice];
      return total + (option && typeof option.score === "number" ? option.score : 0);
    }, 0);
  }

  function quizMaxScore() {
    return quizQuestions.reduce((total, question) => {
      const scores = (question.options || []).map((option) => option.score || 0);
      return total + (scores.length ? Math.max.apply(null, scores) : 0);
    }, 0);
  }

  function renderQuiz() {
    const card = $("#quizCard");
    if (!card) return;

    if (!quizQuestions.length) {
      card.innerHTML =
        '<p class="text-center text-sm" style="color:#55645a">The check-in questions could not be loaded.</p>';
      return;
    }

    if (state.quiz.completed && state.quiz.answers.length === quizQuestions.length) {
      renderQuizResult();
      return;
    }

    const index = Math.min(state.quiz.answers.length, quizQuestions.length - 1);
    const question = quizQuestions[index];
    const options = Array.isArray(question.options) ? question.options : [];
    const total = quizQuestions.length;

    const dots = quizQuestions
      .map((_, dotIndex) => {
        let className = "quiz-dot";
        if (dotIndex < state.quiz.answers.length) className += " done";
        if (dotIndex === index) className += " current";
        return '<span class="' + className + '"></span>';
      })
      .join("");

    card.innerHTML =
      '<div class="question-enter">' +
      '<div class="flex items-center justify-between gap-4">' +
      '<span class="eyebrow">Question ' +
      (index + 1) +
      " of " +
      total +
      "</span>" +
      '<div class="quiz-dots" aria-hidden="true">' +
      dots +
      "</div>" +
      "</div>" +
      '<h2 class="display mt-5" style="font-size: clamp(1.5rem, 5vw, 1.8rem); color: #1b2b22;">' +
      escapeHtml(question.question) +
      "</h2>" +
      '<div class="options-list" role="group" aria-label="Answer choices">' +
      options
        .map(
          (option, optionIndex) =>
            '<button type="button" class="option-btn" data-answer="' +
            optionIndex +
            '">' +
            '<span class="opt-key" aria-hidden="true">' +
            String.fromCharCode(65 + optionIndex) +
            "</span>" +
            '<span class="flex-1">' +
            escapeHtml(option.label) +
            "</span>" +
            '<span class="opt-arrow" aria-hidden="true">→</span>' +
            "</button>"
        )
        .join("") +
      "</div>" +
      '<div class="flex items-center justify-between mt-6 min-h-[24px]">' +
      '<button type="button" class="back-link" data-quiz-back ' +
      (index === 0 ? 'style="visibility:hidden;letter-spacing:.12em"' : 'style="letter-spacing:.12em"') +
      ">← Back</button>" +
      '<span class="text-[9px] font-semibold uppercase tracking-[0.18em]" style="color:#9aa49c">choose one</span>' +
      "</div>" +
      "</div>";
  }

  function answerQuestion(optionIndex) {
    const index = state.quiz.answers.length;
    const question = quizQuestions[index];
    if (!question || !question.options || !question.options[optionIndex]) return;
    if (state.quiz.completed) return;

    state.quiz.answers[index] = optionIndex;

    const isLast = state.quiz.answers.length === quizQuestions.length;
    if (isLast) {
      state.quiz.completed = true;
      state.quiz.acknowledged = false;
    }
    saveQuiz();

    const selected = $('.option-btn[data-answer="' + optionIndex + '"]');
    if (selected) selected.classList.add("selected");
    $$(".option-btn").forEach((button) => {
      button.disabled = true;
    });

    window.setTimeout(
      () => {
        if (isLast) renderQuizResult();
        else renderQuiz();
      },
      reduceMotion ? 80 : 260
    );
  }

  function renderQuizResult() {
    const card = $("#quizCard");
    if (!card) return;

    const max = quizMaxScore();
    const score = quizScore();
    const ratio = max > 0 ? score / max : 1;
    const tier = ratio >= 0.8 ? "high" : ratio >= 0.45 ? "mid" : "low";
    const fallbackLow = {
      title: "Take It Slow, Michie",
      body: "It's completely okay to feel tired, heavy, or out of sync sometimes. Be gentle with yourself — brighter days are ahead."
    };
    const fallbackHigh = {
      title: "Love Seeing That Momentum",
      body: "It's really encouraging to see you finding your rhythm. Keep honoring your pace and celebrating the quiet wins."
    };
    const message =
      (CONFIG.quizResultMessages && CONFIG.quizResultMessages[tier]) ||
      (tier === "low" ? fallbackLow : fallbackHigh);

    card.innerHTML =
      '<div class="result-enter text-center py-2">' +
      '<div class="result-mark mx-auto" aria-hidden="true">✦</div>' +
      '<p class="eyebrow mt-5">your check-in</p>' +
      '<h2 class="display mt-3" style="font-size: clamp(1.9rem, 6vw, 2.35rem); color: #1b2b22;">' +
      escapeHtml(message.title) +
      "</h2>" +
      '<p class="mt-4 mx-auto max-w-md" style="font-size: .95rem; line-height: 1.85; color: #55645a;">' +
      escapeHtml(message.body) +
      "</p>" +
      '<button type="button" class="btn btn-gold w-full sm:w-auto mt-7 px-12" data-continue>Continue</button>' +
      '<p class="mt-5 text-[9px] font-semibold uppercase tracking-[0.18em]" style="color:#a3aca5">no score, no pressure</p>' +
      "</div>";
  }

  function resetQuiz() {
    state.quiz = { answers: [], completed: false, acknowledged: false };
    saveQuiz();
    renderQuiz();
  }

  /* ------------------------------------------------------------------ *
   *  Step 2 — choice hub & birthday lock
   * ------------------------------------------------------------------ */
  const LOCK_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"></rect><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"></path><circle cx="12" cy="15.4" r="1.2" fill="currentColor" stroke="none"></circle></svg>';

  function renderBirthdayCard() {
    const host = $("#birthdayCard");
    if (!host) return;

    if (isBirthdayUnlocked()) {
      host.innerHTML =
        '<button class="gift-card" type="button" data-gift="birthday">' +
        '<span class="gift-icon" aria-hidden="true">🎂</span>' +
        (PREVIEW
          ? '<span class="preview-chip">Preview</span>'
          : '<span class="gift-kicker">unlocked</span>') +
        '<span class="block mt-4 display" style="font-size:1.55rem;color:#1b2b22;">Birthday Gift</span>' +
        '<span class="block mt-2 text-sm leading-relaxed" style="color:#5b6a60;">Five letters, one photo, and a final message from Ian.</span>' +
        '<span class="gift-cta">Open gift <span aria-hidden="true">→</span></span>' +
        "</button>";
      return;
    }

    const shortDate = escapeHtml(formatUnlockDate());
    const longDate = escapeHtml(formatUnlockDateLong());

    host.innerHTML =
      '<button class="gift-card locked" type="button" data-gift="birthday" aria-label="Birthday gift, unlocks on ' +
      longDate +
      '">' +
      '<span class="gift-icon" aria-hidden="true">🎂</span>' +
      '<span class="lock-badge" aria-hidden="true">' +
      LOCK_ICON_SVG +
      "</span>" +
      '<span class="unlock-badge">Unlocks on ' +
      shortDate +
      "</span>" +
      '<span class="block mt-4 display" style="font-size:1.55rem;color:#1b2b22;">Birthday Gift</span>' +
      '<span class="block mt-2 text-sm leading-relaxed" style="color:#5b6a60;">A birthday surprise, sealed until ' +
      shortDate +
      ".</span>" +
      '<span class="countdown" aria-label="Countdown to unlock">' +
      '<span class="count-box"><b data-cd="days">00</b><span>Days</span></span>' +
      '<span class="count-box"><b data-cd="hours">00</b><span>Hours</span></span>' +
      '<span class="count-box"><b data-cd="minutes">00</b><span>Minutes</span></span>' +
      '<span class="count-box"><b data-cd="seconds">00</b><span>Seconds</span></span>' +
      "</span>" +
      '<span class="unlock-date">Opens ' +
      longDate +
      "</span>" +
      '<span class="gift-cta" style="color:#8b7a58;">Locked for now <span aria-hidden="true">✦</span></span>' +
      "</button>";

    updateCountdown();
  }

  function updateCountdown() {
    const target = birthdayUnlockDate();
    const remaining = target.getTime() - Date.now();

    const values = {
      days: Math.max(0, Math.floor(remaining / 86400000)),
      hours: Math.max(0, Math.floor((remaining % 86400000) / 3600000)),
      minutes: Math.max(0, Math.floor((remaining % 3600000) / 60000)),
      seconds: Math.max(0, Math.floor((remaining % 60000) / 1000))
    };

    $$("[data-cd]").forEach((node) => {
      const unit = node.getAttribute("data-cd");
      if (unit && Object.prototype.hasOwnProperty.call(values, unit)) {
        node.textContent = pad2(values[unit]);
      }
    });
  }

  let wasLocked = !isBirthdayUnlocked();

  function tickBirthdayLock() {
    if (isBirthdayUnlocked()) {
      if (wasLocked) {
        wasLocked = false;
        renderBirthdayCard();
        toast("The Birthday Gift is unlocked now 🎂");
      }
      return;
    }
    updateCountdown();
  }

  /* ------------------------------------------------------------------ *
   *  Letters — shared rendering
   * ------------------------------------------------------------------ */
  function letterCardHTML(letter, index, collection, read, locked) {
    const special = Boolean(letter.isSpecial);
    const number = pad2(index + 1);
    const hint = locked ? "Locked · enter code" : read ? "Open again" : "Tap to open";
    return (
      '<button type="button" class="letter-card' +
      (special ? " special" : "") +
      (locked ? " locked-special" : "") +
      '" data-letter="' +
      index +
      '" data-collection="' +
      collection +
      '" aria-label="' +
      (locked ? "Locked letter: " : "Open letter: ") +
      escapeHtml(letter.title) +
      '">' +
      '<span class="envelope">' +
      (special ? '<span class="special-star" aria-hidden="true">✦</span>' : "") +
      (read ? '<span class="read-badge">Read ✓</span>' : "") +
      '<span class="seal" aria-hidden="true">' +
      (special ? (locked ? "🔒" : "✦") : number) +
      "</span>" +
      "</span>" +
      '<span class="letter-meta">' +
      '<span class="letter-title">' +
      escapeHtml(letter.title) +
      "</span>" +
      '<span class="letter-hint">' +
      hint +
      "</span>" +
      "</span>" +
      "</button>"
    );
  }

  function renderChristmasLetters() {
    const grid = $("#christmasGrid");
    const specialHost = $("#christmasSpecial");
    if (!grid || !specialHost) return;

    const normalLetters = [];
    christmasLetters.forEach((letter, index) => {
      if (!letter.isSpecial) normalLetters.push({ letter, index });
    });

    grid.innerHTML = normalLetters
      .map(({ letter, index }) =>
        '<div class="letter-slot">' +
        letterCardHTML(letter, index, "christmas", state.read.christmas.has(index)) +
        "</div>"
      )
      .join("");

    const specialIndex = christmasLetters.findIndex((letter) => letter.isSpecial);
    if (specialIndex >= 0) {
      const specialLetter = christmasLetters[specialIndex];
      specialHost.innerHTML =
        '<div class="special-slot">' +
        letterCardHTML(
          specialLetter,
          specialIndex,
          "christmas",
          state.read.christmas.has(specialIndex),
          !state.specialUnlocked
        ) +
        "</div>";
    } else {
      specialHost.innerHTML = "";
    }
  }

  function renderBirthdayLetters() {
    const top = $("#birthdayTop");
    const bottom = $("#birthdayBottom");
    if (!top || !bottom) return;

    const slot = (letter, index) =>
      '<div class="letter-slot">' +
      letterCardHTML(letter, index, "birthday", state.read.birthday.has(index)) +
      "</div>";

    top.innerHTML = birthdayLetters
      .slice(0, 2)
      .map((letter, index) => slot(letter, index))
      .join("");

    bottom.innerHTML = birthdayLetters
      .slice(2)
      .map((letter, index) => slot(letter, index + 2))
      .join("");
  }

  function refreshCardReadState(collection, index) {
    const card = document.querySelector(
      '.letter-card[data-collection="' + collection + '"][data-letter="' + index + '"]'
    );
    if (!card) return;

    if (!card.querySelector(".read-badge")) {
      const badge = document.createElement("span");
      badge.className = "read-badge";
      badge.textContent = "Read ✓";
      const envelope = card.querySelector(".envelope");
      if (envelope) envelope.appendChild(badge);
    }

    const hint = card.querySelector(".letter-hint");
    if (hint) hint.textContent = "Open again";
  }

  function specialExplainerHTML() {
    const source = String(CONFIG.firstConversationPhoto || "./first_conversation.png").trim();
    let safeSource = "";
    try {
      safeSource = encodeURI(source);
    } catch (error) {
      safeSource = "";
    }
    const caption = escapeHtml(
      String(CONFIG.firstConversationCaption || "December 26, 2025 — the start of our conversation.")
    );
    const note = escapeHtml(
      String(
        CONFIG.firstConversationNote ||
          "The code 26 comes from the very first day we talked: December 26, 2025."
      )
    );

    return (
      '<div class="special-explainer">' +
      '<figure class="special-photo">' +
      '<div class="special-photo-frame">' +
      '<div class="special-photo-fallback' +
      (safeSource ? " hidden" : "") +
      '">' +
      '<span aria-hidden="true">✦</span>' +
      "<p>first_conversation.png</p>" +
      "</div>" +
      (safeSource
        ? '<img src="' +
          escapeHtml(safeSource) +
          '" alt="Screenshot of the first conversation" loading="lazy" />'
        : "") +
      "</div>" +
      "<figcaption>" +
      caption +
      "</figcaption>" +
      "</figure>" +
      '<div class="special-note">' +
      "<strong>Why the code 26?</strong> " +
      note +
      "</div>" +
      "</div>"
    );
  }

  function bindSpecialExplainer(host) {
    if (!host) return;
    host.querySelectorAll(".special-photo img").forEach((image) => {
      const frame = image.closest(".special-photo-frame");
      const fallback = frame ? frame.querySelector(".special-photo-fallback") : null;
      const showFallback = () => {
        image.classList.add("hidden");
        if (fallback) fallback.classList.remove("hidden");
      };
      image.addEventListener("error", showFallback);
      if (image.complete && image.naturalWidth === 0) showFallback();
    });
  }

  function mountSpecialExplainer(host) {
    if (!host) return;
    host.innerHTML = specialExplainerHTML();
    bindSpecialExplainer(host);
  }

  function openCodeModal(trigger) {
    const modal = $("#codeModal");
    if (!modal) return;

    const clue = $("#codeClue");
    if (clue) clue.textContent = CONFIG.specialClue || "Enter the two-digit code.";
    const extra = $("#codeExtraClue");
    if (extra) {
      const show = state.specialAttempts >= 2 && Boolean(CONFIG.specialExtraClue);
      extra.textContent = CONFIG.specialExtraClue || "";
      extra.classList.toggle("hidden", !show);
    }
    const error = $("#codeError");
    if (error) error.textContent = "";
    const input = $("#codeInput");
    if (input) input.value = "";

    if (trigger) state.lastFocused = trigger;
    openModal("codeModal", trigger);
    window.setTimeout(() => {
      const scroll = modal.querySelector(".modal-scroll");
      if (scroll) scroll.scrollTop = 0;
      if (input) input.focus({ preventScroll: true });
    }, 160);
  }

  function submitSpecialCode() {
    const input = $("#codeInput");
    if (!input) return;

    const code = input.value.replace(/\D/g, "").slice(0, 2);
    const expected = String(CONFIG.specialMessageCode || "").trim();
    const error = $("#codeError");
    const extra = $("#codeExtraClue");

    if (!code) {
      if (error) error.textContent = "Type the two digits first.";
      return;
    }

    if (code === expected) {
      state.specialUnlocked = true;
      safeSet(STORAGE.special, "1");
      closeModal("codeModal");
      renderChristmasLetters();
      const specialIndex = christmasLetters.findIndex((letter) => letter.isSpecial);
      if (specialIndex >= 0) {
        const card = document.querySelector(
          '.letter-card[data-collection="christmas"][data-letter="' + specialIndex + '"]'
        );
        openLetter("christmas", specialIndex, card);
      }
      toast("Special message unlocked ✦");
      return;
    }

    state.specialAttempts += 1;
    input.value = "";
    if (error) {
      error.classList.remove("shake");
      void error.offsetWidth;
      error.classList.add("shake");
      error.textContent =
        state.specialAttempts >= 2
          ? "Not quite — here's one more hint below."
          : "Not quite. Try again.";
    }
    if (extra) {
      const show = state.specialAttempts >= 2 && Boolean(CONFIG.specialExtraClue);
      extra.textContent = CONFIG.specialExtraClue || "";
      extra.classList.toggle("hidden", !show);
    }
    input.focus();
  }

  function openLetter(collection, index, trigger) {
    const letters = collection === "christmas" ? christmasLetters : birthdayLetters;
    const letter = letters[index];
    if (!letter) return;

    const isSpecial = collection === "christmas" && Boolean(letter.isSpecial);
    if (isSpecial && !state.specialUnlocked) {
      openCodeModal(trigger);
      return;
    }

    state.read[collection].add(index);
    saveRead(collection);
    refreshCardReadState(collection, index);

    if (collection === "birthday" && index === birthdayLetters.length - 1) {
      state.pendingIanReveal = true;
    }

    const eyebrow = $("#letterEyebrow");
    const title = $("#letterTitle");
    const body = $("#letterBody");

    if (eyebrow) {
      const collectionName = collection === "christmas" ? "Christmas" : "Birthday";
      eyebrow.textContent =
        collectionName +
        " letter · " +
        pad2(index + 1) +
        " of " +
        pad2(letters.length);
    }
    if (title) title.textContent = letter.title || "A little note";
    if (body) {
      const paragraphs = String(letter.content || "")
        .split(/\n{2,}/)
        .map((paragraph) => "<p>" + escapeHtml(paragraph) + "</p>")
        .join("");
      const success =
        isSpecial && state.specialUnlocked
          ? '<p class="special-success">' +
            escapeHtml(CONFIG.specialUnlockedMessage || "Unlocked!") +
            "</p>"
          : "";
      body.innerHTML =
        success + (isSpecial ? specialExplainerHTML() : "") + paragraphs;
      if (isSpecial) bindSpecialExplainer(body);
    }

    if (trigger) state.lastFocused = trigger;
    openModal("letterModal", trigger);
  }

  /* ------------------------------------------------------------------ *
   *  Birthday Polaroid & sticky note
   * ------------------------------------------------------------------ */
  function fallbackPhotoSVG() {
    return (
      '<svg viewBox="0 0 400 500" role="img" aria-label="A soft illustration with a gold monogram" preserveAspectRatio="xMidYMid slice">' +
      "<defs>" +
      '<linearGradient id="photoFallbackBg" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fdf0e7"/>' +
      '<stop offset="0.55" stop-color="#f7d9cf"/>' +
      '<stop offset="1" stop-color="#eec0b4"/>' +
      "</linearGradient>" +
      '<radialGradient id="photoFallbackGlow" cx="0.5" cy="0.4" r="0.6">' +
      '<stop offset="0" stop-color="#fffaf2" stop-opacity="0.95"/>' +
      '<stop offset="1" stop-color="#fffaf2" stop-opacity="0"/>' +
      "</radialGradient>" +
      "</defs>" +
      '<rect width="400" height="500" fill="url(#photoFallbackBg)"/>' +
      '<rect width="400" height="500" fill="url(#photoFallbackGlow)"/>' +
      '<circle cx="200" cy="232" r="96" fill="none" stroke="#c9a13b" stroke-width="1.4" opacity="0.7"/>' +
      '<circle cx="200" cy="232" r="80" fill="#fff8ef" opacity="0.5"/>' +
      '<text x="200" y="262" text-anchor="middle" font-family="Playfair Display, Georgia, serif" font-size="98" font-weight="600" fill="#a97f45">M</text>' +
      '<g fill="#c9a13b" opacity="0.85">' +
      '<path d="M200 74l3.5 12.5L216 90l-12.5 3.5L200 106l-3.5-12.5L184 90l12.5-3.5z"/>' +
      '<path d="M312 300l2.2 7.8 7.8 2.2-7.8 2.2-2.2 7.8-2.2-7.8-7.8-2.2 7.8-2.2z" opacity="0.8"/>' +
      '<path d="M92 340l1.8 6.2 6.2 1.8-6.2 1.8-1.8 6.2-1.8-6.2-6.2-1.8 6.2-1.8z" opacity="0.7"/>' +
      "</g>" +
      '<g fill="#ffffff" opacity="0.75">' +
      '<circle cx="118" cy="150" r="3.2"/><circle cx="322" cy="128" r="2.4"/>' +
      '<circle cx="300" cy="408" r="3"/><circle cx="86" cy="250" r="2.4"/>' +
      "</g>" +
      "</svg>"
    );
  }

  function renderBirthdayPolaroid() {
    const host = $("#birthdayPolaroid");
    if (!host) return;

    const photoUrl = String(CONFIG.centerPhotoUrl || "").trim();
    const caption = String(CONFIG.centerPhotoCaption || "").trim();
    const captionHTML = caption
      ? '<p class="polaroid-caption">' + escapeHtml(caption) + "</p>"
      : "";

    host.innerHTML =
      '<figure class="polaroid">' +
      '<div class="photo-frame">' +
      fallbackPhotoSVG() +
      (photoUrl
        ? '<img id="centerPhoto" src="' +
          escapeHtml(encodeURI(photoUrl)) +
          '" alt="A photo for Michie" loading="lazy" />'
        : "") +
      "</div>" +
      captionHTML +
      "</figure>";

    if (photoUrl) {
      const image = $("#centerPhoto");
      if (image) {
        image.addEventListener("error", () => {
          image.remove();
        });
        image.addEventListener("load", () => {
          image.style.opacity = "1";
        });
        image.style.opacity = "0";
        image.style.transition = "opacity .6s ease";
        if (image.complete && image.naturalWidth > 0) image.style.opacity = "1";
      }
    }
  }

  function renderBirthdayStickyNote() {
    const host = $("#birthdayNote");
    if (!host) return;
    const note = String(CONFIG.birthdayPlayfulNote || "").trim();
    host.innerHTML = note
      ? '<div class="sticky-note">' + escapeHtml(note) + "</div>"
      : "";
  }

  /* ------------------------------------------------------------------ *
   *  Bell slide cards
   * ------------------------------------------------------------------ */
  function renderBells() {
    const label = escapeHtml(CONFIG.bellSlideLabel || "Ada pesen nih dari dia (Ian)");
    const message = escapeHtml(CONFIG.bellSlideMessage || "");

    $$(".bell-host").forEach((host) => {
      host.innerHTML =
        '<div class="bell-wrap">' +
        '<button type="button" class="bell-trigger" aria-expanded="false">' +
        '<span class="bell-emoji" aria-hidden="true">🔔</span>' +
        '<span class="flex-1 min-w-0">' +
        '<span class="bell-title">' +
        label +
        "</span>" +
        '<span class="bell-sub">Tap the bell to open</span>' +
        "</span>" +
        '<span class="bell-chev" aria-hidden="true">▾</span>' +
        "</button>" +
        '<div class="bell-panel">' +
        "<div>" +
        '<div class="bell-panel-inner">' +
        '<p class="bell-message">' +
        message +
        "</p>" +
        "</div>" +
        "</div>" +
        "</div>" +
        "</div>";
    });
  }

  /* ------------------------------------------------------------------ *
   *  Ambient sound — synthesized with the Web Audio API
   *  A soft warm pad plus occasional gentle chimes. Muted by default.
   * ------------------------------------------------------------------ */
  const Ambient = {
    ctx: null,
    master: null,
    chimeBus: null,
    started: false,
    timer: null,

    async start() {
      if (this.started) return;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Web Audio API unavailable");

      if (!this.ctx) {
        this.ctx = new AudioContextClass();
        this.build();
      }
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }

      this.started = true;
      const now = this.ctx.currentTime;
      const gain = this.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.exponentialRampToValueAtTime(0.85, now + 1.4);

      this.scheduleChime(1800);
    },

    build() {
      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.master = master;

      // Warm, low-passed pad.
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = "lowpass";
      padFilter.frequency.value = 960;
      padFilter.Q.value = 0.4;

      const padGain = ctx.createGain();
      padGain.gain.value = 0.065;
      padFilter.connect(padGain);
      padGain.connect(master);

      const padFrequencies = [130.81, 196.0, 261.63, 329.63];
      padFrequencies.forEach((frequency, index) => {
        const oscillator = ctx.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        oscillator.detune.value = (index - 1.5) * 3;

        const voiceGain = ctx.createGain();
        voiceGain.gain.value = index === 3 ? 0.18 : 0.26;

        const lfo = ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 0.045 + index * 0.013;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 0.06;
        lfo.connect(lfoGain);
        lfoGain.connect(voiceGain.gain);

        oscillator.connect(voiceGain);
        voiceGain.connect(padFilter);
        oscillator.start();
        lfo.start();
      });

      // A little echo for the chimes.
      const delay = ctx.createDelay(1.2);
      delay.delayTime.value = 0.38;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.26;
      const wet = ctx.createGain();
      wet.gain.value = 0.38;
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);

      const chimeBus = ctx.createGain();
      chimeBus.gain.value = 0.5;
      chimeBus.connect(master);
      chimeBus.connect(delay);
      this.chimeBus = chimeBus;
    },

    chime(frequency) {
      if (!this.ctx || !this.chimeBus) return;
      const ctx = this.ctx;
      const start = ctx.currentTime + 0.02;
      const partials = [
        { multiple: 1, peak: 0.14, type: "sine" },
        { multiple: 2, peak: 0.035, type: "triangle" },
        { multiple: 2.99, peak: 0.018, type: "sine" }
      ];

      partials.forEach((partial) => {
        const oscillator = ctx.createOscillator();
        oscillator.type = partial.type;
        oscillator.frequency.value = frequency * partial.multiple;

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(partial.peak, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 4.2);

        oscillator.connect(gain);
        gain.connect(this.chimeBus);
        oscillator.start(start);
        oscillator.stop(start + 4.5);
      });
    },

    scheduleChime(delayMs) {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        if (!this.started) return;
        const notes = [523.25, 587.33, 659.25, 783.99, 880.0];
        this.chime(notes[Math.floor(Math.random() * notes.length)]);
        this.scheduleChime(4600 + Math.random() * 5600);
      }, typeof delayMs === "number" ? delayMs : 5000);
    },

    stop() {
      this.started = false;
      window.clearTimeout(this.timer);
      if (!this.ctx || !this.master) return;

      const now = this.ctx.currentTime;
      const gain = this.master.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.exponentialRampToValueAtTime(0.0001, now + 0.8);

      window.setTimeout(() => {
        if (!this.started && this.ctx && this.ctx.state === "running") {
          this.ctx.suspend().catch(() => {});
        }
      }, 1000);
    }
  };

  function setSoundUI(on) {
    const button = $("#soundBtn");
    if (!button) return;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.title = on ? "Mute ambient sound" : "Play ambient sound";
    const onIcon = $("#soundOnIcon");
    const offIcon = $("#soundOffIcon");
    if (onIcon) onIcon.classList.toggle("hidden", !on);
    if (offIcon) offIcon.classList.toggle("hidden", on);
  }

  /* ------------------------------------------------------------------ *
   *  Music — YouTube IFrame API + direct audio files
   * ------------------------------------------------------------------ */
  const musicPlayers = [];
  let ytApiPromise = null;
  let ytController = null;

  function pauseAllMusic() {
    if (ytController) ytController.pause();
    musicPlayers.forEach((player) => {
      if (player && player.kind !== "youtube" && typeof player.pause === "function") {
        player.pause();
      }
    });
  }

  function youtubeVideoId(url) {
    const value = String(url || "").trim();
    if (!value) return null;

    // Short links: youtu.be/<11-char id>?si=...
    let match = value.match(/youtu\.be\/([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i);
    if (match) return match[1];

    // Full links: /watch?v=<id>&..., /embed/<id>, /shorts/<id>, /live/<id>, /v/<id>
    match = value.match(
      /(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/)([A-Za-z0-9_-]{11})(?:[?&#/]|$)/i
    );
    return match ? match[1] : null;
  }

  function loadYouTubeAPI() {
    if (window.YT && typeof window.YT.Player === "function") return Promise.resolve(true);
    if (ytApiPromise) return ytApiPromise;

    ytApiPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof previous === "function") {
          try {
            previous();
          } catch (error) {
            /* ignore */
          }
        }
        finish(true);
      };

      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        script.onerror = () => finish(false);
        document.head.appendChild(script);
      }

      window.setTimeout(() => finish(Boolean(window.YT && window.YT.Player)), 10000);
    });

    return ytApiPromise;
  }

  /*
   * One shared YouTube player for all three songs.
   * It lives in #ytPlayerHost (visible in the DOM, never display:none),
   * gets initialised as soon as the IFrame API reports ready, and any play
   * request that arrives early is queued until onReady fires.
   */
  function createYouTubeController() {
    const host = $("#ytPlayerHost");
    const mount = $("#ytGlobalPlayer");
    if (!host || !mount) return null;

    const controller = {
      player: null,
      ready: false,
      pending: null,
      activeKey: null,
      currentVideoId: null,
      failed: false
    };

    function notify(key, playing) {
      musicPlayers.forEach((entry) => {
        if (!entry || entry.kind !== "youtube") return;
        entry.setPlaying(Boolean(playing) && entry.key === key);
      });
    }

    function startPending() {
      if (!controller.player || !controller.ready || !controller.pending) return;
      const request = controller.pending;
      controller.pending = null;
      controller.activeKey = request.key;
      controller.currentVideoId = request.videoId;
      try {
        controller.player.loadVideoById(request.videoId);
        controller.player.playVideo();
      } catch (error) {
        controller.fail();
      }
    }

    controller.fail = (code) => {
      const failedKey = controller.activeKey;
      controller.activeKey = null;
      controller.currentVideoId = null;
      notify(null, false);
      musicPlayers.forEach((entry) => {
        if (
          entry &&
          entry.kind === "youtube" &&
          entry.key === failedKey &&
          typeof entry.onPlayerError === "function"
        ) {
          entry.onPlayerError(code);
        }
      });
      // Never lock the shared player forever — another song may still work.
      controller.failed = false;
    };

    controller.play = (key, videoId) => {
      if (!videoId) return false;

      controller.activeKey = key;

      if (controller.ready && controller.player) {
        if (controller.currentVideoId === videoId) {
          try {
            controller.player.playVideo();
          } catch (error) {
            /* ignore */
          }
        } else {
          controller.pending = { key: key, videoId: videoId };
          startPending();
        }
        return true;
      }

      // Not ready yet — queue and make sure the API/player is on its way.
      controller.pending = { key: key, videoId: videoId };
      buildPlayer();
      return true;
    };

    controller.pause = () => {
      controller.pending = null;
      controller.activeKey = null;
      if (controller.player && controller.ready && typeof controller.player.pauseVideo === "function") {
        try {
          controller.player.pauseVideo();
        } catch (error) {
          /* ignore */
        }
      }
      notify(null, false);
    };

    function buildPlayer() {
      if (controller.player || controller.failed) return;

      if (!(window.YT && typeof window.YT.Player === "function")) {
        loadYouTubeAPI().then((ok) => {
          if (!ok) {
            controller.fail();
            return;
          }
          buildPlayer();
        });
        return;
      }

      mount.innerHTML = "";
      const initialVideoId =
        (controller.pending && controller.pending.videoId) ||
        youtubeVideoId(CONFIG.christmasAudioUrl) ||
        youtubeVideoId(CONFIG.birthdayAudioUrl) ||
        youtubeVideoId(CONFIG.ianMessageAudioUrl);

      const options = {
        width: 200,
        height: 200,
        videoId: initialVideoId || undefined,
        playerVars: {
          autoplay: 0,
          controls: 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1
        },
        events: {
          onReady: () => {
            controller.ready = true;
            if (controller.pending) startPending();
          },
          onStateChange: (event) => {
            const playerState = window.YT && window.YT.PlayerState;
            if (!playerState) return;
            if (event.data === playerState.PLAYING || event.data === playerState.BUFFERING) {
              notify(controller.activeKey, true);
            } else if (
              event.data === playerState.PAUSED ||
              event.data === playerState.ENDED
            ) {
              notify(null, false);
            }
          },
          onError: (event) => controller.fail(event.data)
        }
      };

      if (initialVideoId) {
        controller.currentVideoId = initialVideoId;
      }

      try {
        controller.player = new window.YT.Player("ytGlobalPlayer", options);
      } catch (error) {
        controller.fail();
      }
    }

    // Warm the API and the player up ahead of the first tap.
    buildPlayer();

    return controller;
  }

  function ensureYouTubeController() {
    if (!ytController) ytController = createYouTubeController();
    return ytController;
  }

  const MUSIC_PLAY_ICON =
    '<svg class="icon-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"></path></svg>';
  const MUSIC_PAUSE_ICON =
    '<svg class="icon-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"></path></svg>';
  const MUSIC_OPEN_ICON =
    '<svg class="icon-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5h6v6h-2V8.4l-5.3 5.3-1.4-1.4L15.6 7H13z" fill="currentColor"></path><path d="M6 6h5v2H8v8h8v-3h2v5H6z" fill="currentColor"></path></svg>';

  function renderMusic(host, options) {
    if (!host) return;
    const url = String(options.url || "").trim();
    if (!url) {
      host.innerHTML = "";
      return;
    }

    const videoId = youtubeVideoId(url);
    const isYouTube = Boolean(videoId);

    host.innerHTML =
      '<div class="music-card" data-music-key="' +
      escapeHtml(options.key) +
      '">' +
      '<button class="music-play" type="button" aria-label="Play ' +
      escapeHtml(options.title) +
      '" aria-pressed="false">' +
      MUSIC_PLAY_ICON +
      MUSIC_PAUSE_ICON +
      MUSIC_OPEN_ICON +
      "</button>" +
      '<span class="music-meta">' +
      '<span class="music-kicker">' +
      escapeHtml(options.kicker || "song") +
      "</span>" +
      '<span class="music-title">' +
      escapeHtml(options.title) +
      "</span>" +
      "</span>" +
      '<span class="music-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      "</div>";

    const card = host.querySelector(".music-card");
    const button = host.querySelector(".music-play");
    if (!card || !button) return;

    const entry = {
      key: options.key,
      kind: isYouTube ? "youtube" : "audio",
      audio: null,
      playing: false,
      unavailable: false,
      videoId: videoId
    };

    const setPlaying = (playing) => {
      entry.playing = playing;
      card.classList.toggle("is-playing", playing);
      button.setAttribute("aria-pressed", playing ? "true" : "false");
      button.setAttribute(
        "aria-label",
        entry.unavailable
          ? "Open " + String(options.title || "song") + " on YouTube"
          : (playing ? "Pause " : "Play ") + String(options.title || "song")
      );
    };

    const pause = () => {
      if (isYouTube) {
        if (ytController) ytController.pause();
        else setPlaying(false);
        return;
      }
      if (entry.audio) {
        try {
          entry.audio.pause();
        } catch (error) {
          /* ignore */
        }
      }
      setPlaying(false);
    };

    entry.pause = pause;
    entry.setPlaying = setPlaying;

    const openOnYouTube = () => {
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) toast("Your browser blocked the new tab — the link is below the card.");
    };

    // Some videos are blocked from third-party embeds by their owners. When
    // that happens the card says so plainly and the button opens the song
    // on YouTube instead of retrying an embed that can never work.
    const showFallback = (message, linkText) => {
      let note = host.querySelector(".music-note");
      if (!note) {
        note = document.createElement("p");
        note.className = "music-note";
        host.appendChild(note);
      }

      note.textContent = "";

      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent =
        linkText || (isYouTube ? "open it on YouTube ↗" : "open the audio file ↗");

      note.appendChild(
        document.createTextNode(message || "This one couldn't play here — ")
      );
      note.appendChild(link);
    };

    const markUnavailable = (message, linkText) => {
      entry.unavailable = true;
      card.classList.add("is-unavailable");
      setPlaying(false);
      showFallback(
        message || "This one only plays on YouTube — ",
        linkText || "open it there ↗"
      );
    };

    // YouTube refuses embeds that arrive without an HTTP referrer (error 153),
    // which is exactly what happens when someone double-clicks index.html.
    const openedAsFile = window.location.protocol === "file:";

    entry.onPlayerError = (code) => {
      setPlaying(false);

      const embedBlocked = code === 101 || code === 150;
      const noReferrer = code === 153;

      if (embedBlocked) {
        markUnavailable();
      } else if (noReferrer && isYouTube) {
        markUnavailable(
          openedAsFile
            ? "Opened as a file, so songs only play on the web — "
            : "This song can only play on a live page — ",
          "open it on YouTube ↗"
        );
      } else {
        showFallback();
      }

      if (!entry.errorShown) {
        entry.errorShown = true;
        toast(
          embedBlocked
            ? "This song only plays on YouTube — tap the card to open it."
            : noReferrer && openedAsFile
              ? "Songs can't play from a local file — tap the card to open it on YouTube."
              : "This song can't play here — you can open it on YouTube."
        );
      }
    };
    musicPlayers.push(entry);

    const pauseOthers = () => {
      musicPlayers.forEach((other) => {
        if (other !== entry && other.playing) other.pause();
      });
    };

    button.addEventListener("click", async () => {
      if (entry.unavailable) {
        openOnYouTube();
        return;
      }

      if (entry.playing) {
        pause();
        return;
      }

      pauseOthers();

      if (isYouTube) {
        const controller = ensureYouTubeController();
        if (!controller) {
          showFallback();
          toast("The song player couldn't load — you can open it on YouTube.");
          return;
        }

        // One shared player: loadVideoById + playVideo handles all 3 songs.
        const started = controller.play(options.key, videoId);
        if (!started) {
          setPlaying(false);
          showFallback();
          toast("The song player couldn't load — you can open it on YouTube.");
        }
        return;
      }

      // Direct audio file.
      if (!entry.audio) {
        entry.audio = new Audio(url);
        entry.audio.preload = "auto";
        entry.audio.addEventListener("ended", () => setPlaying(false));
        entry.audio.addEventListener("pause", () => setPlaying(false));
        entry.audio.addEventListener("play", () => setPlaying(true));
        entry.audio.addEventListener("error", () => {
          setPlaying(false);
          showFallback();
          toast("This audio file couldn't play.");
        });
      }

      try {
        await entry.audio.play();
        setPlaying(true);
      } catch (error) {
        setPlaying(false);
        toast("Tap again to allow the song to play.");
      }
    });
  }

  /* ------------------------------------------------------------------ *
   *  Music tab — YouTube watch/playlist view
   * ------------------------------------------------------------------ */
  const MusicTab = (function () {
    const tracks = [
      {
        key: "christmas",
        url: CONFIG.christmasAudioUrl,
        title: CONFIG.christmasAudioTitle || "Christmas song",
        kicker: "christmas song"
      },
      {
        key: "birthday",
        url: CONFIG.birthdayAudioUrl,
        title: CONFIG.birthdayAudioTitle || "Birthday song",
        kicker: "birthday song"
      },
      {
        key: "ian",
        url: CONFIG.ianMessageAudioUrl,
        title: CONFIG.ianMessageAudioTitle || "A song for you",
        kicker: "ian's song"
      }
    ].filter((track) => String(track.url || "").trim());

    let current = 0;
    let playing = false;
    let built = false;

    const thumbUrl = (id) =>
      id ? "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg" : "";

    function renderMeta() {
      const track = tracks[current];
      if (!track) return;

      const title = $("#musicNowTitle");
      const kicker = $("#musicNowKicker");
      const link = $("#musicOpenLink");
      const note = $("#musicEmbedNote");

      if (title) title.textContent = track.title;
      if (kicker) kicker.textContent = playing ? "now playing" : "selected track";
      if (link) {
        link.href = track.url;
        link.setAttribute("aria-label", "Open " + track.title + " on YouTube");
      }
      if (note) {
        note.classList.add("hidden");
        note.textContent = "";
      }
    }

    function renderStage() {
      const mount = $("#musicEmbed");
      const track = tracks[current];
      if (!mount || !track) return;

      mount.innerHTML = "";
      const id = youtubeVideoId(track.url);

      if (!playing) {
        mount.innerHTML =
          '<button class="embed-poster" type="button" data-embed-play aria-label="Play ' +
          escapeHtml(track.title) +
          '">' +
          (id
            ? '<img src="' +
              escapeHtml(thumbUrl(id)) +
              '" alt="" decoding="async" />'
            : "") +
          '<span class="embed-shade" aria-hidden="true"></span>' +
          '<span class="embed-play-btn" aria-hidden="true">' +
          MUSIC_PLAY_ICON +
          "</span>" +
          '<span class="embed-poster-label">Play on this page</span>' +
          "</button>";
        return;
      }

      if (!id) {
        playing = false;
        const note = $("#musicEmbedNote");
        if (note) {
          note.textContent = "This track is not a YouTube link, so open it from the button above.";
          note.classList.remove("hidden");
        }
        renderStage();
        return;
      }

      const iframe = document.createElement("iframe");
      iframe.src =
        "https://www.youtube-nocookie.com/embed/" +
        id +
        "?autoplay=1&rel=0&modestbranding=1&playsinline=1";
      iframe.title = track.title;
      iframe.loading = "lazy";
      iframe.allow =
        "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      iframe.allowFullscreen = true;
      iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      mount.appendChild(iframe);
    }

    function renderPlaylist() {
      const list = $("#musicPlaylist");
      if (!list) return;

      list.innerHTML = tracks
        .map((track, index) => {
          const id = youtubeVideoId(track.url);
          const active = index === current;
          return (
            '<li class="playlist-item' +
            (active ? " is-current" : "") +
            (active && playing ? " is-playing" : "") +
            '">' +
            '<button class="playlist-pick" type="button" data-track="' +
            index +
            '" aria-pressed="' +
            (active && playing ? "true" : "false") +
            '">' +
            '<span class="playlist-index">' +
            pad2(index + 1) +
            "</span>" +
            '<span class="playlist-thumb">' +
            (id
              ? '<img src="' + escapeHtml(thumbUrl(id)) + '" alt="" loading="lazy" decoding="async" />'
              : "") +
            '<span class="playlist-thumb-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
            "</span>" +
            '<span class="playlist-meta">' +
            '<span class="playlist-title">' +
            escapeHtml(track.title) +
            "</span>" +
            '<span class="playlist-kicker">' +
            escapeHtml(track.kicker) +
            "</span>" +
            "</span>" +
            '<span class="playlist-action" aria-hidden="true">' +
            (active && playing ? "Pause" : "Play") +
            "</span>" +
            "</button>" +
            "</li>"
          );
        })
        .join("");
    }

    function renderAll() {
      renderMeta();
      renderStage();
      renderPlaylist();
      built = true;
    }

    function select(index) {
      if (!tracks[index]) return;
      if (index === current && playing) {
        stop();
        return;
      }
      current = index;
      playing = true;
      renderAll();
    }

    function stop() {
      if (!tracks.length) return;
      playing = false;
      renderAll();
    }

    function activate() {
      if (!built) renderAll();
    }

    function bind() {
      const list = $("#musicPlaylist");
      if (list) {
        list.addEventListener("click", (event) => {
          const clicked = event.target instanceof Element ? event.target : null;
          if (!clicked) return;
          const pick = clicked.closest("[data-track]");
          if (!pick) return;
          select(Number(pick.getAttribute("data-track")));
        });
      }

      const mount = $("#musicEmbed");
      if (mount) {
        mount.addEventListener("click", (event) => {
          const clicked = event.target instanceof Element ? event.target : null;
          if (!clicked) return;
          if (clicked.closest("[data-embed-play]")) {
            playing = true;
            renderAll();
          }
        });
      }
    }

    return { activate, stop, select, bind, renderAll };
  })();

  /* ------------------------------------------------------------------ *
   *  One More Thing — rich particle layer, dodging button, slide showcase
   * ------------------------------------------------------------------ */
  const MEMORY_SLIDES = [
    {
      images: [
        "./hal_hal_kecil_tapi_aku_happy.png",
        "./hal_hal_kecil_tapi_aku_happy_2.png",
        "./hal_hal_kecil_tapi_aku_happy_3.png",
        "./stalk.png"
      ],
      caption:
        "This is where I first looked into your profile and saw your point of view, finding out you are a good person. Somehow, after continuing to chat with you, I took screenshots as small keepsakes of value, and conversing and communicating with you felt so smooth and easygoing, with your playful and endearing antics."
    },
    {
      images: [
        "./gift_dari_michie_1.jpg",
        "./gift_dari_michie_2.jpg",
        "./gift_dari_michie_3.jpg",
        "./gift_dari_michie_4.jpg",
        "./gift_dari_michie_5.jpg",
        "./gift_dari_michie_6.jpg"
      ],
      caption:
        "This is where you brought so much joy through the gifts you gave. Perhaps to others this is not much, yet for me it became vivid and clearly colorful."
    },
    {
      images: ["./gift_dari_michie_7.png", "./gift_dari_michie_8.png"],
      caption:
        "This is where I never expected you to give a Valentine gift like this—honestly, reading it made me laugh out loud unexpectedly. Even when things pass and new chapters or a new life ahead come for both of us, thank you for every effort and every moment we shared. Perhaps in another universe we align. Thank you once again—I will be waiting until the birthday lock opens, and whenever there are things you want to ask me, you are welcome to ask."
    }
  ];

  const DODGE_MESSAGES = [
    "klik tombolnya cepat",
    "yang bener mencetnya",
    "oke kali ini aku serius kok pencet nanti dia muncul"
  ];

  const MemoryFX = (function () {
    const canvas = $("#memoriesFx");
    if (!canvas) return { start() {}, stop() {} };

    const ctx = canvas.getContext("2d");
    const colors = ["#d4af37", "#f0d98a", "#f7a8c0", "#ffffff", "#c9a13b", "#f6d3dd"];
    let particles = [];
    let frameId = 0;
    let running = false;
    let lastTime = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const random = (min, max) => min + Math.random() * (max - min);

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function build() {
      const count = width < 560 ? 54 : 104;
      particles = [];
      for (let i = 0; i < count; i += 1) {
        const kind = i % 3 === 0 ? "star" : i % 3 === 1 ? "confetti" : "dot";
        particles.push({
          kind,
          x: random(0, width),
          y: random(0, height),
          size: kind === "confetti" ? random(4, 9) : random(2, 6),
          speed: random(0.18, 0.7),
          sway: random(0.15, 0.65),
          phase: random(0, Math.PI * 2),
          rot: random(0, Math.PI * 2),
          vr: random(-0.025, 0.025),
          alpha: random(0.28, 0.9),
          color: colors[Math.floor(Math.random() * colors.length)]
        });
      }
    }

    function drawStar(x, y, radius, rotation) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.beginPath();
      for (let point = 0; point < 8; point += 1) {
        const angle = (Math.PI / 4) * point;
        const r = point % 2 === 0 ? radius : radius * 0.38;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (point === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function draw(now) {
      if (!running) return;
      if (!width || !height) resize();

      const delta = Math.min(48, now - (lastTime || now)) / 16.67;
      lastTime = now;
      ctx.clearRect(0, 0, width, height);

      particles.forEach((particle) => {
        particle.y -= particle.speed * delta;
        particle.x += Math.sin(now / 1800 + particle.phase) * particle.sway * delta;
        particle.rot += particle.vr * delta;

        if (particle.y < -24) {
          particle.y = height + 20;
          particle.x = random(0, width);
        }
        if (particle.x < -20) particle.x = width + 20;
        if (particle.x > width + 20) particle.x = -20;

        ctx.globalAlpha = particle.alpha;
        ctx.fillStyle = particle.color;

        if (particle.kind === "star") {
          drawStar(particle.x, particle.y, particle.size * 1.5, particle.rot);
        } else if (particle.kind === "confetti") {
          ctx.save();
          ctx.translate(particle.x, particle.y);
          ctx.rotate(particle.rot);
          ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, particle.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      ctx.globalAlpha = 1;
      frameId = window.requestAnimationFrame(draw);
    }

    function start() {
      if (running || reduceMotion) return;
      resize();
      build();
      running = true;
      lastTime = 0;
      frameId = window.requestAnimationFrame(draw);
    }

    function stop() {
      running = false;
      window.cancelAnimationFrame(frameId);
      ctx.clearRect(0, 0, width, height);
    }

    function refresh() {
      resize();
      if (running) build();
    }

    window.addEventListener("resize", () => {
      resize();
      if (running) build();
    });

    return { start, stop, refresh };
  })();

  const Memories = (function () {
    const AUTO_MS = 7200;
    let slideIndex = 0;
    let autoTimer = null;
    let paused = false;
    let revealed = false;
    let dodgeCount = 0;
    let lastDodgeAt = 0;
    let positioned = false;

    function renderShowcase() {
      const track = $("#memoryTrack");
      const dots = $("#memoryDots");
      if (!track) return;

      track.innerHTML = MEMORY_SLIDES.map((slide, index) => {
        const frames = slide.images
          .map(
            (src, imageIndex) =>
              '<figure class="mem-frame" data-label="memory ' +
              (index + 1) +
              " · " +
              (imageIndex + 1) +
              '">' +
              '<img src="' +
              escapeHtml(encodeURI(src)) +
              '" alt="Memory ' +
              (index + 1) +
              " image " +
              (imageIndex + 1) +
              '" loading="lazy" decoding="async" />' +
              "</figure>"
          )
          .join("");

        return (
          '<article class="memory-slide" data-slide="' +
          index +
          '" aria-hidden="' +
          (index === slideIndex ? "false" : "true") +
          '">' +
          '<div class="mem-grid mem-grid-' +
          Math.min(slide.images.length, 6) +
          '">' +
          frames +
          "</div>" +
          '<p class="memory-caption">' +
          escapeHtml(slide.caption) +
          "</p>" +
          "</article>"
        );
      }).join("");

      if (dots) {
        dots.innerHTML = MEMORY_SLIDES.map(
          (slide, index) =>
            '<button class="memory-dot' +
            (index === slideIndex ? " is-active" : "") +
            '" type="button" role="tab" data-slide="' +
            index +
            '" aria-label="Slide ' +
            (index + 1) +
            '" aria-selected="' +
            (index === slideIndex ? "true" : "false") +
            '"></button>'
        ).join("");
      }

      $$(".mem-frame img", track).forEach((image) => {
        image.addEventListener("error", () => {
          image.style.display = "none";
          const frame = image.closest(".mem-frame");
          if (frame) frame.classList.add("is-missing");
        });
      });

      sync();
    }

    function sync() {
      const track = $("#memoryTrack");
      const dots = $("#memoryDots");
      const count = $("#memoryCount");
      if (track) {
        track.style.transform = "translateX(" + -slideIndex * 100 + "%)";
        $$(".memory-slide", track).forEach((slide, index) => {
          slide.classList.toggle("is-current", index === slideIndex);
          slide.setAttribute("aria-hidden", index === slideIndex ? "false" : "true");
        });
      }
      if (dots) {
        $$(".memory-dot", dots).forEach((dot, index) => {
          const active = index === slideIndex;
          dot.classList.toggle("is-active", active);
          dot.setAttribute("aria-selected", active ? "true" : "false");
        });
      }
      if (count) {
        count.textContent = String(slideIndex + 1) + " / " + String(MEMORY_SLIDES.length);
      }

      const viewport = track ? track.parentElement : null;
      const activeSlide = track
        ? track.querySelector('.memory-slide[data-slide="' + slideIndex + '"]')
        : null;
      if (viewport && activeSlide) {
        const nextHeight = Math.ceil(activeSlide.getBoundingClientRect().height);
        if (nextHeight > 0) viewport.style.height = nextHeight + "px";
      }
    }

    function go(index, fromUser) {
      const length = MEMORY_SLIDES.length;
      slideIndex = ((index % length) + length) % length;
      sync();
      if (fromUser) restartAuto();
    }

    function clearAuto() {
      if (autoTimer) {
        window.clearInterval(autoTimer);
        autoTimer = null;
      }
    }

    function restartAuto() {
      clearAuto();
      if (!revealed || paused || document.hidden) return;
      autoTimer = window.setInterval(() => go(slideIndex + 1, false), AUTO_MS);
    }

    function pause() {
      paused = true;
      clearAuto();
    }

    function resume() {
      paused = false;
      restartAuto();
    }

    function positionRandom() {
      const stage = $("#dodgeStage");
      const button = $("#dodgeBtn");
      if (!stage || !button) return;

      const rect = stage.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;

      const safe = 12;
      const bottomSafe = 46;
      const buttonW = button.offsetWidth;
      const buttonH = button.offsetHeight;
      const maxX = Math.max(safe, rect.width - buttonW - safe);
      const maxY = Math.max(safe, rect.height - buttonH - bottomSafe);
      const x = Math.max(safe, Math.min(maxX, randomBetween(safe, maxX)));
      const y = Math.max(safe, Math.min(maxY, randomBetween(safe, maxY)));

      button.style.left = Math.round(x) + "px";
      button.style.top = Math.round(y) + "px";
      positioned = true;
    }

    function randomBetween(min, max) {
      if (max <= min) return min;
      return min + Math.random() * (max - min);
    }

    function clampPosition() {
      if (!positioned) return;
      const stage = $("#dodgeStage");
      const button = $("#dodgeBtn");
      if (!stage || !button) return;

      const rect = stage.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 60) return;

      const safe = 12;
      const bottomSafe = 46;
      const maxX = Math.max(safe, rect.width - button.offsetWidth - safe);
      const maxY = Math.max(safe, rect.height - button.offsetHeight - bottomSafe);
      const currentX = parseFloat(button.style.left) || safe;
      const currentY = parseFloat(button.style.top) || safe;

      button.style.left = Math.round(Math.max(safe, Math.min(maxX, currentX))) + "px";
      button.style.top = Math.round(Math.max(safe, Math.min(maxY, currentY))) + "px";
    }

    function dodge(source) {
      if (revealed || dodgeCount >= 3) return false;

      const now = Date.now();
      if (now - lastDodgeAt < 650) return false;
      lastDodgeAt = now;
      void source;

      dodgeCount += 1;
      const button = $("#dodgeBtn");
      if (button) {
        button.textContent = DODGE_MESSAGES[dodgeCount - 1];
        button.classList.add("is-free");
        button.classList.add("is-dodging");
        window.setTimeout(() => button.classList.remove("is-dodging"), 460);
        if (dodgeCount >= 3) button.classList.add("is-ready");
      }
      positionRandom();
      return true;
    }

    function primeImages() {
      const track = $("#memoryTrack");
      if (!track) return;
      $$(".mem-frame img", track).forEach((image) => {
        if (image.loading === "lazy") image.loading = "eager";
        if (!image.complete) {
          const src = image.getAttribute("src");
          if (src) image.setAttribute("src", src);
        }
      });
    }

    function reveal() {
      if (revealed) return;
      revealed = true;
      clearAuto();
      primeImages();

      const stage = $("#dodgeStage");
      if (stage) {
        stage.classList.add("is-done");
        window.setTimeout(() => {
          stage.classList.add("hidden");
          MemoryFX.refresh();
          sync();
        }, 520);
      }

      const showcase = $("#memoryShowcase");
      if (showcase) {
        showcase.classList.remove("hidden");
        void showcase.offsetWidth;
        showcase.classList.add("is-live");
      }

      sync();
      window.requestAnimationFrame(sync);
      restartAuto();

      const target = $("#memoryShowcase");
      if (target) {
        window.setTimeout(() => {
          const top = target.getBoundingClientRect().top + window.scrollY - 74;
          window.scrollTo({
            top: Math.max(0, top),
            behavior: reduceMotion ? "auto" : "smooth"
          });
        }, 580);
      }
    }

    function bind() {
      renderShowcase();

      const button = $("#dodgeBtn");
      if (button) {
        button.addEventListener("pointermove", (event) => {
          if (event.pointerType !== "touch") dodge("hover");
        });
        button.addEventListener("pointerdown", (event) => {
          if (event.pointerType !== "mouse") dodge("press");
        });
        button.addEventListener("click", (event) => {
          event.preventDefault();
          if (dodgeCount >= 3) reveal();
          else dodge("click");
        });
      }

      const showcase = $("#memoryShowcase");
      if (showcase) {
        showcase.addEventListener("pointerenter", (event) => {
          if (event.pointerType === "mouse") pause();
        });
        showcase.addEventListener("pointerleave", (event) => {
          if (event.pointerType === "mouse") resume();
        });
        showcase.addEventListener("pointerdown", pause);
        showcase.addEventListener("pointerup", resume);
        showcase.addEventListener("pointercancel", resume);
        showcase.addEventListener("focusin", pause);
        showcase.addEventListener("focusout", resume);

        const prev = $("#memoryPrev");
        const next = $("#memoryNext");
        if (prev) prev.addEventListener("click", () => go(slideIndex - 1, true));
        if (next) next.addEventListener("click", () => go(slideIndex + 1, true));

        const dots = $("#memoryDots");
        if (dots) {
          dots.addEventListener("click", (event) => {
            const clicked = event.target instanceof Element ? event.target : null;
            if (!clicked) return;
            const dot = clicked.closest("[data-slide]");
            if (!dot) return;
            go(Number(dot.getAttribute("data-slide")), true);
          });
        }
      }

      window.addEventListener("resize", () => {
        clampPosition();
        sync();
      });
      window.addEventListener("orientationchange", () => {
        window.setTimeout(clampPosition, 250);
        window.setTimeout(sync, 250);
      });
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => sync()).catch(() => {});
      }
    }

    function start() {
      paused = false;
      MemoryFX.start();
      clampPosition();
      window.requestAnimationFrame(sync);
      if (revealed) restartAuto();
    }

    function stop() {
      paused = false;
      MemoryFX.stop();
      clearAuto();
    }

    return { bind, start, stop, pause, resume, reveal };
  })();

  /* ------------------------------------------------------------------ *
   *  QR code — clean URL, festive frame, PNG download
   * ------------------------------------------------------------------ */
  function cleanBaseUrl() {
    // Always share the live site, even if this copy is opened from a local
    // file or a localhost preview server.
    const configured = String(CONFIG.siteUrl || "").trim();
    if (configured) {
      try {
        const url = new URL(configured);
        if (url.protocol === "http:" || url.protocol === "https:") {
          url.search = "";
          url.hash = "";
          return url.href;
        }
      } catch (error) {
        /* Fall back to the current page URL below. */
      }
    }

    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      /\/index\.html$/i.test(url.pathname)
    ) {
      url.pathname = url.pathname.replace(/index\.html$/i, "");
    }
    return url.href;
  }

  function waitForElement(root, selector, timeout) {
    return new Promise((resolve) => {
      const found = root.querySelector(selector);
      if (found) {
        resolve(found);
        return;
      }
      const startedAt = Date.now();
      const timer = window.setInterval(() => {
        const element = root.querySelector(selector);
        if (element) {
          window.clearInterval(timer);
          resolve(element);
        } else if (Date.now() - startedAt > (timeout || 2600)) {
          window.clearInterval(timer);
          resolve(null);
        }
      }, 60);
    });
  }

  async function fontsReady() {
    if (!document.fonts || !document.fonts.ready) return;
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 1600))
      ]);
    } catch (error) {
      /* Fall back to system serif fonts. */
    }
  }

  const QR = {
    canvas: null,
    busy: null,

    ensure() {
      if (this.canvas) {
        this.show();
        return Promise.resolve();
      }
      if (this.busy) return this.busy;
      this.busy = this.build().finally(() => {
        this.busy = null;
      });
      return this.busy;
    },

    async build() {
      const loading = $("#qrLoading");
      const preview = $("#qrPreview");
      const errorNode = $("#qrError");
      const download = $("#qrDownload");
      const urlNode = $("#qrUrl");
      const url = cleanBaseUrl();

      if (urlNode) urlNode.textContent = url;
      if (loading) loading.classList.remove("hidden");
      if (preview) preview.classList.add("hidden");
      if (errorNode) errorNode.classList.add("hidden");
      if (download) download.disabled = true;

      try {
        if (typeof window.QRCode === "undefined") {
          throw new Error(
            "The QR generator could not load. Please check your connection and reopen this window."
          );
        }

        const holder = $("#qrRender");
        if (!holder) throw new Error("The QR render area is missing.");
        holder.innerHTML = "";

        const correctLevel =
          window.QRCode.CorrectLevel && typeof window.QRCode.CorrectLevel.H === "number"
            ? window.QRCode.CorrectLevel.H
            : 2;

        new window.QRCode(holder, {
          text: url,
          width: 900,
          height: 900,
          colorDark: "#000000",
          colorLight: "#ffffff",
          correctLevel: correctLevel
        });

        const source = await waitForElement(holder, "canvas, img");
        if (!source) throw new Error("The QR code could not be rendered. Please try again.");

        if (source.tagName === "IMG" && !source.complete) {
          await new Promise((resolve) => {
            source.onload = resolve;
            source.onerror = resolve;
          });
        }

        await fontsReady();
        this.canvas = composeQRCode(source);
        this.show();
      } catch (error) {
        if (loading) loading.classList.add("hidden");
        if (preview) preview.classList.add("hidden");
        if (errorNode) {
          errorNode.textContent =
            error && error.message
              ? error.message
              : "Something went wrong while preparing the QR code.";
          errorNode.classList.remove("hidden");
        }
      }
    },

    show() {
      if (!this.canvas) return;
      const loading = $("#qrLoading");
      const preview = $("#qrPreview");
      const download = $("#qrDownload");
      if (loading) loading.classList.add("hidden");
      if (preview) {
        preview.innerHTML = "";
        preview.appendChild(this.canvas);
        preview.classList.remove("hidden");
      }
      if (download) download.disabled = false;
    },

    download() {
      if (!this.canvas) return;
      const filename = "michie-gift-qr.png";

      const triggerDownload = (href, revoke) => {
        const link = document.createElement("a");
        link.href = href;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (revoke) window.setTimeout(() => URL.revokeObjectURL(href), 4000);
        toast("QR image saved ✨");
      };

      if (this.canvas.toBlob) {
        this.canvas.toBlob((blob) => {
          if (!blob) {
            toast("Could not create the image — please try again.");
            return;
          }
          triggerDownload(URL.createObjectURL(blob), true);
        }, "image/png");
      } else {
        triggerDownload(this.canvas.toDataURL("image/png"), false);
      }
    }
  };

  async function openQrModal() {
    const urlNode = $("#qrUrl");
    if (urlNode) urlNode.textContent = cleanBaseUrl();
    openModal("qrModal");
    await QR.ensure();
  }

  /* ------------------------------------------------------------------ *
   *  QR artwork helpers
   * ------------------------------------------------------------------ */
  function roundRectPath(ctx, x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawOrnament(ctx, cx, cy, half) {
    ctx.save();
    ctx.strokeStyle = "rgba(168, 132, 42, 0.62)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx - 15, cy);
    ctx.moveTo(cx + 15, cy);
    ctx.lineTo(cx + half, cy);
    ctx.stroke();

    ctx.fillStyle = "#c9a13b";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.5);
    ctx.lineTo(cx + 5.5, cy);
    ctx.lineTo(cx, cy + 5.5);
    ctx.lineTo(cx - 5.5, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSparkleShape(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - size);
    ctx.quadraticCurveTo(cx + size * 0.16, cy - size * 0.16, cx + size, cy);
    ctx.quadraticCurveTo(cx + size * 0.16, cy + size * 0.16, cx, cy + size);
    ctx.quadraticCurveTo(cx - size * 0.16, cy + size * 0.16, cx - size, cy);
    ctx.quadraticCurveTo(cx - size * 0.16, cy - size * 0.16, cx, cy - size);
    ctx.fill();
    ctx.restore();
  }

  function drawGingerbread(ctx, cx, cy, size, rotation) {
    const r = size / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);

    ctx.shadowColor = "rgba(110, 70, 30, 0.22)";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#c58048";

    // Torso.
    roundRectPath(ctx, -r * 0.42, -r * 0.34, r * 0.84, r * 1.0, r * 0.3);
    ctx.fill();

    // Head.
    ctx.beginPath();
    ctx.arc(0, -r * 0.58, r * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Arms.
    ctx.save();
    ctx.translate(-r * 0.3, -r * 0.24);
    ctx.rotate(-0.55);
    roundRectPath(ctx, -r * 0.7, -r * 0.14, r * 0.75, r * 0.28, r * 0.14);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(r * 0.3, -r * 0.24);
    ctx.rotate(0.55);
    roundRectPath(ctx, -r * 0.05, -r * 0.14, r * 0.75, r * 0.28, r * 0.14);
    ctx.fill();
    ctx.restore();

    // Legs.
    ctx.save();
    ctx.translate(-r * 0.17, r * 0.48);
    ctx.rotate(0.2);
    roundRectPath(ctx, -r * 0.17, 0, r * 0.34, r * 0.64, r * 0.17);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(r * 0.17, r * 0.48);
    ctx.rotate(-0.2);
    roundRectPath(ctx, -r * 0.17, 0, r * 0.34, r * 0.64, r * 0.17);
    ctx.fill();
    ctx.restore();

    ctx.shadowColor = "transparent";

    // Icing details.
    ctx.fillStyle = "#fffaf1";
    ctx.beginPath();
    ctx.arc(-r * 0.15, -r * 0.64, r * 0.05, 0, Math.PI * 2);
    ctx.arc(r * 0.15, -r * 0.64, r * 0.05, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#fffaf1";
    ctx.lineWidth = Math.max(1.2, r * 0.055);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, -r * 0.56, r * 0.14, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();

    ctx.fillStyle = "#fffaf1";
    [-0.12, 0.12, 0.35].forEach((offset) => {
      ctx.beginPath();
      ctx.arc(0, r * offset, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.strokeStyle = "rgba(255, 250, 241, 0.85)";
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    ctx.moveTo(-r * 0.56, -r * 0.06);
    ctx.lineTo(-r * 0.42, -r * 0.01);
    ctx.moveTo(r * 0.42, -r * 0.01);
    ctx.lineTo(r * 0.56, -r * 0.06);
    ctx.stroke();

    ctx.restore();
  }

  function composeQRCode(source) {
    const BASE_WIDTH = 1080;
    const BASE_HEIGHT = 1240;
    const SCALE = 1.4;

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(BASE_WIDTH * SCALE);
    canvas.height = Math.round(BASE_HEIGHT * SCALE);
    const ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);

    // Warm cream background.
    ctx.fillStyle = "#fdfbf7";
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    const glow = ctx.createRadialGradient(
      BASE_WIDTH / 2,
      0,
      0,
      BASE_WIDTH / 2,
      0,
      BASE_WIDTH * 0.8
    );
    glow.addColorStop(0, "rgba(212, 175, 55, 0.13)");
    glow.addColorStop(1, "rgba(212, 175, 55, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);

    // Double gold border.
    ctx.strokeStyle = "rgba(212, 175, 55, 0.58)";
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, 32, 32, BASE_WIDTH - 64, BASE_HEIGHT - 64, 36);
    ctx.stroke();

    ctx.strokeStyle = "rgba(168, 132, 42, 0.24)";
    ctx.lineWidth = 1;
    roundRectPath(ctx, 45, 45, BASE_WIDTH - 90, BASE_HEIGHT - 90, 28);
    ctx.stroke();

    // Header.
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#a8842a";
    ctx.font = '700 21px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText("A  L I T T L E   G I F T   F O R", BASE_WIDTH / 2, 94);

    ctx.fillStyle = "#0f291e";
    ctx.font = '600 86px "Playfair Display", Georgia, serif';
    ctx.fillText("Michie", BASE_WIDTH / 2, 184);

    drawOrnament(ctx, BASE_WIDTH / 2, 214, 150);

    // White QR plate with a generous quiet zone.
    ctx.save();
    ctx.shadowColor = "rgba(15, 41, 30, 0.16)";
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = "#ffffff";
    roundRectPath(ctx, 140, 250, 800, 780, 32);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(212, 175, 55, 0.52)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, 140, 250, 800, 780, 32);
    ctx.stroke();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 230, 330, 620, 620);

    // Gingerbread friends around the frame.
    drawGingerbread(ctx, 94, 292, 70, -0.16);
    drawGingerbread(ctx, 986, 292, 70, 0.16);
    drawGingerbread(ctx, 94, 992, 70, 0.12);
    drawGingerbread(ctx, 986, 992, 70, -0.12);

    // Festive accents.
    drawSparkleShape(ctx, 540, 102, 7, "#c9a13b");
    drawSparkleShape(ctx, 186, 190, 5, "rgba(201, 161, 59, 0.8)");
    drawSparkleShape(ctx, 894, 170, 4, "rgba(201, 161, 59, 0.7)");
    drawSparkleShape(ctx, 148, 1072, 4.5, "rgba(201, 161, 59, 0.65)");
    drawSparkleShape(ctx, 932, 1072, 4.5, "rgba(201, 161, 59, 0.65)");

    // Footer.
    ctx.fillStyle = "#0f291e";
    ctx.font = '600 30px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText("Scan with your camera ✨", BASE_WIDTH / 2, 1106);

    ctx.fillStyle = "#7b887e";
    ctx.font = '500 22px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText("Merry Christmas  ·  made with care", BASE_WIDTH / 2, 1148);

    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "QR code that opens the gift for Michie at " + cleanBaseUrl()
    );

    return canvas;
  }

  /* ------------------------------------------------------------------ *
   *  Intro, gift opening, Ian message & closing page
   * ------------------------------------------------------------------ */
  function paragraphsToHTML(text) {
    return String(text || "")
      .split(/\n{2,}/)
      .map((paragraph) => "<p>" + escapeHtml(paragraph) + "</p>")
      .join("");
  }

  function renderIanMessage() {
    const host = $("#ianMessageBody");
    if (!host) return;

    const lead = String(CONFIG.birthdayIanLead || "").trim();
    const message = String(CONFIG.birthdayIanMessage || "").trim();
    const intro = $("#ianViewIntro");
    if (intro) {
      intro.textContent =
        CONFIG.ianViewIntro ||
        "A quiet message and the song that belongs with it — take your time with this one.";
    }

    host.innerHTML =
      (lead
        ? '<p class="ian-lead">' + escapeHtml(lead) + "</p>"
        : "") +
      (message ? paragraphsToHTML(message) : "");
  }

  function renderClosingPage() {
    const first = $("#closingIanMessage");
    if (first) first.textContent = CONFIG.closingIanMessage || "";
    const second = $("#finalClosingWords");
    if (second) second.textContent = CONFIG.finalClosingWords || "";
  }

  function renderMusicPlayers() {
    renderMusic($("#christmasMusic"), {
      key: "christmas",
      url: CONFIG.christmasAudioUrl,
      title: CONFIG.christmasAudioTitle || "Christmas song",
      kicker: "christmas song"
    });
    renderMusic($("#birthdayMusic"), {
      key: "birthday",
      url: CONFIG.birthdayAudioUrl,
      title: CONFIG.birthdayAudioTitle || "Birthday song",
      kicker: "birthday song"
    });
    renderMusic($("#ianMusic"), {
      key: "ian",
      url: CONFIG.ianMessageAudioUrl,
      title: CONFIG.ianMessageAudioTitle || "A song for you",
      kicker: "ian's song"
    });
  }

  function setupIntro() {
    const overlay = $("#introOverlay");
    const start = $("#introStart");

    if (!overlay || !start) {
      renderQuiz();
      return;
    }

    // Always play the opening gift-box moment: no storage flag skips it.
    document.body.classList.add("intro-active");
    spawnIntroParticles();

    start.addEventListener(
      "click",
      () => {
        document.body.classList.remove("intro-active");
        overlay.classList.add("is-leaving");
        // The question gate always comes first — never jump straight to gift choices.
        state.view = "quiz";
        const quizView = $("#view-quiz");
        if (quizView) {
          quizView.classList.remove("hidden");
          quizView.classList.add("is-active");
        }
        renderQuiz();
        window.setTimeout(() => overlay.remove(), 760);
      },
      { once: true }
    );
  }

  function playGiftOpen(onCovered) {
    const overlay = $("#giftOpen");
    if (!overlay || reduceMotion) {
      if (onCovered) onCovered();
      return;
    }

    overlay.classList.add("show");
    window.setTimeout(() => {
      if (onCovered) onCovered();
    }, 260);
    window.setTimeout(() => {
      overlay.classList.remove("show");
    }, 2250);
  }

  /* ------------------------------------------------------------------ *
   *  Event wiring & boot
   * ------------------------------------------------------------------ */
  function init() {
    loadState();

    const hubGreeting = $("#hubGreeting");
    if (hubGreeting) hubGreeting.textContent = CONFIG.christmasGreeting || "";

    const christmasClosing = $("#christmasClosing");
    if (christmasClosing) christmasClosing.textContent = CONFIG.christmasClosingNote || "";

    const birthdayClosing = $("#birthdayClosing");
    if (birthdayClosing) birthdayClosing.textContent = CONFIG.birthdayClosingNote || "";

    if (PREVIEW) {
      const pill = $("#previewPill");
      if (pill) pill.classList.remove("hidden");
    }

    renderChristmasLetters();
    renderBirthdayLetters();
    renderBirthdayPolaroid();
    renderBirthdayStickyNote();
    renderBirthdayCard();
    renderBells();
    renderIanMessage();
    renderClosingPage();
    renderMusicPlayers();
    MusicTab.bind();
    Memories.bind();
    ensureYouTubeController();

    // The quiz gate is always the first stop behind the opening animation.
    renderQuiz();

    // The opening gift-box moment always plays — refresh and QR scans included.
    setupIntro();

    updateTabs(state.view);
    setTabsVisible(state.view !== "quiz");
    applyTheme("christmas");
    setSoundUI(false);

    /* Quiz interactions */
    const quizCard = $("#quizCard");
    if (quizCard) {
      quizCard.addEventListener("click", (event) => {
        const clicked = event.target instanceof Element ? event.target : null;
        if (!clicked) return;

        const answer = clicked.closest("[data-answer]");
        if (answer) {
          answerQuestion(Number(answer.getAttribute("data-answer")));
          return;
        }

        const back = clicked.closest("[data-quiz-back]");
        if (back) {
          if (!state.quiz.answers.length) return;
          state.quiz.answers.pop();
          state.quiz.completed = false;
          state.quiz.acknowledged = false;
          saveQuiz();
          renderQuiz();
          return;
        }

        if (clicked.closest("[data-continue]")) {
          state.quiz.acknowledged = true;
          saveQuiz();
          playGiftOpen(() => showView("hub"));
        }
      });
    }

    /* Hub interactions */
    const hub = $("#view-hub");
    if (hub) {
      hub.addEventListener("click", (event) => {
        const clicked = event.target instanceof Element ? event.target : null;
        if (!clicked) return;

        const card = clicked.closest("[data-gift]");
        if (!card) return;

        const gift = card.getAttribute("data-gift");
        if (gift === "christmas") {
          playChristmasBurst(() => showView("christmas"));
          return;
        }

        if (gift === "birthday") {
          if (!isBirthdayUnlocked()) {
            card.classList.remove("shake");
            void card.offsetWidth;
            card.classList.add("shake");
            window.setTimeout(() => card.classList.remove("shake"), 600);
            toast("The Birthday Gift opens on " + formatUnlockDateLong() + " — not long now.");
            return;
          }
          playFlowerCurtain(() => showView("birthday"));
          return;
        }

        if (gift === "closing") {
          showView("closing");
        }
      });
    }

    /* App tabs */
    $$(".app-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.getAttribute("data-tab");
        if (target === "hub") {
          const finished = state.quiz.completed && state.quiz.acknowledged;
          showView(finished ? "hub" : "quiz");
          return;
        }
        if (target === "music") {
          showView("music");
          return;
        }
        if (target === "memories") {
          showView("memories");
        }
      });
    });

    /* Replay the check-in */
    const retake = $("#retakeBtn");
    if (retake) {
      retake.addEventListener("click", () => {
        resetQuiz();
        showView("quiz");
        toast("Fresh start — take your time.");
      });
    }

    /* Back to choices */
    $$("[data-back]").forEach((button) => {
      button.addEventListener("click", () => showView("hub"));
    });

    $$("[data-ian-back]").forEach((button) => {
      button.addEventListener("click", () => showView("birthday"));
    });

    /* Letters & bell slides (delegated) */
    document.addEventListener("click", (event) => {
      const clicked = event.target instanceof Element ? event.target : null;
      if (!clicked) return;

      if (clicked.closest("[data-memories-link]")) {
        showView("memories");
        return;
      }

      const bell = clicked.closest(".bell-trigger");
      if (bell) {
        const wrap = bell.closest(".bell-wrap");
        if (!wrap) return;
        const isOpen = wrap.classList.toggle("open");
        bell.setAttribute("aria-expanded", isOpen ? "true" : "false");
        const sub = bell.querySelector(".bell-sub");
        if (sub) sub.textContent = isOpen ? "Tap the bell to close" : "Tap the bell to open";
        return;
      }

      const card = clicked.closest(".letter-card");
      if (card) {
        const collection =
          card.getAttribute("data-collection") === "birthday" ? "birthday" : "christmas";
        const index = Number(card.getAttribute("data-letter"));
        if (Number.isInteger(index)) openLetter(collection, index, card);
      }
    });

    /* Modal close controls */
    $$("[data-close]").forEach((node) => {
      node.addEventListener("click", () => {
        const modal = node.closest(".modal");
        if (modal) closeModal(modal.id);
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const open = document.querySelector(".modal.open");
      if (open) closeModal(open.id);
    });

    /* Special message code */
    const codeForm = $("#codeForm");
    if (codeForm) {
      codeForm.addEventListener("submit", (event) => {
        event.preventDefault();
        submitSpecialCode();
      });
    }
    const codeInput = $("#codeInput");
    if (codeInput) {
      codeInput.addEventListener("input", () => {
        codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 2);
      });
    }

    /* Ambient sound */
    const soundButton = $("#soundBtn");
    if (soundButton) {
      soundButton.addEventListener("click", async () => {
        if (Ambient.started) {
          Ambient.stop();
          setSoundUI(false);
          return;
        }
        try {
          await Ambient.start();
          setSoundUI(true);
        } catch (error) {
          setSoundUI(false);
          toast("Ambient sound isn't available in this browser.");
        }
      });
    }

    /* QR modal */
    const qrButton = $("#qrBtn");
    if (qrButton) {
      qrButton.addEventListener("click", () => {
        openQrModal();
      });
    }

    const qrDownload = $("#qrDownload");
    if (qrDownload) {
      qrDownload.addEventListener("click", () => QR.download());
    }

    /* Birthday lock countdown */
    if (!isBirthdayUnlocked()) updateCountdown();
    window.setInterval(tickBirthdayLock, 1000);

    window.addEventListener("focus", () => {
      if (!isBirthdayUnlocked()) updateCountdown();
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        Memories.stop();
        if (state.view === "music") MusicTab.stop();
        return;
      }
      if (!isBirthdayUnlocked()) updateCountdown();
      if (state.view === "memories") Memories.start();
    });
  }

  init();
})();
