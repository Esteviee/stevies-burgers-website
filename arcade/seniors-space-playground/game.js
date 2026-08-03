(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  const ui = {
    overlay: document.getElementById("overlay"),
    overlayTitle: document.getElementById("overlay-title"),
    overlayMsg: document.getElementById("overlay-msg"),
    howto: document.getElementById("howto"),
    finalScore: document.getElementById("final-score"),
    btnStart: document.getElementById("btn-start"),
    btnPause: document.getElementById("btn-pause"),
    btnMute: document.getElementById("btn-mute"),
    btnLeft: document.getElementById("btn-left"),
    btnRight: document.getElementById("btn-right"),
    btnUp: document.getElementById("btn-up"),
    btnDown: document.getElementById("btn-down"),
    btnFire: document.getElementById("btn-fire"),
    score: document.getElementById("score"),
    wave: document.getElementById("wave"),
    lives: document.getElementById("lives"),
    dual: document.getElementById("dual"),
    pace: document.getElementById("pace"),
    controls: document.getElementById("controls"),
    dpad: document.getElementById("dpad"),
    toggleDpad: document.getElementById("toggle-dpad"),
    dpadHint: document.getElementById("dpad-hint"),
    dragHint: document.getElementById("drag-hint"),
    hiScore: document.getElementById("hi-score"),
    pilotName: document.getElementById("pilot-name"),
    btnSaveName: document.getElementById("btn-save-name"),
    nameEntry: document.getElementById("name-entry"),
    nameHint: document.getElementById("name-hint"),
    newRecord: document.getElementById("new-record"),
  };

  const DPAD_KEY = "ssp-dpad-enabled";
  const PILOT_KEY = "ssp-pilot-name";
  const HIGH_KEY = "ssp-high-score";
  const isTouchDevice =
    window.matchMedia("(pointer: coarse)").matches ||
    navigator.maxTouchPoints > 0;

  function readDpadPref() {
    try {
      const saved = localStorage.getItem(DPAD_KEY);
      if (saved === "0") return false;
      if (saved === "1") return true;
    } catch (_) {
      /* ignore */
    }
    return true; // default on for mobile-friendly controls
  }

  /** @returns {string} */
  function normalizeName(raw) {
    const letters = String(raw || "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 3);
    return letters.length === 3 ? letters : "";
  }

  function loadPilotName() {
    try {
      return normalizeName(localStorage.getItem(PILOT_KEY) || "");
    } catch (_) {
      return "";
    }
  }

  function savePilotName(name) {
    const n = normalizeName(name);
    if (!n) return false;
    try {
      localStorage.setItem(PILOT_KEY, n);
    } catch (_) {
      /* ignore */
    }
    pilotName = n;
    if (ui.pilotName) ui.pilotName.value = n;
    refreshHighScoreUI();
    return true;
  }

  /** @returns {{ name: string, score: number }} */
  function loadHighScore() {
    try {
      const raw = localStorage.getItem(HIGH_KEY);
      if (!raw) return { name: "—", score: 0 };
      const data = JSON.parse(raw);
      const name = normalizeName(data.name) || "—";
      const value = Math.max(0, Math.floor(Number(data.score) || 0));
      return { name, score: value };
    } catch (_) {
      return { name: "—", score: 0 };
    }
  }

  function saveHighScoreRecord(name, value) {
    const n = normalizeName(name) || "AAA";
    const s = Math.max(0, Math.floor(value) || 0);
    highScore = { name: n, score: s };
    try {
      localStorage.setItem(HIGH_KEY, JSON.stringify(highScore));
    } catch (_) {
      /* ignore */
    }
    refreshHighScoreUI();
  }

  function refreshHighScoreUI() {
    if (!ui.hiScore) return;
    if (!highScore.score) {
      ui.hiScore.textContent = pilotName ? `HI — 0 · Pilot ${pilotName}` : "HI — 0";
    } else {
      ui.hiScore.textContent = `HI ${highScore.name} ${highScore.score.toLocaleString()}`;
    }
  }

  /**
   * If current run beats stored high score, save under pilot initials.
   * @returns {boolean} true when a new record was set
   */
  function considerHighScore() {
    if (score <= highScore.score) return false;
    const name = normalizeName(pilotName) || normalizeName(ui.pilotName && ui.pilotName.value) || "AAA";
    pilotName = name;
    try {
      localStorage.setItem(PILOT_KEY, name);
    } catch (_) {
      /* ignore */
    }
    saveHighScoreRecord(name, score);
    return true;
  }

  let dpadEnabled = readDpadPref();
  let pilotName = loadPilotName();
  let highScore = loadHighScore();

  const KEY = { left: false, right: false, up: false, down: false, fire: false };
  const TOUCH = { left: false, right: false, up: false, down: false, fire: false };

  /** Bottom quarter of playfield — fighter roam band */
  const MOVE_TOP = H * 0.75;
  const MOVE_BOTTOM = H - 28;
  /** Orange skull (tractor) boss draw / offset scale */
  const SKULL_SCALE = 1.5;

  const STATE = {
    MENU: "menu",
    PLAY: "play",
    CHALLENGE: "challenge",
    WAVE_CLEAR: "wave_clear",
    CHALLENGE_CLEAR: "challenge_clear",
    DEAD: "dead",
    GAMEOVER: "gameover",
    PAUSED: "paused",
  };

  let mode = STATE.MENU;
  let resumeMode = STATE.PLAY;
  let pace = 1;
  let score = 0;
  let lives = 3;
  let nextLifeAt = 50000;
  const LIFE_EVERY = 50000;
  let wave = 1;
  let dual = false;
  let invuln = 0;
  let fireCooldown = 0;
  let diveTimer = 0;
  let tractorTimer = 0;
  let waveClearTimer = 0;
  let bannerTimer = 0;
  let bannerText = "";
  let bannerSub = "";
  let lastTs = 0;
  let formationPhase = 0;
  let muted = false;
  let challengeKills = 0;
  let challengeTotal = 0;
  let challengeTimer = 0;
  let challengePerfect = false;

  const CHEAT_SEQ = ["up", "up", "down", "down", "left", "right", "left", "right", "fire", "fire"];
  /** @type {string[]} */
  let cheatBuf = [];

  const player = {
    w: 44,
    h: 36,
    x: W / 2,
    y: H - 70,
    speed: 260,
  };

  /** @type {Bullet[]} */
  let playerBullets = [];
  /** @type {Bullet[]} */
  let enemyBullets = [];
  /** @type {Enemy[]} */
  let enemies = [];
  /** @type {Particle[]} */
  let particles = [];
  /** @type {Star[]} */
  let stars = [];
  /** @type {BeamPulse[]} */
  let beams = [];

  /**
   * @typedef {{ x: number, y: number, vx?: number, vy: number, from: 'player'|'enemy', big?: boolean }} Bullet
   * @typedef {{
   *   kind: 'bee'|'butterfly'|'boss',
   *   hp: number,
   *   row: number,
   *   col: number,
   *   homeX: number,
   *   homeY: number,
   *   x: number,
   *   y: number,
   *   mode: 'enter'|'hold'|'dive'|'tractor'|'parade'|'done',
   *   enterT: number,
   *   diveT: number,
   *   divePath: {x:number,y:number}[],
   *   shootCd: number,
   *   w: number,
   *   h: number,
   *   points: number,
   *   captive: boolean,
   *   beamOn: boolean,
   *   beamT: number,
   *   paradePath: {x:number,y:number}[],
   *   paradeT: number
   * }} Enemy
   * @typedef {{ x: number, y: number, vx: number, vy: number, life: number, color: string, size: number }} Particle
   * @typedef {{ x: number, y: number, s: number, sp: number, a: number }} Star
   * @typedef {{ x: number, y: number, life: number }} BeamPulse
   */

  // ——— Sound (Web Audio) ———
  /** @type {AudioContext|null} */
  let audioCtx = null;

  function ensureAudio() {
    if (muted) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const ac = ensureAudio();
    if (!ac) return;
    const t0 = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || "square";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo != null) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, gain) {
    const ac = ensureAudio();
    if (!ac) return;
    const t0 = ac.currentTime;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, t0);
    filter.frequency.exponentialRampToValueAtTime(200, t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(gain || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ac.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const SFX = {
    shoot() {
      tone(660, 0.07, "square", 0.05, 220);
    },
    hit() {
      tone(320, 0.05, "triangle", 0.05);
    },
    explode() {
      noiseBurst(0.22, 0.14);
      tone(140, 0.18, "sawtooth", 0.05, 50);
    },
    dive() {
      tone(480, 0.28, "sine", 0.04, 180);
    },
    tractor() {
      tone(220, 0.35, "sine", 0.05, 110);
      tone(330, 0.35, "triangle", 0.03, 165);
    },
    capture() {
      tone(400, 0.12, "square", 0.06, 200);
      setTimeout(() => tone(180, 0.2, "sawtooth", 0.05, 80), 80);
    },
    rescue() {
      tone(440, 0.1, "square", 0.06);
      setTimeout(() => tone(554, 0.1, "square", 0.06), 90);
      setTimeout(() => tone(659, 0.16, "square", 0.07), 180);
    },
    dualLost() {
      tone(300, 0.12, "triangle", 0.05, 120);
    },
    wave() {
      tone(523, 0.1, "square", 0.05);
      setTimeout(() => tone(659, 0.12, "square", 0.05), 100);
      setTimeout(() => tone(784, 0.18, "square", 0.06), 210);
    },
    challenge() {
      tone(392, 0.12, "triangle", 0.05);
      setTimeout(() => tone(494, 0.12, "triangle", 0.05), 110);
      setTimeout(() => tone(587, 0.12, "triangle", 0.05), 220);
      setTimeout(() => tone(784, 0.2, "triangle", 0.06), 340);
    },
    perfect() {
      tone(523, 0.1, "square", 0.05);
      setTimeout(() => tone(659, 0.1, "square", 0.05), 90);
      setTimeout(() => tone(784, 0.1, "square", 0.05), 180);
      setTimeout(() => tone(1046, 0.25, "square", 0.07), 280);
    },
    death() {
      tone(220, 0.35, "sawtooth", 0.07, 60);
      noiseBurst(0.3, 0.1);
    },
    ui() {
      tone(700, 0.06, "sine", 0.04);
    },
  };

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function isChallengeWave(n) {
    return n > 0 && n % 3 === 0 && !isMegaBossWave(n);
  }

  function isMegaBossWave(n) {
    return n >= 10 && n % 10 === 0;
  }

  function playerHalfWidth() {
    return dual ? player.w * 0.95 : player.w / 2;
  }

  function clampPlayerPos() {
    const half = playerHalfWidth();
    player.x = clamp(player.x, half + 6, W - half - 6);
    player.y = clamp(player.y, MOVE_TOP, MOVE_BOTTOM);
  }

  function makeStars() {
    stars = [];
    for (let i = 0; i < 70; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        s: rand(0.8, 2.4),
        sp: rand(12, 55),
        a: rand(0.35, 0.95),
      });
    }
  }

  function addScore(pts) {
    if (!pts) return;
    score += pts;
    while (score >= nextLifeAt) {
      lives += 1;
      nextLifeAt += LIFE_EVERY;
      SFX.rescue();
      bannerTimer = 1.6;
      bannerText = "Extra life!";
      bannerSub = `Bonus at every ${LIFE_EVERY.toLocaleString()} points`;
      explode(player.x, player.y - 30, "#3ecf9a", 10);
    }
    updateHud();
  }

  function resetRun() {
    score = 0;
    lives = 3;
    nextLifeAt = LIFE_EVERY;
    wave = 1;
    dual = false;
    invuln = 0;
    fireCooldown = 0;
    diveTimer = 0;
    tractorTimer = 4;
    playerBullets = [];
    enemyBullets = [];
    particles = [];
    beams = [];
    player.x = W / 2;
    player.y = H - 70;
    challengeKills = 0;
    challengeTotal = 0;
    challengePerfect = false;
    beginWave(wave);
    updateHud();
  }

  function enemyStats(kind) {
    if (kind === "boss") {
      // 50% larger — easier to free a stolen fighter
      return { hp: 2, w: 63, h: 51, points: 400 };
    }
    if (kind === "butterfly") {
      return { hp: 1, w: 36, h: 28, points: 160 };
    }
    return { hp: 1, w: 32, h: 26, points: 100 };
  }

  function beginWave(n) {
    enemies = [];
    enemyBullets = [];
    playerBullets = [];
    beams = [];
    formationPhase = 0;
    diveTimer = 2.2;
    tractorTimer = 5 + rand(0, 2);
    if (isMegaBossWave(n)) {
      spawnMegaBoss(n);
      if (mode !== STATE.MENU) mode = STATE.PLAY;
      bannerTimer = 2.4;
      bannerText = "MEGA BOSS";
      bannerSub = "Break its weapons, then the core";
      SFX.challenge();
    } else if (isChallengeWave(n)) {
      spawnChallengeWave(n);
      mode = STATE.CHALLENGE;
      challengeTimer = 14;
      bannerTimer = 2.2;
      bannerText = "Challenge Stage";
      bannerSub = "Bonus parade — no enemy fire";
      SFX.challenge();
    } else {
      spawnCombatWave(n);
      if (mode !== STATE.MENU) {
        mode = STATE.PLAY;
      }
    }
  }

  function makeWeapon(id, name, ox, oy, hp, pattern, w, h) {
    return {
      id,
      name,
      ox,
      oy,
      hp,
      maxHp: hp,
      broken: false,
      shootCd: rand(0.4, 1.2),
      pattern,
      w: w || 28,
      h: h || 22,
      breakFlash: 0,
      hitFlash: 0,
    };
  }

  function spawnMegaBoss(n) {
    const tier = Math.floor(n / 10);
    const coreHp = 28 + tier * 14;
    const wHp = 14 + tier * 8;
    /** @type {ReturnType<typeof makeWeapon>[]} */
    const weapons = [
      makeWeapon("left", "Left cannon", -70, 18, wHp, "spread", 32, 24),
      makeWeapon("right", "Right cannon", 70, 18, wHp, "spread", 32, 24),
      makeWeapon("nose", "Nose battery", 0, 42, wHp + 4, "aim", 30, 26),
    ];
    if (tier >= 2) {
      weapons.push(makeWeapon("belly", "Belly launcher", 0, 58, wHp + 2, "burst", 34, 22));
    }
    if (tier >= 3) {
      weapons.push(makeWeapon("wingL", "Left wing laser", -98, -6, wHp, "laser", 26, 18));
      weapons.push(makeWeapon("wingR", "Right wing laser", 98, -6, wHp, "laser", 26, 18));
    }

    enemies.push({
      kind: "mega",
      hp: coreHp,
      maxHp: coreHp,
      row: 0,
      col: 0,
      homeX: W / 2,
      homeY: 130,
      x: W / 2,
      y: -120,
      mode: "enter",
      enterT: 0.2,
      diveT: 0,
      divePath: [],
      shootCd: 0,
      w: 160,
      h: 90,
      points: 12000 + tier * 4000,
      captive: false,
      beamOn: false,
      beamT: 0,
      paradePath: [],
      paradeT: 0,
      weapons,
      megaT: 0,
      coreExposed: false,
    });
  }

  function spawnCombatWave(n) {
    const cols = 8;
    const beeRows = 2;
    const butterRows = 2;
    const bossCount = Math.min(4, 2 + Math.floor((n - 1) / 2));
    const top = 88;
    const gapX = 48;
    const gapY = 42;
    const startX = (W - (cols - 1) * gapX) / 2;
    let enterIndex = 0;

    for (let c = 0; c < bossCount; c++) {
      const col = Math.floor((cols - bossCount) / 2) + c;
      pushEnemy("boss", 0, col, startX + col * gapX, top, enterIndex++, false);
    }
    for (let r = 0; r < butterRows; r++) {
      for (let c = 0; c < cols; c++) {
        pushEnemy("butterfly", r + 1, c, startX + c * gapX, top + (r + 1) * gapY, enterIndex++, false);
      }
    }
    for (let r = 0; r < beeRows; r++) {
      for (let c = 0; c < cols; c++) {
        pushEnemy(
          "bee",
          r + 1 + butterRows,
          c,
          startX + c * gapX,
          top + (r + 1 + butterRows) * gapY,
          enterIndex++,
          false
        );
      }
    }
  }

  function bezierPath(p0, p1, p2, p3, steps) {
    const path = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const x =
        u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
      const y =
        u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
      path.push({ x, y });
    }
    return path;
  }

  function spawnChallengeWave(n) {
    challengeKills = 0;
    challengePerfect = false;
    const packs = 3 + Math.min(2, Math.floor(n / 6));
    let total = 0;
    let enterIndex = 0;

    for (let p = 0; p < packs; p++) {
      const kind = p % 3 === 0 ? "boss" : p % 3 === 1 ? "butterfly" : "bee";
      const count = kind === "boss" ? 4 : 8;
      const fromLeft = p % 2 === 0;
      const baseY = 80 + p * 36;
      for (let i = 0; i < count; i++) {
        const st = enemyStats(kind);
        const delay = p * 1.5 + i * 0.12;
        const start = {
          x: fromLeft ? -40 - i * 10 : W + 40 + i * 10,
          y: baseY + Math.sin(i) * 10,
        };
        const c1 = { x: fromLeft ? W * 0.25 : W * 0.75, y: 40 + p * 20 };
        const c2 = { x: fromLeft ? W * 0.7 : W * 0.3, y: H * 0.55 };
        const end = {
          x: fromLeft ? W + 60 : -60,
          y: H * 0.35 + (i % 4) * 30,
        };
        const path = bezierPath(start, c1, c2, end, 70);
        enemies.push({
          kind,
          hp: st.hp,
          row: p,
          col: i,
          homeX: 0,
          homeY: 0,
          x: start.x,
          y: start.y,
          mode: "parade",
          enterT: delay,
          diveT: 0,
          divePath: [],
          shootCd: 0,
          w: st.w,
          h: st.h,
          points: st.points * 2,
          captive: false,
          beamOn: false,
          beamT: 0,
          paradePath: path,
          paradeT: 0,
        });
        total++;
        enterIndex++;
      }
    }
    challengeTotal = total;
  }

  function pushEnemy(kind, row, col, homeX, homeY, enterIndex, captive) {
    const st = enemyStats(kind);
    const side = enterIndex % 2 === 0 ? -60 : W + 60;
    enemies.push({
      kind,
      hp: st.hp,
      row,
      col,
      homeX,
      homeY,
      x: side,
      y: -40 - (enterIndex % 6) * 18,
      mode: "enter",
      enterT: enterIndex * 0.08,
      diveT: 0,
      divePath: [],
      shootCd: rand(0.8, 2.4),
      w: st.w,
      h: st.h,
      points: st.points,
      captive: !!captive,
      beamOn: false,
      beamT: 0,
      paradePath: [],
      paradeT: 0,
    });
  }

  function buildDivePath(e, aimX) {
    const path = [];
    const startX = e.x;
    const startY = e.y;
    const midX = clamp((aimX != null ? aimX : player.x) + rand(-80, 80), 40, W - 40);
    const midY = H * 0.55 + rand(-30, 40);
    const endX = rand(40, W - 40);
    const endY = H + 50;
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      path.push({
        x: omt * omt * startX + 2 * omt * t * midX + t * t * endX,
        y: omt * omt * startY + 2 * omt * t * midY + t * t * endY,
      });
    }
    return path;
  }

  function buildTractorPath(e) {
    const path = [];
    const startX = e.x;
    const startY = e.y;
    const hoverX = clamp(player.x + rand(-20, 20), 60, W - 60);
    const hoverY = H * 0.52;
    const steps = 56;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (t < 0.45) {
        const u = t / 0.45;
        const omt = 1 - u;
        path.push({
          x: omt * startX + u * hoverX,
          y: omt * omt * startY + 2 * omt * u * (startY + 80) + u * u * hoverY,
        });
      } else if (t < 0.75) {
        path.push({ x: hoverX, y: hoverY });
      } else {
        const u = (t - 0.75) / 0.25;
        path.push({
          x: hoverX + (e.homeX - hoverX) * u,
          y: hoverY + (e.homeY - hoverY) * u,
        });
      }
    }
    return path;
  }

  function maybeStartDive(dt) {
    if (enemies.some((e) => e.kind === "mega")) return;
    diveTimer -= dt;
    tractorTimer -= dt;

    // tractor attempt: boss with no captive, player not dual, has life buffer
    if (
      tractorTimer <= 0 &&
      !dual &&
      lives >= 1 &&
      !enemies.some((e) => e.captive || e.mode === "tractor")
    ) {
      const bosses = enemies.filter((e) => e.kind === "boss" && e.mode === "hold" && !e.captive);
      if (bosses.length) {
        const boss = bosses[Math.floor(Math.random() * bosses.length)];
        boss.mode = "tractor";
        boss.diveT = 0;
        boss.divePath = buildTractorPath(boss);
        boss.beamOn = false;
        boss.beamT = 0;
        SFX.dive();
        tractorTimer = 12 + rand(0, 4);
        diveTimer = 1.2;
        return;
      }
      tractorTimer = 3;
    }

    if (diveTimer > 0) return;
    const holders = enemies.filter((e) => e.mode === "hold");
    if (!holders.length) {
      diveTimer = 0.6;
      return;
    }
    const count = Math.min(holders.length, 1 + Math.floor(wave / 3));
    for (let i = 0; i < count; i++) {
      const pick = holders.splice(Math.floor(Math.random() * holders.length), 1)[0];
      if (!pick) break;
      pick.mode = "dive";
      pick.diveT = 0;
      pick.divePath = buildDivePath(pick);
      pick.shootCd = rand(0.15, 0.45);
      SFX.dive();
    }
    diveTimer = Math.max(0.85, 2.4 - wave * 0.12) + rand(0, 0.7);
  }

  function explode(x, y, color, n = 12) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(40, 180);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.25, 0.65),
        color,
        size: rand(2, 5),
      });
    }
  }

  function updateHud() {
    ui.score.textContent = String(score);
    ui.wave.textContent = isMegaBossWave(wave)
      ? `${wave}◆`
      : isChallengeWave(wave)
        ? `${wave}★`
        : String(wave);
    ui.lives.textContent = String(lives);
    if (ui.dual) ui.dual.textContent = dual ? "YES" : "—";
  }

  function showMenu(title, msg, showHowTo, showScore) {
    mode = STATE.MENU;
    setPlayingChrome(false);
    ui.overlay.classList.remove("hidden");
    ui.overlayTitle.textContent = title;
    ui.overlayMsg.textContent = msg;
    ui.howto.classList.toggle("hidden", !showHowTo);

    let isRecord = false;
    if (showScore) {
      isRecord = considerHighScore();
      ui.finalScore.textContent = `Final score: ${score.toLocaleString()}`;
      ui.finalScore.classList.remove("hidden");
      if (ui.newRecord) ui.newRecord.classList.toggle("hidden", !isRecord);
      if (isRecord) {
        ui.overlayMsg.textContent = `New record for ${highScore.name}!`;
        SFX.perfect();
      }
    } else {
      ui.finalScore.classList.add("hidden");
      if (ui.newRecord) ui.newRecord.classList.add("hidden");
    }

    if (ui.nameEntry) {
      // Show name entry on title / game over; hide while paused-style menus use howto false + no score sometimes
      const showName = showHowTo || showScore;
      ui.nameEntry.classList.toggle("hidden", !showName);
    }
    if (ui.pilotName && pilotName) ui.pilotName.value = pilotName;

    ui.btnStart.textContent = showScore ? "Play Again" : "Start Game";
    ui.btnPause.textContent = "Pause";
    refreshHighScoreUI();
  }

  function setPlayingChrome(on) {
    document.body.classList.toggle("playing", on);
  }

  function applyDpadMode() {
    dpadEnabled = !!ui.toggleDpad.checked;
    ui.dpad.classList.toggle("hidden", !dpadEnabled);
    ui.controls.classList.toggle("dpad-off", !dpadEnabled);
    ui.dragHint.classList.toggle("hidden", dpadEnabled);
    ui.dpadHint.textContent = dpadEnabled
      ? "Up · Down · Left · Right buttons"
      : "Pad off — drag ship on screen";
    ui.toggleDpad.setAttribute("aria-checked", dpadEnabled ? "true" : "false");
    if (!dpadEnabled) {
      TOUCH.left = false;
      TOUCH.right = false;
      TOUCH.up = false;
      TOUCH.down = false;
    }
    try {
      localStorage.setItem(DPAD_KEY, dpadEnabled ? "1" : "0");
    } catch (_) {
      /* ignore */
    }
  }

  function startGame() {
    const typed = normalizeName(ui.pilotName ? ui.pilotName.value : "");
    if (typed) savePilotName(typed);
    if (!normalizeName(pilotName)) {
      if (ui.nameHint) {
        ui.nameHint.textContent = "Enter 3 letters (A–Z), then Save or Start.";
        ui.nameHint.style.color = "#ff6b5a";
      }
      if (ui.pilotName) ui.pilotName.focus();
      SFX.hit();
      return;
    }
    if (ui.nameHint) {
      ui.nameHint.textContent = "Saved on this device. High scores keep your initials.";
      ui.nameHint.style.color = "";
    }
    ensureAudio();
    SFX.ui();
    resetRun();
    ui.overlay.classList.add("hidden");
    setPlayingChrome(true);
    lastTs = 0;
    if (!isChallengeWave(wave) || isMegaBossWave(wave)) mode = STATE.PLAY;
  }

  function nextMegaBossWave(from) {
    if (isMegaBossWave(from)) return from + 10;
    return (Math.floor(from / 10) + 1) * 10;
  }

  function skipToNextBoss() {
    ensureAudio();
    const target = nextMegaBossWave(wave > 0 ? wave : 1);
    const fresh = mode === STATE.MENU || mode === STATE.GAMEOVER;
    if (fresh) {
      score = 0;
      lives = 3;
      nextLifeAt = LIFE_EVERY;
      dual = false;
    }
    wave = target;
    invuln = 2;
    fireCooldown = 0;
    playerBullets = [];
    enemyBullets = [];
    particles = [];
    beams = [];
    player.x = W / 2;
    player.y = H - 70;
    ui.overlay.classList.add("hidden");
    setPlayingChrome(true);
    beginWave(wave);
    mode = STATE.PLAY;
    lastTs = 0;
    updateHud();
    bannerTimer = 2.2;
    bannerText = "Cheat accepted!";
    bannerSub = `Skipped to mega boss — wave ${wave}`;
    SFX.perfect();
  }

  function registerCheat(step) {
    if (!step) return;
    cheatBuf.push(step);
    if (cheatBuf.length > CHEAT_SEQ.length) cheatBuf.shift();
    // allow restart mid-sequence if prefix matches from a later up
    while (cheatBuf.length && !CHEAT_SEQ.slice(0, cheatBuf.length).every((v, i) => v === cheatBuf[i])) {
      cheatBuf.shift();
    }
    if (cheatBuf.length === CHEAT_SEQ.length && CHEAT_SEQ.every((v, i) => v === cheatBuf[i])) {
      cheatBuf = [];
      skipToNextBoss();
    }
  }

  function togglePause() {
    if (mode === STATE.PLAY || mode === STATE.CHALLENGE) {
      resumeMode = mode;
      mode = STATE.PAUSED;
      ui.overlay.classList.remove("hidden");
      ui.overlayTitle.textContent = "Paused";
      ui.overlayMsg.textContent = "Take a breath. Stars can wait.";
      ui.howto.classList.add("hidden");
      ui.finalScore.classList.add("hidden");
      if (ui.newRecord) ui.newRecord.classList.add("hidden");
      if (ui.nameEntry) ui.nameEntry.classList.add("hidden");
      ui.btnStart.textContent = "Resume";
      ui.btnPause.textContent = "Resume";
      SFX.ui();
    } else if (mode === STATE.PAUSED) {
      mode = resumeMode;
      ui.overlay.classList.add("hidden");
      ui.btnPause.textContent = "Pause";
      lastTs = 0;
      SFX.ui();
    }
  }

  function toggleMute() {
    muted = !muted;
    ui.btnMute.textContent = muted ? "Sound: Off" : "Sound: On";
    ui.btnMute.setAttribute("aria-pressed", muted ? "true" : "false");
    if (!muted) {
      ensureAudio();
      SFX.ui();
    }
  }

  function hitTest(ax, ay, aw, ah, bx, by, bw, bh) {
    return (
      ax - aw / 2 < bx + bw / 2 &&
      ax + aw / 2 > bx - bw / 2 &&
      ay - ah / 2 < by + bh / 2 &&
      ay + ah / 2 > by - bh / 2
    );
  }

  function firePlayer() {
    if (fireCooldown > 0) return;
    const maxShots = dual ? 6 : 3;
    if (playerBullets.length >= maxShots) return;
    const y = player.y - player.h / 2;
    if (dual) {
      playerBullets.push(
        { x: player.x - 18, y, vy: -520, from: "player" },
        { x: player.x + 18, y, vy: -520, from: "player" }
      );
    } else {
      playerBullets.push({ x: player.x, y, vy: -520, from: "player" });
    }
    fireCooldown = dual ? 0.18 : 0.22;
    SFX.shoot();
  }

  function capturePlayer(boss) {
    if (dual || boss.captive) return;
    SFX.capture();
    explode(player.x, player.y, "#7ec8ff", 16);
    boss.captive = true;
    boss.beamOn = false;
    boss.mode = "enter";
    boss.enterT = 0;
    boss.x = boss.homeX;
    boss.y = boss.homeY - 20;
    boss.divePath = [];
    lives -= 1;
    updateHud();
    playerBullets = [];
    enemyBullets = [];
    if (lives <= 0) {
      mode = STATE.GAMEOVER;
      SFX.death();
      showMenu("Game Over", "Captured on the last life. Brave flight.", false, true);
      return;
    }
    mode = STATE.DEAD;
    invuln = 2.4;
    player.x = W / 2;
    bannerTimer = 1.8;
    bannerText = "Ship captured!";
    bannerSub = "Destroy that boss to free your twin";
    setTimeout(() => {
      if (mode === STATE.DEAD) {
        mode = STATE.PLAY;
        lastTs = 0;
      }
    }, 1000);
  }

  function rescueDual(boss) {
    boss.captive = false;
    dual = true;
    addScore(1000);
    SFX.rescue();
    bannerTimer = 1.8;
    bannerText = "Dual fighters!";
    bannerSub = "Double shot unlocked";
    explode(boss.x, boss.y + 28, "#f4f7fb", 14);
  }

  function killPlayer() {
    if (dual) {
      dual = false;
      invuln = 1.8;
      explode(player.x, player.y, "#ffd978", 14);
      SFX.dualLost();
      updateHud();
      bannerTimer = 1.4;
      bannerText = "Twin lost";
      bannerSub = "Still flying — one ship left";
      return;
    }
    explode(player.x, player.y, "#ff6b5a", 22);
    SFX.death();
    lives -= 1;
    updateHud();
    playerBullets = [];
    enemyBullets = [];
    if (lives <= 0) {
      mode = STATE.GAMEOVER;
      showMenu("Game Over", "Brave flight. The playground remembers.", false, true);
      return;
    }
    mode = STATE.DEAD;
    invuln = 2.2;
    player.x = W / 2;
    setTimeout(() => {
      if (mode === STATE.DEAD) {
        mode = isChallengeWave(wave) ? STATE.CHALLENGE : STATE.PLAY;
        lastTs = 0;
      }
    }, 900);
  }

  function destroyEnemy(j, e) {
    const color =
      e.kind === "mega"
        ? "#ff6b5a"
        : e.kind === "boss"
          ? "#f2c14e"
          : e.kind === "butterfly"
            ? "#3ecf9a"
            : "#7ec8ff";
    explode(e.x, e.y, color, e.kind === "mega" ? 36 : e.kind === "boss" ? 18 : 12);
    if (e.kind === "mega") {
      for (let k = 0; k < 4; k++) {
        explode(e.x + rand(-50, 50), e.y + rand(-30, 30), "#f2c14e", 14);
      }
      SFX.perfect();
    } else {
      SFX.explode();
    }
    let pts = e.points;
    if (e.mode === "dive" || e.mode === "tractor" || e.mode === "parade") pts = Math.floor(pts * 1.5);
    if (e.captive) {
      // shot the boss while holding captive — rescue
      rescueDual(e);
      pts += 0; // rescue already adds bonus
    }
    addScore(pts);
    if (mode === STATE.CHALLENGE) challengeKills += 1;
    enemies.splice(j, 1);
  }

  function breakWeapon(e, weapon) {
    if (weapon.broken) return;
    weapon.broken = true;
    weapon.hp = 0;
    weapon.breakFlash = 0.8;
    explode(e.x + weapon.ox, e.y + weapon.oy, "#ff6b5a", 16);
    SFX.explode();
    addScore(800);
    bannerTimer = 1.5;
    bannerText = `${weapon.name} broken!`;
    const left = e.weapons.filter((w) => !w.broken).length;
    bannerSub = left ? `${left} weapon${left === 1 ? "" : "s"} still online` : "Core exposed — finish it!";
    e.coreExposed = left === 0;
    if (e.coreExposed) SFX.rescue();
  }

  function fireMegaWeapon(e, weapon) {
    const wx = e.x + weapon.ox;
    const wy = e.y + weapon.oy + weapon.h / 2;
    const speed = 200 + wave * 4;
    if (weapon.pattern === "spread") {
      for (const ang of [-0.35, 0, 0.35]) {
        enemyBullets.push({
          x: wx,
          y: wy,
          vx: Math.sin(ang) * speed,
          vy: Math.cos(ang) * speed,
          from: "enemy",
          big: false,
        });
      }
      weapon.shootCd = 1.1;
    } else if (weapon.pattern === "aim") {
      const dx = player.x - wx;
      const dy = player.y - wy;
      const len = Math.hypot(dx, dy) || 1;
      enemyBullets.push({
        x: wx,
        y: wy,
        vx: (dx / len) * (speed + 40),
        vy: (dy / len) * (speed + 40),
        from: "enemy",
        big: true,
      });
      weapon.shootCd = 0.85;
    } else if (weapon.pattern === "burst") {
      enemyBullets.push({
        x: wx - 10,
        y: wy,
        vx: 0,
        vy: speed + 30,
        from: "enemy",
        big: false,
      });
      enemyBullets.push({
        x: wx + 10,
        y: wy,
        vx: 0,
        vy: speed + 30,
        from: "enemy",
        big: false,
      });
      weapon.shootCd = 0.45;
    } else if (weapon.pattern === "laser") {
      enemyBullets.push({
        x: wx,
        y: wy,
        vx: (player.x - wx) * 0.15,
        vy: speed + 80,
        from: "enemy",
        big: false,
      });
      weapon.shootCd = 0.28;
    } else {
      enemyBullets.push({ x: wx, y: wy, vx: 0, vy: speed, from: "enemy", big: false });
      weapon.shootCd = 0.9;
    }
  }

  function updateMega(e, scaled) {
    e.megaT += scaled;
    if (e.mode === "enter") {
      e.enterT -= scaled;
      if (e.enterT <= 0) {
        e.y += (e.homeY - e.y) * Math.min(1, 2.4 * scaled);
        if (Math.abs(e.homeY - e.y) < 2) {
          e.y = e.homeY;
          e.mode = "hold";
        }
      }
      return;
    }

    e.x = e.homeX + Math.sin(e.megaT * 0.7) * 70;
    e.y = e.homeY + Math.sin(e.megaT * 1.3) * 10;

    for (const weapon of e.weapons) {
      if (weapon.breakFlash > 0) weapon.breakFlash -= scaled;
      if (weapon.hitFlash > 0) weapon.hitFlash -= scaled;
      if (weapon.broken) continue;
      weapon.shootCd -= scaled;
      if (weapon.shootCd <= 0 && mode === STATE.PLAY) {
        fireMegaWeapon(e, weapon);
      }
    }

    // core desperation shots when exposed
    if (e.coreExposed && mode === STATE.PLAY) {
      e.shootCd -= scaled;
      if (e.shootCd <= 0) {
        for (const ang of [-0.5, -0.25, 0, 0.25, 0.5]) {
          const sp = 230;
          enemyBullets.push({
            x: e.x,
            y: e.y + 40,
            vx: Math.sin(ang) * sp,
            vy: Math.cos(ang) * sp,
            from: "enemy",
            big: true,
          });
        }
        e.shootCd = 1.4;
      }
    }
  }

  function hitMega(e, b) {
    // Prefer active weapons in the bullet path; sustained hits break them.
    let best = null;
    let bestDist = Infinity;
    for (const weapon of e.weapons) {
      if (weapon.broken) continue;
      const wx = e.x + weapon.ox;
      const wy = e.y + weapon.oy;
      if (hitTest(b.x, b.y, 6, 14, wx, wy, weapon.w, weapon.h)) {
        const d = Math.hypot(b.x - wx, b.y - wy);
        if (d < bestDist) {
          bestDist = d;
          best = weapon;
        }
      }
    }
    if (best) {
      best.hp -= 1;
      best.hitFlash = 0.12;
      SFX.hit();
      explode(e.x + best.ox, e.y + best.oy, "#fff3b0", 5);
      if (best.hp <= 0) breakWeapon(e, best);
      return true;
    }

    // Core only takes real damage once weapons are gone (or weak chip before)
    if (hitTest(b.x, b.y, 6, 14, e.x, e.y, e.w * 0.55, e.h * 0.55)) {
      if (!e.coreExposed) {
        // chip armor — very slow, encourages breaking weapons
        e.hp -= 0.15;
        SFX.hit();
        explode(b.x, b.y, "#a8c0d4", 3);
        if (e.hp <= 0) e.hp = 1;
        return true;
      }
      e.hp -= 1;
      SFX.hit();
      explode(e.x, e.y, "#ffd978", 8);
      return "core";
    }
    return false;
  }

  function advanceAfterClear() {
    wave += 1;
    updateHud();
    beginWave(wave);
    if (isMegaBossWave(wave)) {
      mode = STATE.PLAY;
      return;
    }
    if (!isChallengeWave(wave)) {
      mode = STATE.PLAY;
      SFX.wave();
      bannerTimer = 1.4;
      bannerText = `Wave ${wave}`;
      bannerSub = "Formation inbound";
    }
  }

  function finishChallenge() {
    const perfect = challengeKills >= challengeTotal && challengeTotal > 0;
    challengePerfect = perfect;
    const bonus = perfect ? 10000 : challengeKills * 100;
    addScore(bonus);
    mode = STATE.CHALLENGE_CLEAR;
    waveClearTimer = 2.4;
    bannerTimer = 2.4;
    if (perfect) {
      bannerText = "PERFECT!";
      bannerSub = `+${bonus} bonus`;
      SFX.perfect();
    } else {
      bannerText = "Challenge clear";
      bannerSub = `+${bonus} bonus · ${challengeKills}/${challengeTotal}`;
      SFX.wave();
    }
  }

  function update(dt) {
    const scaled = dt * pace;

    for (const s of stars) {
      s.y += s.sp * scaled * (mode === STATE.CHALLENGE ? 0.55 : 0.35);
      if (s.y > H) {
        s.y = 0;
        s.x = Math.random() * W;
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= scaled;
      p.x += p.vx * scaled;
      p.y += p.vy * scaled;
      p.vy += 40 * scaled;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].life -= scaled;
      if (beams[i].life <= 0) beams.splice(i, 1);
    }

    if (bannerTimer > 0) bannerTimer -= scaled;

    const active =
      mode === STATE.PLAY ||
      mode === STATE.CHALLENGE ||
      mode === STATE.WAVE_CLEAR ||
      mode === STATE.CHALLENGE_CLEAR;
    if (!active) return;

    if (invuln > 0) invuln -= scaled;
    if (fireCooldown > 0) fireCooldown -= scaled;

    const moveLeft = KEY.left || (dpadEnabled && TOUCH.left);
    const moveRight = KEY.right || (dpadEnabled && TOUCH.right);
    const moveUp = KEY.up || (dpadEnabled && TOUCH.up);
    const moveDown = KEY.down || (dpadEnabled && TOUCH.down);
    if (moveLeft) player.x -= player.speed * scaled;
    if (moveRight) player.x += player.speed * scaled;
    if (moveUp) player.y -= player.speed * scaled;
    if (moveDown) player.y += player.speed * scaled;
    clampPlayerPos();

    if ((KEY.fire || TOUCH.fire) && (mode === STATE.PLAY || mode === STATE.CHALLENGE)) {
      firePlayer();
    }

    for (let i = playerBullets.length - 1; i >= 0; i--) {
      const b = playerBullets[i];
      b.y += b.vy * scaled;
      if (b.y < -20) playerBullets.splice(i, 1);
    }

    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const b = enemyBullets[i];
      b.x += (b.vx || 0) * scaled;
      b.y += b.vy * scaled;
      if (b.y > H + 30 || b.x < -40 || b.x > W + 40) enemyBullets.splice(i, 1);
    }

    formationPhase += scaled;

    for (const e of enemies) {
      if (e.kind === "mega") {
        updateMega(e, scaled);
        continue;
      }
      if (e.mode === "enter") {
        e.enterT -= scaled;
        if (e.enterT <= 0) {
          const sway = Math.sin(formationPhase * 1.4 + e.col * 0.35) * 10;
          const tx = e.homeX + sway;
          const ty = e.homeY;
          e.x += (tx - e.x) * Math.min(1, 4.2 * scaled);
          e.y += (ty - e.y) * Math.min(1, 4.2 * scaled);
          if (Math.hypot(tx - e.x, ty - e.y) < 3) {
            e.x = tx;
            e.y = ty;
            e.mode = "hold";
          }
        }
      } else if (e.mode === "hold") {
        const sway = Math.sin(formationPhase * 1.4 + e.col * 0.35) * 10;
        e.x = e.homeX + sway;
        e.y = e.homeY + Math.sin(formationPhase * 2 + e.row) * 3;
      } else if (e.mode === "dive") {
        e.diveT += scaled * (0.55 + wave * 0.03);
        const idx = Math.min(e.divePath.length - 1, Math.floor(e.diveT * 26));
        const pt = e.divePath[idx];
        e.x = pt.x;
        e.y = pt.y;
        e.shootCd -= scaled;
        if (e.shootCd <= 0 && e.y > 80 && e.y < H - 120) {
          enemyBullets.push({
            x: e.x,
            y: e.y + e.h / 2,
            vy: 220 + wave * 12,
            from: "enemy",
          });
          e.shootCd = rand(0.7, 1.4);
        }
        if (idx >= e.divePath.length - 1 || e.y > H + 40) {
          if (e.captive) {
            // lost off-screen with captive — captive gone
            e.captive = false;
          }
          e.mode = "enter";
          e.enterT = 0;
          e.x = e.col % 2 === 0 ? -50 : W + 50;
          e.y = e.homeY;
          e.divePath = [];
        }
      } else if (e.mode === "tractor") {
        e.diveT += scaled * 0.42;
        const idx = Math.min(e.divePath.length - 1, Math.floor(e.diveT * 22));
        const pt = e.divePath[idx];
        e.x = pt.x;
        e.y = pt.y;
        const tNorm = idx / Math.max(1, e.divePath.length - 1);
        e.beamOn = tNorm > 0.42 && tNorm < 0.72 && !e.captive;
        if (e.beamOn) {
          e.beamT += scaled;
          if (Math.floor(e.beamT * 8) !== Math.floor((e.beamT - scaled) * 8)) {
            beams.push({ x: e.x, y: e.y + 20, life: 0.15 });
            if (Math.random() < 0.25) SFX.tractor();
          }
          // capture cone
          if (
            mode === STATE.PLAY &&
            invuln <= 0 &&
            !dual &&
            Math.abs(player.x - e.x) < 48 &&
            player.y > e.y + 50 &&
            player.y < e.y + 220
          ) {
            capturePlayer(e);
          }
        }
        if (idx >= e.divePath.length - 1) {
          e.mode = "hold";
          e.beamOn = false;
          e.divePath = [];
          e.x = e.homeX;
          e.y = e.homeY;
        }
      } else if (e.mode === "parade") {
        if (e.enterT > 0) {
          e.enterT -= scaled;
          continue;
        }
        e.paradeT += scaled * (0.55 + Math.min(0.25, wave * 0.02));
        const idx = Math.min(e.paradePath.length - 1, Math.floor(e.paradeT * 20));
        const pt = e.paradePath[idx];
        e.x = pt.x;
        e.y = pt.y;
        if (idx >= e.paradePath.length - 1) {
          e.mode = "done";
        }
      }
    }

    // remove finished parade ships
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].mode === "done") enemies.splice(i, 1);
    }

    if (mode === STATE.PLAY) maybeStartDive(scaled);

    // bullets vs enemies
    for (let i = playerBullets.length - 1; i >= 0; i--) {
      const b = playerBullets[i];
      let hit = false;
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (e.mode === "done" || (e.mode === "parade" && e.enterT > 0)) continue;
        if (e.kind === "mega") {
          const result = hitMega(e, b);
          if (result) {
            hit = true;
            if (result === "core" && e.hp <= 0) {
              destroyEnemy(j, e);
              bannerTimer = 2;
              bannerText = "Mega boss down!";
              bannerSub = "The sky clears… for now";
            }
            break;
          }
          continue;
        }
        // captive under boss: hit hanging ship = lose it; hit boss body = kill/rescue
        if (e.captive) {
          const capY = e.y + 34 * SKULL_SCALE;
          const hitBoss = hitTest(b.x, b.y, 6, 14, e.x, e.y, e.w, e.h);
          const hitCaptive = hitTest(b.x, b.y, 6, 14, e.x, capY, 28, 24);
          if (hitCaptive && !hitBoss) {
            e.captive = false;
            explode(e.x, capY, "#ff6b5a", 10);
            SFX.explode();
            addScore(100);
            hit = true;
            bannerTimer = 1.4;
            bannerText = "Captive lost";
            bannerSub = "Aim for the boss body next time";
            break;
          }
        }
        if (hitTest(b.x, b.y, 6, 14, e.x, e.y, e.w, e.h)) {
          e.hp -= 1;
          hit = true;
          SFX.hit();
          if (e.hp <= 0) {
            destroyEnemy(j, e);
          } else {
            explode(e.x, e.y, "#fff3b0", 6);
          }
          break;
        }
      }
      if (hit) playerBullets.splice(i, 1);
    }

    if ((mode === STATE.PLAY || mode === STATE.CHALLENGE) && invuln <= 0) {
      const pw = dual ? player.w * 1.5 : player.w * 0.7;
      for (const e of enemies) {
        if (e.mode === "parade" && e.enterT > 0) continue;
        if (hitTest(player.x, player.y, pw, player.h * 0.7, e.x, e.y, e.w, e.h)) {
          killPlayer();
          break;
        }
        if (e.captive && hitTest(player.x, player.y, pw, player.h * 0.7, e.x, e.y + 34 * SKULL_SCALE, 28, 24)) {
          killPlayer();
          break;
        }
      }
      if (mode === STATE.PLAY && invuln <= 0) {
        for (let i = enemyBullets.length - 1; i >= 0; i--) {
          const b = enemyBullets[i];
          const bw = b.big ? 12 : 8;
          const bh = b.big ? 14 : 12;
          if (hitTest(player.x, player.y, pw * 0.9, player.h * 0.65, b.x, b.y, bw, bh)) {
            enemyBullets.splice(i, 1);
            killPlayer();
            break;
          }
        }
      }
    }

    if (mode === STATE.PLAY && enemies.length === 0) {
      mode = STATE.WAVE_CLEAR;
      waveClearTimer = 1.6;
      addScore(500 + wave * 50);
      SFX.wave();
      bannerTimer = 1.6;
      bannerText = `Wave ${wave} clear!`;
      bannerSub = isMegaBossWave(wave + 1)
        ? "Mega boss incoming…"
        : isChallengeWave(wave + 1)
          ? "Challenge stage next…"
          : "Next flight incoming…";
    }

    if (mode === STATE.CHALLENGE) {
      challengeTimer -= scaled;
      const activeParade = enemies.some((e) => e.mode === "parade");
      if (!activeParade || challengeTimer <= 0) {
        // clear remaining for scoring end
        enemies = [];
        finishChallenge();
      }
    }

    if (mode === STATE.WAVE_CLEAR || mode === STATE.CHALLENGE_CLEAR) {
      waveClearTimer -= scaled;
      if (waveClearTimer <= 0) advanceAfterClear();
    }
  }

  function drawShip(x, y, flash, scale) {
    const s = scale || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (flash) ctx.globalAlpha = 0.45 + 0.55 * Math.sin(performance.now() / 60);
    ctx.fillStyle = "#f4f7fb";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(16, 14);
    ctx.lineTo(6, 10);
    ctx.lineTo(0, 16);
    ctx.lineTo(-6, 10);
    ctx.lineTo(-16, 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#3ecf9a";
    ctx.fillRect(-4, -4, 8, 12);
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.moveTo(-10, 12);
    ctx.lineTo(-14, 20);
    ctx.lineTo(-4, 12);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, 12);
    ctx.lineTo(14, 20);
    ctx.lineTo(4, 12);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    if (dual) {
      drawShip(player.x - 18, player.y, invuln > 0, 0.92);
      drawShip(player.x + 18, player.y, invuln > 0, 0.92);
    } else {
      drawShip(player.x, player.y, invuln > 0, 1);
    }
  }

  function drawTractorBeam(e) {
    if (!e.beamOn) return;
    // Beam pours from the open skull mouth
    const top = e.y + 18 * SKULL_SCALE;
    const bottom = e.y + 200;
    const pulse = 0.45 + 0.25 * Math.sin(performance.now() / 90);
    ctx.save();
    const grad = ctx.createLinearGradient(e.x, top, e.x, bottom);
    grad.addColorStop(0, `rgba(255, 60, 40, ${0.55 * pulse})`);
    grad.addColorStop(0.35, `rgba(255, 140, 40, ${0.28 * pulse})`);
    grad.addColorStop(1, `rgba(242, 193, 78, ${0.04 * pulse})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(e.x - 8, top);
    ctx.lineTo(e.x + 8, top);
    ctx.lineTo(e.x + 40, bottom);
    ctx.lineTo(e.x - 40, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 80, 60, ${0.55 * pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  /** Orange skull boss — mouth opens while tractor beam is active */
  function drawSkullBoss(e) {
    const mouthOpen = !!e.beamOn;
    const t = performance.now();
    const eyeGlow = 0.55 + 0.45 * Math.sin(t / 110);

    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(SKULL_SCALE, SKULL_SCALE);

    // soft orange halo
    ctx.fillStyle = `rgba(255, 140, 40, ${0.12 + 0.08 * eyeGlow})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // cranium
    ctx.fillStyle = "#ff8a2b";
    ctx.beginPath();
    ctx.ellipse(0, -2, 18, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e86f12";
    ctx.beginPath();
    ctx.ellipse(0, 6, 14, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // cheek hollows
    ctx.fillStyle = "rgba(90, 30, 10, 0.35)";
    ctx.beginPath();
    ctx.ellipse(-10, 4, 5, 6, -0.2, 0, Math.PI * 2);
    ctx.ellipse(10, 4, 5, 6, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // nose cavity
    ctx.fillStyle = "#3a1208";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-3.5, 7);
    ctx.lineTo(3.5, 7);
    ctx.closePath();
    ctx.fill();

    // glowing red eyes
    const drawEye = (ex) => {
      ctx.save();
      ctx.shadowColor = `rgba(255, 20, 20, ${0.85 * eyeGlow})`;
      ctx.shadowBlur = 10 + 6 * eyeGlow;
      ctx.fillStyle = "#ff1a1a";
      ctx.beginPath();
      ctx.ellipse(ex, -4, 4.2, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ff6666";
      ctx.beginPath();
      ctx.ellipse(ex - 1, -5.5, 1.4, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a0505";
      ctx.beginPath();
      ctx.ellipse(ex + 0.5, -3.5, 1.3, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawEye(-7);
    drawEye(7);

    // jaw / mouth
    if (mouthOpen) {
      ctx.fillStyle = "#ff8a2b";
      ctx.beginPath();
      ctx.moveTo(-11, 10);
      ctx.quadraticCurveTo(-12, 22, 0, 24);
      ctx.quadraticCurveTo(12, 22, 11, 10);
      ctx.lineTo(8, 11);
      ctx.quadraticCurveTo(0, 18, -8, 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#1a0604";
      ctx.beginPath();
      ctx.moveTo(-8, 11);
      ctx.quadraticCurveTo(0, 20, 8, 11);
      ctx.quadraticCurveTo(0, 14, -8, 11);
      ctx.fill();
      ctx.fillStyle = "#ffe6c2";
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 2.4 - 1.1, 10);
        ctx.lineTo(i * 2.4, 14);
        ctx.lineTo(i * 2.4 + 1.1, 10);
        ctx.fill();
      }
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 2.6 - 1, 20);
        ctx.lineTo(i * 2.6, 16.5);
        ctx.lineTo(i * 2.6 + 1, 20);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(255, 40, 20, ${0.35 * eyeGlow})`;
      ctx.beginPath();
      ctx.ellipse(0, 15, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#3a1208";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, 12);
      ctx.quadraticCurveTo(0, 16, 10, 12);
      ctx.stroke();
      ctx.fillStyle = "#ffe6c2";
      for (let i = -3; i <= 3; i++) {
        ctx.fillRect(i * 2.5 - 0.8, 11, 1.6, 3);
      }
    }

    if (e.hp > 1) {
      ctx.strokeStyle = "rgba(255, 230, 160, 0.85)";
      ctx.lineWidth = 2;
      ctx.strokeRect(-20, -22, 40, mouthOpen ? 48 : 40);
    }

    ctx.restore();
  }

  function drawMega(e) {
    ctx.save();
    ctx.translate(e.x, e.y);

    // hull
    ctx.fillStyle = "#1a3348";
    ctx.beginPath();
    ctx.moveTo(-90, -10);
    ctx.lineTo(-40, -36);
    ctx.lineTo(40, -36);
    ctx.lineTo(90, -10);
    ctx.lineTo(78, 34);
    ctx.lineTo(0, 48);
    ctx.lineTo(-78, 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = e.coreExposed ? "#ff6b5a" : "#f2c14e";
    ctx.lineWidth = 3;
    ctx.stroke();

    // core
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 120);
    ctx.fillStyle = e.coreExposed ? `rgba(255, 107, 90, ${0.55 + 0.35 * pulse})` : "#3ecf9a";
    ctx.beginPath();
    ctx.ellipse(0, 4, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // core HP bar
    const coreRatio = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(-50, -52, 100, 8);
    ctx.fillStyle = e.coreExposed ? "#ff6b5a" : "#f2c14e";
    ctx.fillRect(-50, -52, 100 * coreRatio, 8);

    ctx.restore();

    for (const weapon of e.weapons) {
      const wx = e.x + weapon.ox;
      const wy = e.y + weapon.oy;
      if (weapon.broken) {
        ctx.globalAlpha = 0.35 + (weapon.breakFlash > 0 ? 0.4 : 0);
        ctx.fillStyle = "#5a3030";
        ctx.fillRect(wx - weapon.w / 2, wy - weapon.h / 2, weapon.w, weapon.h);
        ctx.strokeStyle = "#ff6b5a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx - 8, wy - 8);
        ctx.lineTo(wx + 8, wy + 8);
        ctx.moveTo(wx + 8, wy - 8);
        ctx.lineTo(wx - 8, wy + 8);
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.fillStyle = weapon.hitFlash > 0 ? "#fff3b0" : "#7ec8ff";
      ctx.fillRect(wx - weapon.w / 2, wy - weapon.h / 2, weapon.w, weapon.h);
      ctx.strokeStyle = "#f2c14e";
      ctx.lineWidth = 2;
      ctx.strokeRect(wx - weapon.w / 2, wy - weapon.h / 2, weapon.w, weapon.h);
      // weapon HP pip
      const wr = clamp(weapon.hp / weapon.maxHp, 0, 1);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(wx - 14, wy - weapon.h / 2 - 8, 28, 4);
      ctx.fillStyle = "#3ecf9a";
      ctx.fillRect(wx - 14, wy - weapon.h / 2 - 8, 28 * wr, 4);
    }
  }

  function drawEnemy(e) {
    if (e.mode === "parade" && e.enterT > 0) return;
    if (e.kind === "mega") {
      drawMega(e);
      return;
    }
    if (e.mode === "tractor") drawTractorBeam(e);

    if (e.kind === "boss") {
      drawSkullBoss(e);
      if (e.captive) drawShip(e.x, e.y + 34 * SKULL_SCALE, true, 0.75);
      return;
    }

    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.mode === "dive" || e.mode === "parade") {
      const path = e.mode === "parade" ? e.paradePath : e.divePath;
      const t = e.mode === "parade" ? e.paradeT : e.diveT;
      const speed = e.mode === "parade" ? 20 : 26;
      const idx = Math.min(path.length - 1, Math.floor(t * speed));
      const next = path[Math.min(path.length - 1, idx + 1)];
      if (next) {
        const ang = Math.atan2(next.y - e.y, next.x - e.x) + Math.PI / 2;
        ctx.rotate(ang);
      }
    }

    if (e.kind === "butterfly") {
      ctx.fillStyle = "#3ecf9a";
      ctx.beginPath();
      ctx.ellipse(-12, 0, 12, 8, -0.4, 0, Math.PI * 2);
      ctx.ellipse(12, 0, 12, 8, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d9fff0";
      ctx.fillRect(-3, -8, 6, 16);
    } else {
      ctx.fillStyle = "#7ec8ff";
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(14, 4);
      ctx.lineTo(8, 12);
      ctx.lineTo(-8, 12);
      ctx.lineTo(-14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#0b1a2a";
      ctx.fillRect(-4, -2, 8, 6);
    }
    ctx.restore();

    if (e.captive) {
      drawShip(e.x, e.y + 30, true, 0.75);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mode === STATE.CHALLENGE ? "#14324a" : "#0e2438");
    g.addColorStop(0.55, "#0a1826");
    g.addColorStop(1, "#050d16");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    for (const s of stars) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = "#d9e8f5";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = "rgba(62, 207, 154, 0.05)";
    ctx.beginPath();
    ctx.ellipse(W * 0.2, H * 0.3, 120, 60, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(242, 193, 78, 0.04)";
    ctx.beginPath();
    ctx.ellipse(W * 0.8, H * 0.55, 140, 70, -0.2, 0, Math.PI * 2);
    ctx.fill();

    if (mode === STATE.CHALLENGE || mode === STATE.CHALLENGE_CLEAR) {
      ctx.fillStyle = "rgba(242, 193, 78, 0.12)";
      ctx.fillRect(0, 8, W, 28);
      ctx.fillStyle = "#f2c14e";
      ctx.font = "800 16px Orbitron, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CHALLENGE STAGE", W / 2, 28);
    }

    for (const e of enemies) drawEnemy(e);

    for (const b of playerBullets) {
      ctx.fillStyle = "#f2c14e";
      ctx.fillRect(b.x - 3, b.y - 10, 6, 16);
    }
    for (const b of enemyBullets) {
      ctx.fillStyle = b.big ? "#ffd978" : "#ff6b5a";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.big ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (enemies.some((e) => e.kind === "mega")) {
      ctx.fillStyle = "rgba(255, 107, 90, 0.14)";
      ctx.fillRect(0, 8, W, 28);
      ctx.fillStyle = "#ff6b5a";
      ctx.font = "800 16px Orbitron, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("MEGA BOSS", W / 2, 28);
    }

    if (mode !== STATE.MENU && mode !== STATE.GAMEOVER) {
      drawPlayer();
    }

    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life * 2, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    if (bannerTimer > 0 && bannerText) {
      ctx.fillStyle = "rgba(5, 13, 22, 0.4)";
      ctx.fillRect(0, H * 0.36, W, 78);
      ctx.fillStyle = challengePerfect && mode === STATE.CHALLENGE_CLEAR ? "#3ecf9a" : "#f2c14e";
      ctx.font = "800 26px Orbitron, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(bannerText, W / 2, H * 0.43);
      if (bannerSub) {
        ctx.fillStyle = "#d9e8f5";
        ctx.font = "700 17px Nunito, sans-serif";
        ctx.fillText(bannerSub, W / 2, H * 0.43 + 28);
      }
    }
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    dt = Math.min(dt, 0.033);

    if (
      mode === STATE.PLAY ||
      mode === STATE.CHALLENGE ||
      mode === STATE.WAVE_CLEAR ||
      mode === STATE.CHALLENGE_CLEAR ||
      mode === STATE.DEAD
    ) {
      update(dt);
    } else if (mode === STATE.PAUSED || mode === STATE.MENU || mode === STATE.GAMEOVER) {
      for (const s of stars) {
        s.y += s.sp * dt * 0.15;
        if (s.y > H) {
          s.y = 0;
          s.x = Math.random() * W;
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
    }

    draw();
    requestAnimationFrame(frame);
  }

  function bindHold(btn, flag, needsDpad) {
    if (!btn) return;
    const down = (ev) => {
      ev.preventDefault();
      // Cheat can use pad presses even if move pad is visually off
      registerCheat(flag);
      if (needsDpad && !dpadEnabled) return;
      TOUCH[flag] = true;
    };
    const up = (ev) => {
      ev.preventDefault();
      TOUCH[flag] = false;
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  }

  bindHold(ui.btnLeft, "left", true);
  bindHold(ui.btnRight, "right", true);
  bindHold(ui.btnUp, "up", true);
  bindHold(ui.btnDown, "down", true);
  bindHold(ui.btnFire, "fire", false);

  ui.toggleDpad.checked = dpadEnabled;
  applyDpadMode();
  ui.toggleDpad.addEventListener("change", () => {
    applyDpadMode();
    SFX.ui();
  });

  // Stop page scroll/bounce while using touch controls
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!document.body.classList.contains("playing")) return;
      if (e.target.closest(".overlay") && !ui.overlay.classList.contains("hidden")) return;
      e.preventDefault();
    },
    { passive: false }
  );

  window.addEventListener("orientationchange", () => {
    lastTs = 0;
  });

  if (isTouchDevice) {
    document.documentElement.classList.add("touch-device");
  }

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    // Don't steal keys while typing pilot initials
    if (e.target === ui.pilotName || (e.target && e.target.closest && e.target.closest(".name-entry"))) {
      return;
    }
    let cheatStep = null;
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      KEY.left = true;
      cheatStep = "left";
      e.preventDefault();
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      KEY.right = true;
      cheatStep = "right";
      e.preventDefault();
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      KEY.up = true;
      cheatStep = "up";
      e.preventDefault();
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      KEY.down = true;
      cheatStep = "down";
      e.preventDefault();
    } else if (e.code === "Space") {
      KEY.fire = true;
      cheatStep = "fire";
      e.preventDefault();
    }

    if (cheatStep) registerCheat(cheatStep);

    if (e.code === "Space") {
      if (mode === STATE.PAUSED) togglePause();
      else if ((mode === STATE.MENU || mode === STATE.GAMEOVER) && cheatBuf.length === 0) {
        // empty buffer = not mid-cheat (success clears buffer and leaves PLAY)
        startGame();
      }
    }
    if (e.code === "KeyP" || e.code === "Escape") {
      if (mode === STATE.PLAY || mode === STATE.CHALLENGE || mode === STATE.PAUSED) togglePause();
    }
    if (e.code === "KeyM") toggleMute();
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") KEY.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") KEY.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") KEY.up = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") KEY.down = false;
    if (e.code === "Space") KEY.fire = false;
  });

  ui.btnStart.addEventListener("click", () => {
    if (mode === STATE.PAUSED) togglePause();
    else startGame();
  });
  ui.btnPause.addEventListener("click", () => {
    if (mode === STATE.MENU || mode === STATE.GAMEOVER) return;
    togglePause();
  });
  ui.btnMute.addEventListener("click", toggleMute);
  ui.pace.addEventListener("change", () => {
    pace = Number(ui.pace.value) || 1;
  });

  if (ui.pilotName) {
    ui.pilotName.value = pilotName;
    ui.pilotName.addEventListener("input", () => {
      const cleaned = ui.pilotName.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
      if (ui.pilotName.value !== cleaned) ui.pilotName.value = cleaned;
    });
    ui.pilotName.addEventListener("keydown", (e) => {
      if (e.code === "Enter" || e.code === "NumpadEnter") {
        e.preventDefault();
        e.stopPropagation();
        if (savePilotName(ui.pilotName.value)) {
          if (ui.nameHint) {
            ui.nameHint.textContent = `Pilot ${pilotName} saved.`;
            ui.nameHint.style.color = "#3ecf9a";
          }
          SFX.ui();
        }
      }
    });
  }
  if (ui.btnSaveName) {
    ui.btnSaveName.addEventListener("click", () => {
      if (savePilotName(ui.pilotName.value)) {
        if (ui.nameHint) {
          ui.nameHint.textContent = `Pilot ${pilotName} saved on this device.`;
          ui.nameHint.style.color = "#3ecf9a";
        }
        SFX.ui();
      } else if (ui.nameHint) {
        ui.nameHint.textContent = "Need exactly 3 letters (A–Z).";
        ui.nameHint.style.color = "#ff6b5a";
        SFX.hit();
      }
    });
  }
  refreshHighScoreUI();

  function placePlayerFromPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    player.x = x;
    player.y = y;
    clampPlayerPos();
  }

  let dragging = false;
  canvas.addEventListener("pointerdown", (e) => {
    if (mode !== STATE.PLAY && mode !== STATE.CHALLENGE) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    placePlayerFromPointer(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || (mode !== STATE.PLAY && mode !== STATE.CHALLENGE)) return;
    placePlayerFromPointer(e);
  });
  canvas.addEventListener("pointerup", () => {
    dragging = false;
  });

  makeStars();
  beginWave(1);
  showMenu(
    "Seniors Space Playground",
    "Protect the playground. Clear the sky.",
    true,
    false
  );
  requestAnimationFrame(frame);
})();
