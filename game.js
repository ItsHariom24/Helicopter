(() => {
  "use strict";

  const WORLD_W = 960;
  const WORLD_H = 560;
  const HUD_BAR_H = 52;
  const PLAYFIELD_H = WORLD_H - HUD_BAR_H;
  const COLUMN_W = 36;
  const OBSTACLE_W = 46;
  const STORAGE_KEY = "ridge_runner_best_v1";

  const PHYSICS = {
    gravity: 1080,
    thrust: -1220,
    maxRise: -375,
    maxFall: 420,
    baseSpeed: 245,
    maxSpeed: 440,
    fuelIdleDrain: 3.5,
    fuelClimbExtra: 1.5,
    fuelRefill: 46,
  };

  const BIOMES = [
    {
      skyTop: [185, 201, 212],
      skyMid: [211, 222, 229],
      skyBot: [228, 231, 228],
      farRidge: [150, 169, 182],
      nearRidge: [120, 141, 155],
      mist: 0.22,
      night: 0,
    },
    {
      skyTop: [118, 128, 148],
      skyMid: [204, 166, 138],
      skyBot: [232, 196, 156],
      farRidge: [126, 122, 134],
      nearRidge: [92, 95, 108],
      mist: 0.28,
      night: 0.22,
    },
    {
      skyTop: [34, 48, 64],
      skyMid: [54, 72, 90],
      skyBot: [86, 102, 114],
      farRidge: [44, 58, 72],
      nearRidge: [30, 42, 52],
      mist: 0.16,
      night: 0.9,
    },
  ];

  const PALETTE = {
    rockBase: "#2d363d",
    rockDeep: "#242c32",
    rockStrata: "#37424a",
    rockEdge: "#4f5e68",
    rockShadow: "#1b2126",
    hazard: "#d4522f",
    heliBody: "#f4f6f7",
    heliBodyShade: "#d4dce2",
    heliStripe: "#d4522f",
    heliGlass: "#2c465a",
    heliGlassLight: "#6a91ab",
    heliMetal: "#262f36",
    rotorBlur: "rgba(27, 36, 43, 0.26)",
    rotorBlade: "#1d252b",
    hudBg: "#1a2127",
    hudBorder: "#38454f",
    hudLabel: "#8a99a4",
    hudValue: "#f1f4f6",
    supply: "#c98f29",
    supplyLight: "#f4d38c",
    fuel: "#d4522f",
    fuelCap: "#f4f6f7",
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const menuOverlay = document.getElementById("menuOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const retryBtn = document.getElementById("retryBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartFromPauseBtn = document.getElementById("restartFromPauseBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const muteBtn = document.getElementById("muteBtn");
  const soundOnIcon = document.getElementById("soundOnIcon");
  const soundOffIcon = document.getElementById("soundOffIcon");

  const crashEyebrowEl = document.getElementById("crashEyebrow");
  const finalDistanceEl = document.getElementById("finalDistance");
  const finalBestEl = document.getElementById("finalBest");
  const finalSuppliesEl = document.getElementById("finalSupplies");
  const finalNearMissesEl = document.getElementById("finalNearMisses");
  const newBestBadge = document.getElementById("newBestBadge");

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(WORLD_W * dpr);
    const h = Math.round(WORLD_H * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.rotorTimer = 0;
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(flag) {
      this.muted = flag;
      soundOnIcon.hidden = flag;
      soundOffIcon.hidden = !flag;
    }

    playRotorTick(climbing, fuelEmpty) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = "triangle";
      const baseFreq = fuelEmpty ? 42 : climbing ? 84 : 58;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.56, now + 0.05);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(climbing ? 360 : 230, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(fuelEmpty ? 0.012 : climbing ? 0.044 : 0.024, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.062);
    }

    playPickup(isFuel) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const notes = isFuel ? [440, 587.33, 880] : [659.25, 987.77];
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        const t = now + i * 0.055;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(isFuel ? 0.05 : 0.036, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
    }

    playNearMiss() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.12);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    playMilestone() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      [587.33, 880].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        const t = now + i * 0.075;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.038, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }

    playCrash() {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime;
      const length = Math.floor(this.ctx.sampleRate * 0.5);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.0);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(720, now);
      filter.frequency.exponentialRampToValueAtTime(95, now + 0.45);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);

      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(96, now);
      thud.frequency.exponentialRampToValueAtTime(28, now + 0.36);
      thudGain.gain.setValueAtTime(0.18, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      thud.connect(thudGain);
      thudGain.connect(this.ctx.destination);
      thud.start(now);
      thud.stop(now + 0.4);
    }
  }

  const sound = new SoundEngine();

  function loadBestScore() {
    try {
      const val = parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      localStorage.setItem(STORAGE_KEY, String(Math.floor(value)));
    } catch {}
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    return `rgb(${Math.round(lerp(c1[0], c2[0], t))}, ${Math.round(lerp(c1[1], c2[1], t))}, ${Math.round(lerp(c1[2], c2[2], t))})`;
  }

  function currentBiome() {
    const cycle = (distance / 520) % BIOMES.length;
    const i0 = Math.floor(cycle);
    const i1 = (i0 + 1) % BIOMES.length;
    const raw = cycle - i0;
    const t = raw < 0.65 ? 0 : (raw - 0.65) / 0.35;
    const a = BIOMES[i0];
    const b = BIOMES[i1];
    return {
      skyTop: lerpRgb(a.skyTop, b.skyTop, t),
      skyMid: lerpRgb(a.skyMid, b.skyMid, t),
      skyBot: lerpRgb(a.skyBot, b.skyBot, t),
      farRidge: lerpRgb(a.farRidge, b.farRidge, t),
      nearRidge: lerpRgb(a.nearRidge, b.nearRidge, t),
      mist: lerp(a.mist, b.mist, t),
      night: lerp(a.night, b.night, t),
    };
  }

  const STARS = Array.from({ length: 42 }, (_, i) => ({
    x: (i * 197 + 43) % WORLD_W,
    y: (i * 89 + 29) % 280,
    r: 0.9 + (i % 3) * 0.55,
    twinkle: i * 1.13,
  }));

  let state = "MENU";
  let bestScore = loadBestScore();
  let startBestSnapshot = bestScore;
  let distance = 0;
  let lastMilestone = 0;
  let passedBestBanner = false;
  let isNewBest = false;
  let crashCause = "TERRAIN IMPACT";
  let gameOverAt = 0;

  let fuel = 100;
  let suppliesCount = 0;
  let nearMissCount = 0;

  let scrollSpeed = PHYSICS.baseSpeed;
  let parallaxDist = 0;
  let elapsed = 0;
  let hitstop = 0;
  let crashTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let milestonePulse = 0;

  let isHolding = false;
  let lastPointerDownAt = 0;

  let columns = [];
  let obstacles = [];
  let pickups = [];
  let distanceSinceObstacle = 0;
  let nextObstacleGap = 420;
  let distanceSinceFuel = 0;
  let nextFuelGap = 1480;
  let distanceSinceSupplies = 0;
  let nextSupplyGap = 860;
  let caveCenterY = PLAYFIELD_H * 0.5;
  let caveHalfGap = 208;
  let caveTrend = 0;
  let caveTrendTimer = 0;

  let smoke = [];
  let dust = [];
  let smokeSpawnTimer = 0;
  let dustSpawnTimer = 0;
  let debris = [];
  let shockwaves = [];
  let floaters = [];

  const heli = {
    x: 245,
    y: PLAYFIELD_H * 0.48,
    vy: 0,
    tilt: 0,
    rotorPhase: 0,
    visible: true,
    hitOffsetX: 2,
    hitOffsetY: 3,
    hitHalfW: 25,
    hitHalfH: 12,
  };

  function resetCave() {
    columns = [];
    obstacles = [];
    pickups = [];
    distanceSinceObstacle = 0;
    nextObstacleGap = 430;
    distanceSinceFuel = 0;
    nextFuelGap = 1450;
    distanceSinceSupplies = 0;
    nextSupplyGap = 820;
    caveCenterY = PLAYFIELD_H * 0.5;
    caveHalfGap = 208;
    caveTrend = 0;
    caveTrendTimer = 1.0;

    const count = Math.ceil(WORLD_W / COLUMN_W) + 5;
    for (let i = 0; i < count; i++) {
      columns.push({
        x: i * COLUMN_W,
        topH: 48 + Math.sin(i * 0.28) * 7,
        bottomY: PLAYFIELD_H - (48 + Math.cos(i * 0.24) * 7),
      });
    }
  }

  function nextCaveColumn(x) {
    const difficulty = Math.min(1, distance / 1800);
    const targetHalfGap = state === "MENU" ? 204 : 204 - difficulty * 54;
    caveHalfGap += (targetHalfGap - caveHalfGap) * 0.08;

    caveTrendTimer -= COLUMN_W / scrollSpeed;
    if (caveTrendTimer <= 0) {
      caveTrend = (Math.random() - 0.5) * (20 + difficulty * 18);
      caveTrendTimer = 0.55 + Math.random() * 1.05;
    }

    const jitter = (Math.random() - 0.5) * (state === "MENU" ? 6 : 11);
    caveCenterY += caveTrend * 0.42 + jitter;

    const minWall = 26;
    const minCenter = minWall + caveHalfGap;
    const maxCenter = PLAYFIELD_H - minWall - caveHalfGap;
    if (caveCenterY < minCenter) {
      caveCenterY = minCenter;
      caveTrend = Math.abs(caveTrend) * 0.55;
    } else if (caveCenterY > maxCenter) {
      caveCenterY = maxCenter;
      caveTrend = -Math.abs(caveTrend) * 0.55;
    }

    const topH = Math.round(Math.max(minWall, caveCenterY - caveHalfGap));
    const bottomY = Math.round(Math.min(PLAYFIELD_H - minWall, caveCenterY + caveHalfGap));
    return { x, topH, bottomY };
  }

  function getTunnelBounds(xLeft, xRight) {
    let maxTop = 0;
    let minBottom = PLAYFIELD_H;
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      if (c.x + COLUMN_W > xLeft && c.x < xRight) {
        if (c.topH > maxTop) maxTop = c.topH;
        if (c.bottomY < minBottom) minBottom = c.bottomY;
      }
    }
    return { top: maxTop, bottom: minBottom };
  }

  function isClearOfObstacles(x, y, pad) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) {
        return false;
      }
    }
    return true;
  }

  function spawnObstacle() {
    const x = WORLD_W + 44;
    const bounds = getTunnelBounds(x - 24, x + OBSTACLE_W + 24);
    const openH = bounds.bottom - bounds.top;

    const requiredGap = Math.max(142, Math.min(176, openH * 0.48));
    const maxObsH = Math.floor(openH - requiredGap - 18);
    if (maxObsH < 54) return;

    const difficulty = Math.min(1, distance / 1800);
    const minObsH = Math.min(maxObsH, Math.floor(66 + difficulty * 32));
    const h = Math.floor(minObsH + Math.random() * (maxObsH - minObsH));

    const minY = bounds.top + 14;
    const maxY = bounds.bottom - h - 14;
    if (maxY <= minY) return;

    let y;
    if (Math.random() < 0.5) {
      const topBandMax = Math.max(minY, Math.min(maxY, bounds.bottom - h - requiredGap));
      y = Math.floor(minY + Math.random() * (topBandMax - minY + 1));
    } else {
      const bottomBandMin = Math.min(maxY, Math.max(minY, bounds.top + requiredGap));
      y = Math.floor(bottomBandMin + Math.random() * (maxY - bottomBandMin + 1));
    }

    obstacles.push({
      x,
      y,
      w: OBSTACLE_W,
      h,
      nearMissed: false,
      beaconPhase: Math.random() * Math.PI * 2,
    });
  }

  function spawnFuelDrum() {
    const x = WORLD_W + 60;
    const bounds = getTunnelBounds(x - 24, x + 24);
    const safeMin = bounds.top + 48;
    const safeMax = bounds.bottom - 48;
    if (safeMax <= safeMin) return;

    for (let attempt = 0; attempt < 6; attempt++) {
      const y = Math.round(safeMin + Math.random() * (safeMax - safeMin));
      if (isClearOfObstacles(x, y, 48)) {
        pickups.push({ x, y, type: "fuel", bob: Math.random() * Math.PI * 2, taken: false });
        return;
      }
    }
  }

  function spawnSupplyArc() {
    const startX = WORLD_W + 50;
    const bounds = getTunnelBounds(startX, startX + 180);
    const midY = (bounds.top + bounds.bottom) * 0.5;
    const arcSign = Math.random() < 0.5 ? -1 : 1;
    const count = 3;

    for (let i = 0; i < count; i++) {
      const px = startX + i * 54;
      const py = Math.round(
        Math.max(
          bounds.top + 44,
          Math.min(bounds.bottom - 44, midY + arcSign * Math.sin((i / (count - 1)) * Math.PI) * 34)
        )
      );
      if (isClearOfObstacles(px, py, 34)) {
        pickups.push({ x: px, y: py, type: "supply", bob: i * 0.6, taken: false });
      }
    }
  }

  function spawnFloater(text, x, y) {
    floaters.push({ text, x, y, life: 0.9, age: 0 });
  }

  function resetWorld(targetState) {
    state = targetState;
    distance = 0;
    lastMilestone = 0;
    startBestSnapshot = bestScore;
    passedBestBanner = bestScore === 0;
    isNewBest = false;
    crashCause = "TERRAIN IMPACT";
    fuel = 100;
    suppliesCount = 0;
    nearMissCount = 0;

    scrollSpeed = PHYSICS.baseSpeed;
    elapsed = 0;
    hitstop = 0;
    crashTimer = 0;
    shakeTime = 0;
    shakeMag = 0;
    milestonePulse = 0;
    isHolding = false;

    heli.y = PLAYFIELD_H * 0.48;
    heli.vy = 0;
    heli.tilt = 0;
    heli.visible = true;

    smoke = [];
    dust = [];
    smokeSpawnTimer = 0;
    dustSpawnTimer = 0;
    debris = [];
    shockwaves = [];
    floaters = [];

    resetCave();

    for (let i = 1; i <= 10; i++) {
      smoke.push({
        x: heli.x - 42 - i * 24,
        y: heli.y + 4 + Math.sin(i * 0.45) * 3,
        r: 5 + i * 0.7,
        alpha: Math.max(0.08, 0.5 - i * 0.042),
        age: i * 0.07,
      });
    }

    syncOverlays();
  }

  function syncOverlays() {
    menuOverlay.hidden = state !== "MENU";
    pauseOverlay.hidden = state !== "PAUSED";
    gameOverOverlay.hidden = state !== "GAMEOVER";
    pauseBtn.hidden = !(state === "PLAYING" || state === "PAUSED");
  }

  function startGame(fromHoldInput = false) {
    sound.unlock();
    resetWorld("PLAYING");
    if (fromHoldInput) {
      isHolding = true;
    } else {
      heli.vy = -140;
    }
  }

  function togglePause() {
    if (state === "PLAYING") {
      state = "PAUSED";
      isHolding = false;
      syncOverlays();
    } else if (state === "PAUSED") {
      state = "PLAYING";
      lastFrameTime = performance.now();
      syncOverlays();
    }
  }

  function triggerCrash(cause) {
    if (state === "CRASHING" || state === "GAMEOVER") return;
    state = "CRASHING";
    crashCause = cause;
    isHolding = false;
    heli.visible = false;
    hitstop = 0.055;
    crashTimer = 0.82;
    shakeTime = 0.36;
    shakeMag = 10;

    const finalScore = Math.floor(distance);
    if (finalScore > bestScore) {
      bestScore = finalScore;
      isNewBest = true;
      saveBestScore(bestScore);
    }

    sound.playCrash();
    shockwaves.push({ x: heli.x, y: heli.y, r: 8, maxR: 92, alpha: 0.78 });

    const colors = ["#d4522f", "#e88a3a", "#f4f6f7", "#3f4b54", "#262f36", "#ffd9a0"];
    for (let i = 0; i < 42; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 310;
      debris.push({
        x: heli.x + (Math.random() - 0.5) * 18,
        y: heli.y + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 70,
        size: 3 + Math.random() * 5.8,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 13,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 0.5 + Math.random() * 0.45,
        age: 0,
      });
    }

    for (let i = 0; i < 12; i++) {
      smoke.push({
        x: heli.x + (Math.random() - 0.5) * 24,
        y: heli.y + (Math.random() - 0.5) * 20,
        r: 9 + Math.random() * 8,
        alpha: 0.65,
        age: 0,
      });
    }
  }

  function finishCrashToGameOver() {
    state = "GAMEOVER";
    gameOverAt = performance.now();
    crashEyebrowEl.textContent = crashCause;
    finalDistanceEl.textContent = `${Math.floor(distance)} m`;
    finalBestEl.textContent = `${bestScore} m`;
    finalSuppliesEl.textContent = String(suppliesCount);
    finalNearMissesEl.textContent = String(nearMissCount);
    newBestBadge.hidden = !isNewBest;
    syncOverlays();
  }

  function sampleWallHeight(x, isTop) {
    for (let i = 0; i < columns.length - 1; i++) {
      const a = columns[i];
      const b = columns[i + 1];
      if (x >= a.x && x <= b.x) {
        const t = (x - a.x) / (b.x - a.x);
        return isTop ? a.topH + (b.topH - a.topH) * t : a.bottomY + (b.bottomY - a.bottomY) * t;
      }
    }
    return isTop ? 40 : PLAYFIELD_H - 40;
  }

  function checkCollisionsAndNearMiss() {
    const left = heli.x + heli.hitOffsetX - heli.hitHalfW;
    const right = heli.x + heli.hitOffsetX + heli.hitHalfW;
    const top = heli.y + heli.hitOffsetY - heli.hitHalfH;
    const bottom = heli.y + heli.hitOffsetY + heli.hitHalfH;

    const samples = [left, (left + right) * 0.5, right];
    for (let i = 0; i < samples.length; i++) {
      const sx = samples[i];
      if (top <= sampleWallHeight(sx, true) || bottom >= sampleWallHeight(sx, false)) {
        return fuel <= 0 ? "OUT OF FUEL" : "TERRAIN IMPACT";
      }
    }

    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (right > o.x && left < o.x + o.w && bottom > o.y && top < o.y + o.h) {
        return fuel <= 0 ? "OUT OF FUEL" : "PILLAR STRIKE";
      }

      if (!o.nearMissed && o.x + o.w < left) {
        const verticalClear = Math.min(Math.abs(o.y - bottom), Math.abs(top - (o.y + o.h)));
        const overlappedY = bottom > o.y - 24 && top < o.y + o.h + 24;
        if (overlappedY && verticalClear <= 24) {
          o.nearMissed = true;
          nearMissCount += 1;
          sound.playNearMiss();
          spawnFloater("CLOSE PASS", heli.x + 12, heli.y - 26);
        }
      }
    }

    return null;
  }

  function updatePickups(dt) {
    const dx = scrollSpeed * dt;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      p.x -= dx;
      p.bob += dt * 3.8;

      if (!p.taken && heli.visible) {
        const dist = Math.hypot(heli.x - p.x, heli.y - (p.y + Math.sin(p.bob) * 4));
        if (dist < (p.type === "fuel" ? 32 : 28)) {
          p.taken = true;
          if (p.type === "fuel") {
            fuel = Math.min(100, fuel + PHYSICS.fuelRefill);
            sound.playPickup(true);
            spawnFloater("+FUEL", p.x, p.y - 18);
          } else {
            suppliesCount += 1;
            sound.playPickup(false);
            spawnFloater("+1 SUPPLY", p.x, p.y - 18);
          }
          for (let k = 0; k < 10; k++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 45 + Math.random() * 110;
            debris.push({
              x: p.x,
              y: p.y,
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd - 30,
              size: 3 + Math.random() * 2.5,
              rot: Math.random() * Math.PI,
              vrot: 6,
              color: p.type === "fuel" ? PALETTE.fuel : PALETTE.supplyLight,
              life: 0.35,
              age: 0,
            });
          }
        }
      }
    }
    pickups = pickups.filter((p) => !p.taken && p.x > -40);
  }

  function update(dt) {
    elapsed += dt;
    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      return;
    }

    const thrusting = isHolding && fuel > 0;
    heli.rotorPhase += dt * (thrusting ? 36 : fuel <= 0 ? 11 : 25);

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (milestonePulse > 0) milestonePulse = Math.max(0, milestonePulse - dt);

    if (state === "PAUSED") return;

    if (state === "MENU") {
      scrollSpeed = 165;
      const targetY = PLAYFIELD_H * 0.48 + Math.sin(elapsed * 2.1) * 26;
      heli.vy = (targetY - heli.y) * 4;
      heli.y += heli.vy * dt;
      heli.tilt = Math.max(-0.14, Math.min(0.14, heli.vy * 0.0012));
      advanceCave(dt, false);
      updateSmoke(dt, false);
      return;
    }

    if (state === "CRASHING") {
      crashTimer -= dt;
      updateDebris(dt);
      updateSmoke(dt, false);
      updateFloaters(dt);
      if (crashTimer <= 0) finishCrashToGameOver();
      return;
    }

    if (state === "GAMEOVER") {
      updateDebris(dt);
      updateFloaters(dt);
      return;
    }

    const prevDistance = distance;
    scrollSpeed = Math.min(PHYSICS.maxSpeed, PHYSICS.baseSpeed + distance * 0.11);
    distance += (scrollSpeed * dt) / 10;

    const drain = PHYSICS.fuelIdleDrain + (thrusting ? PHYSICS.fuelClimbExtra : 0);
    fuel = Math.max(0, fuel - drain * dt);

    if (!passedBestBanner && startBestSnapshot > 0 && distance >= startBestSnapshot) {
      passedBestBanner = true;
      milestonePulse = 0.8;
      sound.playMilestone();
      spawnFloater("NEW RECORD!", heli.x + 20, heli.y - 34);
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 140;
        debris.push({
          x: heli.x,
          y: heli.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 60,
          size: 3.5 + Math.random() * 3,
          rot: Math.random() * Math.PI,
          vrot: 8,
          color: i % 2 === 0 ? "#f4d38c" : "#d4522f",
          life: 0.55,
          age: 0,
        });
      }
    }

    const milestone = Math.floor(distance / 500);
    if (milestone > lastMilestone && prevDistance < milestone * 500) {
      lastMilestone = milestone;
      milestonePulse = 0.65;
      sound.playMilestone();
      spawnFloater(`${milestone * 500} m`, heli.x + 10, heli.y - 32);
    }

    const accel = thrusting ? PHYSICS.thrust : PHYSICS.gravity;
    heli.vy += accel * dt;
    heli.vy = Math.max(PHYSICS.maxRise, Math.min(PHYSICS.maxFall, heli.vy));
    heli.y += heli.vy * dt;

    const targetTilt = Math.max(-0.26, Math.min(0.34, heli.vy * 0.00062));
    heli.tilt += (targetTilt - heli.tilt) * Math.min(1, dt * 12);

    sound.rotorTimer -= dt;
    if (sound.rotorTimer <= 0) {
      sound.playRotorTick(thrusting, fuel <= 0);
      sound.rotorTimer = thrusting ? 0.08 : fuel <= 0 ? 0.16 : 0.112;
    }

    advanceCave(dt, true);
    updatePickups(dt);
    updateSmoke(dt, thrusting);
    updateGroundDust(dt);
    updateDebris(dt);
    updateFloaters(dt);

    const cause = checkCollisionsAndNearMiss();
    if (cause) {
      triggerCrash(cause);
    }
  }

  function advanceCave(dt, spawnStuff) {
    const dx = scrollSpeed * dt;
    parallaxDist += dx;

    for (let i = 0; i < columns.length; i++) {
      columns[i].x -= dx;
    }

    while (columns.length > 0 && columns[0].x + COLUMN_W < -COLUMN_W * 2) {
      columns.shift();
    }

    while (columns.length > 0) {
      const last = columns[columns.length - 1];
      if (last.x + COLUMN_W >= WORLD_W + COLUMN_W * 3) break;
      columns.push(nextCaveColumn(last.x + COLUMN_W));
    }

    for (let i = 0; i < obstacles.length; i++) {
      obstacles[i].x -= dx;
    }
    obstacles = obstacles.filter((o) => o.x + o.w > -60);

    if (spawnStuff) {
      distanceSinceObstacle += dx;
      if (distanceSinceObstacle >= nextObstacleGap) {
        spawnObstacle();
        distanceSinceObstacle = 0;
        const difficulty = Math.min(1, distance / 1800);
        const minGap = 350 - difficulty * 80;
        const maxGap = 475 - difficulty * 105;
        nextObstacleGap = minGap + Math.random() * (maxGap - minGap);
      }

      distanceSinceFuel += dx;
      if (distanceSinceFuel >= nextFuelGap) {
        spawnFuelDrum();
        distanceSinceFuel = 0;
        nextFuelGap = 1380 + Math.random() * 480;
      }

      distanceSinceSupplies += dx;
      if (distanceSinceSupplies >= nextSupplyGap) {
        spawnSupplyArc();
        distanceSinceSupplies = 0;
        nextSupplyGap = 860 + Math.random() * 420;
      }
    }
  }

  function updateSmoke(dt, thrusting) {
    const dx = scrollSpeed * dt;
    if (heli.visible) {
      smokeSpawnTimer -= dt;
      if (smokeSpawnTimer <= 0) {
        smokeSpawnTimer = thrusting ? 0.042 : 0.064;
        smoke.push({
          x: heli.x - 42,
          y: heli.y + 1 + (Math.random() - 0.5) * 3,
          r: thrusting ? 6.2 : fuel <= 0 ? 7.5 : 4.8,
          alpha: fuel <= 0 ? 0.6 : thrusting ? 0.52 : 0.34,
          dark: fuel <= 0 || fuel < 20,
          age: 0,
        });
      }
    }

    for (let i = 0; i < smoke.length; i++) {
      const p = smoke[i];
      p.x -= dx;
      p.y += (Math.sin(p.age * 7 + i) * 10 - 12) * dt;
      p.age += dt;
      p.r += 9.5 * dt;
      p.alpha = Math.max(0, p.alpha - dt * 0.6);
    }
    smoke = smoke.filter((p) => p.x + p.r * 2 > -20 && p.alpha > 0.02);
  }

  function updateGroundDust(dt) {
    const dx = scrollSpeed * dt;
    if (heli.visible && state === "PLAYING") {
      const floorY = sampleWallHeight(heli.x, false);
      const altitude = floorY - (heli.y + 18);
      if (altitude < 58 && altitude > 0) {
        dustSpawnTimer -= dt;
        if (dustSpawnTimer <= 0) {
          dustSpawnTimer = 0.045;
          dust.push({
            x: heli.x + (Math.random() - 0.5) * 26,
            y: floorY - 3,
            vx: -dx * 0.25 + (Math.random() - 0.5) * 40,
            vy: -18 - Math.random() * 28,
            r: 4 + Math.random() * 4,
            alpha: 0.42 * (1 - altitude / 58),
            age: 0,
          });
        }
      }
    }

    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      d.x -= dx - d.vx * dt;
      d.y += d.vy * dt;
      d.r += 10 * dt;
      d.alpha -= dt * 0.7;
    }
    dust = dust.filter((d) => d.alpha > 0.02 && d.x > -20);
  }

  function updateDebris(dt) {
    for (let i = 0; i < debris.length; i++) {
      const p = debris[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 880 * dt;
      p.vx *= 0.99;
      p.rot += p.vrot * dt;
    }
    debris = debris.filter((p) => p.age < p.life);

    for (let i = 0; i < shockwaves.length; i++) {
      const s = shockwaves[i];
      s.r += 240 * dt;
      s.alpha = Math.max(0, 0.78 * (1 - s.r / s.maxR));
    }
    shockwaves = shockwaves.filter((s) => s.alpha > 0.02);
  }

  function updateFloaters(dt) {
    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      f.age += dt;
      f.y -= 42 * dt;
    }
    floaters = floaters.filter((f) => f.age < f.life);
  }

  function drawSkyAndRidges(biome) {
    const grad = ctx.createLinearGradient(0, 0, 0, PLAYFIELD_H);
    grad.addColorStop(0, biome.skyTop);
    grad.addColorStop(0.55, biome.skyMid);
    grad.addColorStop(1, biome.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, PLAYFIELD_H);

    if (biome.night > 0.15) {
      STARS.forEach((s) => {
        const alpha = biome.night * (0.35 + 0.35 * Math.sin(elapsed * 2 + s.twinkle));
        ctx.fillStyle = `rgba(244, 240, 224, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    drawRidgeLayer(0.11, 316, 44, 0.0055, 1.3, biome.farRidge, false);

    if (biome.mist > 0.01) {
      const mistGrad = ctx.createLinearGradient(0, 270, 0, 410);
      mistGrad.addColorStop(0, "rgba(240, 244, 246, 0)");
      mistGrad.addColorStop(0.5, `rgba(240, 244, 246, ${biome.mist.toFixed(2)})`);
      mistGrad.addColorStop(1, "rgba(240, 244, 246, 0)");
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 270, WORLD_W, 140);
    }

    drawRidgeLayer(0.25, 372, 34, 0.0075, 3.8, biome.nearRidge, true);
  }

  function drawRidgeLayer(speedFactor, baseY, amp, freq, phase, color, withTrees) {
    const offset = parallaxDist * speedFactor;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, PLAYFIELD_H);
    for (let x = 0; x <= WORLD_W + 24; x += 24) {
      const wx = x + offset;
      const h =
        Math.sin(wx * freq + phase) * amp +
        Math.sin(wx * freq * 2.1 + phase * 1.7) * (amp * 0.36);
      ctx.lineTo(x, baseY + h);
    }
    ctx.lineTo(WORLD_W, PLAYFIELD_H);
    ctx.closePath();
    ctx.fill();

    if (withTrees) {
      const step = 76;
      const startIdx = Math.floor(offset / step);
      for (let idx = startIdx - 1; idx < startIdx + Math.ceil(WORLD_W / step) + 2; idx++) {
        if ((Math.abs(idx * 31 + 7) % 5) < 2) continue;
        const wx = idx * step;
        const sx = wx - offset;
        const ry =
          baseY +
          Math.sin(wx * freq + phase) * amp +
          Math.sin(wx * freq * 2.1 + phase * 1.7) * (amp * 0.36);
        const h = 12 + (Math.abs(idx * 17) % 10);
        ctx.beginPath();
        ctx.moveTo(sx, ry - h);
        ctx.lineTo(sx - 5.5, ry + 2);
        ctx.lineTo(sx + 5.5, ry + 2);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawBestMarker() {
    if (state !== "PLAYING" || startBestSnapshot <= 0) return;
    const deltaPx = (startBestSnapshot - distance) * 10;
    const sx = heli.x + deltaPx;
    if (sx < -40 || sx > WORLD_W + 40) return;

    ctx.save();
    ctx.strokeStyle = "rgba(201, 143, 41, 0.55)";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, PLAYFIELD_H);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = "#c98f29";
    ctx.fillRect(sx - 28, 72, 56, 20);
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("BEST", sx, 82);
    ctx.restore();
  }

  function drawSearchlight(biome) {
    if (!heli.visible || biome.night < 0.25) return;
    ctx.save();
    ctx.translate(heli.x + 22, heli.y + 4);
    ctx.rotate(heli.tilt * 0.7 + 0.08);

    const alpha = Math.min(0.28, (biome.night - 0.2) * 0.36);
    const beam = ctx.createLinearGradient(0, 0, 290, 0);
    beam.addColorStop(0, `rgba(255, 240, 198, ${alpha.toFixed(3)})`);
    beam.addColorStop(1, "rgba(255, 240, 198, 0)");

    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(290, -76);
    ctx.lineTo(290, 86);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRockStrata(yStart, yEnd) {
    const start = Math.floor(yStart / 20) * 20;
    const shift = -(parallaxDist % 120);
    for (let y = start; y < yEnd; y += 20) {
      const band = Math.floor(y / 20);
      ctx.fillStyle = band % 2 === 0 ? PALETTE.rockStrata : PALETTE.rockDeep;
      ctx.globalAlpha = 0.48;
      ctx.fillRect(-10, y, WORLD_W + 20, 6);

      ctx.globalAlpha = 0.24;
      for (let x = shift + (band % 3) * 40; x < WORLD_W + 120; x += 120) {
        ctx.fillRect(x, y, 2, 20);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCave() {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(columns[0].x, -10);
    for (let i = 0; i < columns.length; i++) {
      ctx.lineTo(columns[i].x, columns[i].topH);
    }
    ctx.lineTo(columns[columns.length - 1].x, -10);
    ctx.closePath();

    ctx.fillStyle = PALETTE.rockBase;
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawRockStrata(0, 270);
    ctx.restore();

    ctx.strokeStyle = PALETTE.rockShadow;
    ctx.lineWidth = 4;
    ctx.beginPath();
    columns.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.topH) : ctx.lineTo(c.x, c.topH)));
    ctx.stroke();

    ctx.strokeStyle = PALETTE.rockEdge;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    columns.forEach((c, i) =>
      i === 0 ? ctx.moveTo(c.x, c.topH - 3) : ctx.lineTo(c.x, c.topH - 3)
    );
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(columns[0].x, PLAYFIELD_H + 10);
    for (let i = 0; i < columns.length; i++) {
      ctx.lineTo(columns[i].x, columns[i].bottomY);
    }
    ctx.lineTo(columns[columns.length - 1].x, PLAYFIELD_H + 10);
    ctx.closePath();

    ctx.fillStyle = PALETTE.rockBase;
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawRockStrata(PLAYFIELD_H - 270, PLAYFIELD_H);
    ctx.restore();

    ctx.strokeStyle = PALETTE.rockEdge;
    ctx.lineWidth = 3;
    ctx.beginPath();
    columns.forEach((c, i) =>
      i === 0 ? ctx.moveTo(c.x, c.bottomY + 1) : ctx.lineTo(c.x, c.bottomY + 1)
    );
    ctx.stroke();
    ctx.restore();
  }

  function drawObstacles(biome) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];

      ctx.fillStyle = "rgba(18, 25, 31, 0.18)";
      ctx.fillRect(o.x + 5, o.y + 5, o.w, o.h);

      ctx.fillStyle = PALETTE.rockBase;
      ctx.fillRect(o.x, o.y, o.w, o.h);

      ctx.fillStyle = PALETTE.rockEdge;
      ctx.fillRect(o.x, o.y, 4, o.h);
      ctx.fillStyle = PALETTE.rockShadow;
      ctx.fillRect(o.x + o.w - 4, o.y, 4, o.h);

      ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
      for (let py = o.y + 22; py < o.y + o.h - 14; py += 20) {
        ctx.fillRect(o.x + 5, py, o.w - 10, 2);
      }

      const capH = Math.min(11, o.h * 0.22);
      [o.y, o.y + o.h - capH].forEach((cy) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(o.x, cy, o.w, capH);
        ctx.clip();
        ctx.fillStyle = PALETTE.hazard;
        ctx.fillRect(o.x, cy, o.w, capH);
        ctx.fillStyle = "#f4f6f7";
        for (let sx = -10; sx < o.w + 10; sx += 14) {
          ctx.beginPath();
          ctx.moveTo(o.x + sx, cy + capH);
          ctx.lineTo(o.x + sx + 6, cy + capH);
          ctx.lineTo(o.x + sx + 12, cy);
          ctx.lineTo(o.x + sx + 6, cy);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });

      ctx.strokeStyle = PALETTE.rockShadow;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);

      const pulse = 0.45 + 0.55 * Math.max(0, Math.sin(elapsed * 4 + o.beaconPhase));
      if (biome.night > 0.2 || pulse > 0.72) {
        ctx.fillStyle = `rgba(212, 82, 47, ${(0.35 + pulse * 0.65).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(o.x + o.w * 0.5, o.y - 3, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawPickups() {
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const py = p.y + Math.sin(p.bob) * 4;

      if (p.type === "fuel") {
        ctx.save();
        ctx.translate(p.x, py);

        if (fuel < 40) {
          const r = 18 + Math.sin(elapsed * 7) * 4;
          ctx.strokeStyle = "rgba(212, 82, 47, 0.55)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = "rgba(20, 26, 30, 0.2)";
        ctx.beginPath();
        ctx.roundRect(-10, -11, 24, 28, 4);
        ctx.fill();

        ctx.fillStyle = PALETTE.fuel;
        ctx.strokeStyle = "#7a2611";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-12, -13, 24, 26, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = PALETTE.fuelCap;
        ctx.fillRect(-5, -17, 10, 4);
        ctx.fillStyle = "#f4f6f7";
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("F", 0, 1);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x, py);

        ctx.fillStyle = "rgba(20, 26, 30, 0.16)";
        ctx.beginPath();
        ctx.arc(2, 3, 11, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = PALETTE.supply;
        ctx.strokeStyle = "#7d5812";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = PALETTE.supplyLight;
        ctx.beginPath();
        ctx.arc(-2, -2, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawSmokeAndDust() {
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, d.alpha);
      ctx.fillStyle = "#9ca8b0";
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < smoke.length; i++) {
      const p = smoke[i];
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.dark ? "#545d63" : "#eef1f3";
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawHelicopter() {
    if (!heli.visible) return;
    const thrusting = isHolding && fuel > 0;

    ctx.save();
    ctx.translate(heli.x, heli.y);
    ctx.rotate(heli.tilt);

    ctx.strokeStyle = PALETTE.heliBodyShade;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-14, -1);
    ctx.lineTo(-42, -9);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.heliBody;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-14, -2);
    ctx.lineTo(-42, -10);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.heliStripe;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-29, -5.5);
    ctx.lineTo(-36, -7.8);
    ctx.stroke();

    ctx.fillStyle = PALETTE.heliStripe;
    ctx.beginPath();
    ctx.moveTo(-38, -9);
    ctx.lineTo(-45, -19);
    ctx.lineTo(-39, -19);
    ctx.lineTo(-33, -7);
    ctx.closePath();
    ctx.fill();

    if (Math.sin(elapsed * 8) > 0.25) {
      ctx.fillStyle = "#ff6b4a";
      ctx.beginPath();
      ctx.arc(-42, -20, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(-44, -11);
    ctx.fillStyle = PALETTE.rotorBlur;
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    const tailAngle = heli.rotorPhase * 1.4;
    ctx.strokeStyle = PALETTE.rotorBlade;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(Math.cos(tailAngle) * -7, Math.sin(tailAngle) * -7);
    ctx.lineTo(Math.cos(tailAngle) * 7, Math.sin(tailAngle) * 7);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = PALETTE.heliMetal;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.lineTo(-13, 18);
    ctx.moveTo(10, 10);
    ctx.lineTo(13, 18);
    ctx.moveTo(-22, 18);
    ctx.lineTo(25, 18);
    ctx.quadraticCurveTo(31, 18, 32, 13);
    ctx.stroke();

    ctx.fillStyle = PALETTE.heliBody;
    ctx.beginPath();
    ctx.ellipse(4, 1, 25, 12.5, 0.03, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(4, 1, 25, 12.5, 0.03, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = PALETTE.heliBodyShade;
    ctx.fillRect(-24, 5, 60, 12);

    ctx.fillStyle = PALETTE.heliStripe;
    ctx.fillRect(-22, 1, 56, 4.5);

    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillRect(-16, -11, 34, 2);
    ctx.restore();

    ctx.strokeStyle = "rgba(27, 36, 43, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(4, 1, 25, 12.5, 0.03, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = PALETTE.heliGlass;
    ctx.beginPath();
    ctx.moveTo(10, -9);
    ctx.quadraticCurveTo(28, -8, 28, 3);
    ctx.lineTo(11, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.heliGlassLight;
    ctx.beginPath();
    ctx.moveTo(13, -7);
    ctx.quadraticCurveTo(22, -6.5, 23, -1);
    ctx.lineTo(17, -0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.heliGlass;
    ctx.beginPath();
    ctx.roundRect(-5, -5.5, 10, 7, 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.heliMetal;
    ctx.fillRect(0, -17, 5, 7);

    ctx.fillStyle = PALETTE.rotorBlur;
    ctx.beginPath();
    ctx.ellipse(2.5, -16.5, 48, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    const span = 48 * (0.35 + 0.65 * Math.abs(Math.cos(heli.rotorPhase)));
    ctx.strokeStyle = PALETTE.rotorBlade;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(2.5 - span, -16.5);
    ctx.lineTo(2.5 + span, -16.5);
    ctx.stroke();

    ctx.fillStyle = PALETTE.heliMetal;
    ctx.beginPath();
    ctx.arc(2.5, -16.5, 3, 0, Math.PI * 2);
    ctx.fill();

    if (thrusting && state === "PLAYING") {
      ctx.fillStyle = "rgba(212, 82, 47, 0.85)";
      ctx.beginPath();
      ctx.arc(17, 10.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawDebrisAndFloaters() {
    for (let i = 0; i < shockwaves.length; i++) {
      const s = shockwaves[i];
      ctx.save();
      ctx.globalAlpha = s.alpha;
      ctx.strokeStyle = "#f4f6f7";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < debris.length; i++) {
      const p = debris[i];
      const alpha = Math.max(0, 1 - p.age / p.life);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size * 0.72);
      ctx.restore();
    }

    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      const alpha = Math.max(0, 1 - f.age / f.life);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "#f4f6f7";
      ctx.strokeStyle = "rgba(20, 26, 30, 0.78)";
      ctx.lineWidth = 3.5;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  function drawHudBar() {
    ctx.fillStyle = PALETTE.hudBg;
    ctx.fillRect(0, PLAYFIELD_H, WORLD_W, HUD_BAR_H + 2);

    ctx.fillStyle = milestonePulse > 0 ? PALETTE.supply : PALETTE.hudBorder;
    ctx.fillRect(0, PLAYFIELD_H, WORLD_W, 2);

    const displayDistance = Math.floor(distance);
    const displayBest = Math.max(bestScore, state === "PLAYING" ? displayDistance : 0);
    const midY = PLAYFIELD_H + HUD_BAR_H * 0.54;

    ctx.textBaseline = "middle";

    ctx.textAlign = "left";
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = PALETTE.hudLabel;
    ctx.fillText("DISTANCE", 28, midY - 1);
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = PALETTE.hudValue;
    ctx.fillText(`${displayDistance} m`, 94, midY);

    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = PALETTE.hudLabel;
    ctx.fillText("SUPPLIES", 230, midY - 1);
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = PALETTE.supplyLight;
    ctx.fillText(String(suppliesCount), 296, midY);

    const barW = 160;
    const barH = 11;
    const barX = 500;
    const barY = midY - barH * 0.5;
    const lowFuel = fuel <= 25;

    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = lowFuel && Math.sin(elapsed * 10) > 0 ? "#e86a4c" : PALETTE.hudLabel;
    ctx.textAlign = "right";
    ctx.fillText(fuel <= 0 ? "EMPTY" : "FUEL", barX - 10, midY - 1);

    ctx.fillStyle = "#2b353e";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 3);
    ctx.fill();

    const fillW = Math.max(0, (fuel / 100) * (barW - 2));
    if (fillW > 0) {
      ctx.fillStyle = lowFuel ? "#d4522f" : fuel < 55 ? "#d99838" : "#6b9f74";
      ctx.beginPath();
      ctx.roundRect(barX + 1, barY + 1, fillW, barH - 2, 2);
      ctx.fill();
    }

    const bestText = `${displayBest} m`;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = PALETTE.hudValue;
    ctx.textAlign = "right";
    const bw = ctx.measureText(bestText).width;
    ctx.fillText(bestText, WORLD_W - 28, midY);

    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = PALETTE.hudLabel;
    ctx.fillText("BEST", WORLD_W - 28 - bw - 10, midY - 1);
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const intensity = shakeMag * (shakeTime / 0.36);
      ctx.translate(
        (Math.random() - 0.5) * 2 * intensity,
        (Math.random() - 0.5) * 2 * intensity
      );
    }

    const biome = currentBiome();
    drawSkyAndRidges(biome);
    drawBestMarker();
    drawSearchlight(biome);
    drawCave();
    drawObstacles(biome);
    drawPickups();
    drawSmokeAndDust();
    drawHelicopter();
    drawDebrisAndFloaters();
    drawHudBar();

    ctx.restore();
  }

  let lastFrameTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function handlePress() {
    sound.unlock();
    if (state === "PLAYING") isHolding = true;
  }

  function handleRelease() {
    isHolding = false;
  }

  window.addEventListener("keydown", (e) => {
    const key = e.code;
    if (key === "KeyM") {
      sound.setMuted(!sound.muted);
      return;
    }
    if (key === "KeyP" || key === "Escape") {
      if (state === "PLAYING" || state === "PAUSED") {
        e.preventDefault();
        togglePause();
      }
      return;
    }
    if (key === "Space" || key === "ArrowUp" || key === "KeyW" || key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;

      if (state === "MENU") {
        startGame(key !== "Enter");
      } else if (state === "GAMEOVER") {
        if (performance.now() - gameOverAt > 260) {
          startGame(key !== "Enter");
        }
      } else if (state === "PLAYING") {
        handlePress();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      handleRelease();
    }
  });

  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener("touchend", (e) => {
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    lastPointerDownAt = performance.now();
    handlePress();
  });

  window.addEventListener("pointerup", handleRelease);
  window.addEventListener("pointercancel", handleRelease);
  window.addEventListener("blur", handleRelease);

  startBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    startGame(false);
  });

  retryBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (performance.now() - lastPointerDownAt < 120) return;
    startGame(false);
  });

  resumeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePause();
  });

  restartFromPauseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    startGame(false);
  });

  pauseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePause();
  });

  muteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sound.setMuted(!sound.muted);
    if (!sound.muted) sound.unlock();
  });

  resetWorld("MENU");
  requestAnimationFrame(loop);
})();
