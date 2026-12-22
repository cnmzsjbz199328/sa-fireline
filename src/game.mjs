import { ASSETS } from './assets.mjs';
import { TERRAIN_PACK, GW, GH, CELL_COUNT, MAP_W, MAP_H } from './terrain.mjs';
import { COSTS, BOMBER_COOLDOWN, MAX_PARTICLES, SIM_STEP, TOWN_DEFS, WEATHER_PRESETS, STAGES } from './config.mjs';
import { requestForecast } from './weather.mjs';

(() => {
  'use strict';


  // ==== DOM REFERENCES (declared BEFORE any listeners — zero TDZ) ====
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const ovEyebrow = document.getElementById('ovEyebrow');
  const ovTitle = document.getElementById('ovTitle');
  const ovSub = document.getElementById('ovSub');
  const ovSprites = document.getElementById('ovSprites');
  const ovStats = document.getElementById('ovStats');
  const ovPrompt = document.getElementById('ovPrompt');
  const stageBtn = document.getElementById('stageBtn');
  const stageLabel = document.getElementById('stageLabel');
  const budgetVal = document.getElementById('budgetVal');
  const townsVal = document.getElementById('townsVal');
  const waveTimerVal = document.getElementById('waveTimerVal');
  const waveLabel = document.getElementById('waveLabel');
  const weatherDot = document.getElementById('weatherDot');
  const windArrow = document.getElementById('windArrow');
  const windVal = document.getElementById('windVal');
  const weatherSub = document.getElementById('weatherSub');
  const layersBtn = document.getElementById('layersBtn');
  const layersPopover = document.getElementById('layersPopover');
  const chkFuel = document.getElementById('chkFuel');
  const chkScars = document.getElementById('chkScars');
  const chkWind = document.getElementById('chkWind');
  const chkLabels = document.getElementById('chkLabels');
  const btnWeatherLive = document.getElementById('btnWeatherLive');
  const liveStatus = document.getElementById('liveStatus');
  const btnWeatherPreset = document.getElementById('btnWeatherPreset');
  const presetName = document.getElementById('presetName');
  const stageList = document.getElementById('stageList');
  const pauseBtn = document.getElementById('pauseBtn');
  const cleanBtn = document.getElementById('cleanBtn');
  const cleanExitBtn = document.getElementById('cleanExitBtn');
  const muteBtn = document.getElementById('muteBtn');
  const toastEl = document.getElementById('toast');
  const toolBtns = Array.from(document.querySelectorAll('.tool-btn[data-tool]'));
  const bomberCdEl = document.getElementById('bomberCd');
  const upgradeBtn = document.getElementById('upgradeBtn');
  const upgradeLabel = document.getElementById('upgradeLabel');
  const upgradeCostEl = document.getElementById('upgradeCost');
  const camResetBtn = document.getElementById('camResetBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomFitBtn = document.getElementById('zoomFitBtn');

  // Wire embedded sprite URIs into DOM img tags
  document.querySelectorAll('img[data-sprite]').forEach(img => {
    const k = img.getAttribute('data-sprite');
    if (ASSETS[k]) img.src = ASSETS[k];
  });

  // Load images into Image objects for Canvas
  const images = {};
  Object.keys(ASSETS).forEach(k => {
    const im = new Image();
    im.src = ASSETS[k];
    images[k] = im;
  });

  // ==== STATE ====
  const terrainType = new Uint8Array(CELL_COUNT);
  const elev = new Float32Array(CELL_COUNT);
  const fuel = new Float32Array(CELL_COUNT);
  const fire = new Float32Array(CELL_COUNT);      // 0..1 intensity
  const burn = new Float32Array(CELL_COUNT);      // 0..1 scorch scar
  const moisture = new Float32Array(CELL_COUNT);  // 0..1 dampness
  const retardant = new Float32Array(CELL_COUNT); // 0..1 red aerial retardant
  const firebreak = new Uint8Array(CELL_COUNT);   // 1 = carved dirt line

  for (let i = 0; i < CELL_COUNT; i++) {
    terrainType[i] = parseInt(TERRAIN_PACK.t[i], 10);
    elev[i] = parseInt(TERRAIN_PACK.e[i], 10) / 9;
  }

  let mode = 'title'; // 'title' | 'playing' | 'paused' | 'victory' | 'defeat'
  let stageIdx = 0;
  let budget = 420;
  let upgradeLevel = 1; // 1..4
  let timeLeft = 58;
  let elapsed = 0;
  let simAccum = 0;
  let bomberCooldown = 0;
  let windShiftTriggered = false;
  let windShiftAlertTimer = 0;
  let cellsExtinguished = 0;
  let towns = [];
  let units = [];
  let selectedUnit = null;
  let activeTool = 'tanker';
  let bombers = [];
  let emberAlerts = [];
  let particles = [];
  let windParticles = [];
  let layers = { fuel: true, scars: true, wind: true, labels: true };
  let isDraggingDozer = false;
  let lastDozerCell = -1;
  let activeDozerVisual = null;
  let pointerWorld = { x: MAP_W * 0.5, y: MAP_H * 0.5, inside: false };
  let toastTimer = 0;

  // Camera state (world coordinates 1280x720)
  const cam = { nx: 0.5, ny: 0.5, zoom: 1.0, tx: 0.5, ty: 0.5, tzoom: 1.0 };

  // Weather state
  let weather = {
    source: 'preset', // 'live' | 'preset'
    presetIdx: 1,
    name: WEATHER_PRESETS[1].name,
    short: WEATHER_PRESETS[1].short,
    windFromDeg: WEATHER_PRESETS[1].windFromDeg,
    targetWindFromDeg: WEATHER_PRESETS[1].windFromDeg,
    speedKmh: WEATHER_PRESETS[1].speedKmh,
    gustsKmh: WEATHER_PRESETS[1].gustsKmh,
    tempC: WEATHER_PRESETS[1].tempC,
    rh: WEATHER_PRESETS[1].rh,
    precipMm: WEATHER_PRESETS[1].precipMm,
    precipProb: WEATHER_PRESETS[1].precipProb,
    fetchedAt: 0,
    liveCache: null
  };

  // ==== WEB AUDIO SYNTH ====
  let audioCtx = null;
  let muted = false;
  let crackleGain = null;
  let hoseGain = null;

  function ensureAudio() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      // Continuous subtle fire crackle / ambience buffer
      const sr = audioCtx.sampleRate;
      const buf = audioCtx.createBuffer(1, sr * 2, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = (Math.random() * 2 - 1) * (Math.random() > 0.992 ? 0.9 : 0.08);
      }
      const fireSrc = audioCtx.createBufferSource();
      fireSrc.buffer = buf; fireSrc.loop = true;
      const fireFilter = audioCtx.createBiquadFilter();
      fireFilter.type = 'bandpass'; fireFilter.frequency.value = 1100; fireFilter.Q.value = 1.2;
      crackleGain = audioCtx.createGain(); crackleGain.gain.value = 0;
      fireSrc.connect(fireFilter).connect(crackleGain).connect(audioCtx.destination);
      fireSrc.start();

      // Continuous hose hiss
      const hBuf = audioCtx.createBuffer(1, sr * 1.5, sr);
      const hd = hBuf.getChannelData(0);
      for (let i = 0; i < hd.length; i++) hd[i] = Math.random() * 2 - 1;
      const hoseSrc = audioCtx.createBufferSource();
      hoseSrc.buffer = hBuf; hoseSrc.loop = true;
      const hoseFilter = audioCtx.createBiquadFilter();
      hoseFilter.type = 'highpass'; hoseFilter.frequency.value = 2200;
      hoseGain = audioCtx.createGain(); hoseGain.gain.value = 0;
      hoseSrc.connect(hoseFilter).connect(hoseGain).connect(audioCtx.destination);
      hoseSrc.start();
    } catch (_) {}
  }

  function playTone(freq, endFreq, dur, type, vol) {
    if (muted || !audioCtx) return;
    try {
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (_) {}
  }

  function playBomberFlyby() {
    if (muted || !audioCtx) return;
    playTone(170, 82, 1.4, 'sawtooth', 0.045);
    playTone(125, 65, 1.5, 'triangle', 0.055);
  }

  function playWindAlert() {
    playTone(540, 680, 0.16, 'triangle', 0.07);
    setTimeout(() => playTone(680, 480, 0.24, 'triangle', 0.07), 180);
  }

  function playPlaceSound() { playTone(320, 480, 0.09, 'sine', 0.06); }
  function playDozerSound() { playTone(110, 95, 0.07, 'square', 0.025); }

  // ==== HELPERS ====
  function idx(gx, gy) { return gy * GW + gx; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) {
    let diff = ((b - a + 540) % 360) - 180;
    return (a + diff * t + 360) % 360;
  }
  function degToCompass(deg) {
    const dirs = ['N','NE','E','SE','S','SW','W','NW'];
    return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
  }
  function baseFuelForType(t) {
    if (t === 0) return 0;
    if (t === 1) return 0.42;
    if (t === 2) return 0.62;
    return 0.92;
  }
  function showToast(msg, dur = 2.6) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastTimer = dur;
  }
  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  // ==== VIEWPORT / CAMERA TRANSFORMS ====
  let viewW = 1280, viewH = 720, dpr = 1;
  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
  }

  function getMinZoom() {
    // Allow zooming out all the way to see the full 16:9 South Australia map even on portrait phones
    const contain = Math.min(viewW / MAP_W, viewH / MAP_H);
    const cover = Math.max(viewW / MAP_W, viewH / MAP_H);
    return Math.min(1.0, contain / cover);
  }

  function getRenderTransform() {
    const coverScale = Math.max(viewW / MAP_W, viewH / MAP_H);
    const minZ = getMinZoom();
    const z = clamp(cam.zoom, minZ, 4.2);
    const scale = coverScale * z;
    const scaledW = MAP_W * scale;
    const scaledH = MAP_H * scale;
    let ox = viewW * 0.5 - cam.nx * MAP_W * scale;
    let oy = viewH * 0.5 - cam.ny * MAP_H * scale;
    if (scaledW <= viewW) {
      ox = (viewW - scaledW) * 0.5;
    } else {
      ox = Math.min(0, Math.max(viewW - scaledW, ox));
    }
    if (scaledH <= viewH) {
      oy = (viewH - scaledH) * 0.5;
    } else {
      oy = Math.min(0, Math.max(viewH - scaledH, oy));
    }
    return { scale, ox, oy, minZ };
  }

  function clampCamTarget() {
    const minZ = getMinZoom();
    cam.tzoom = clamp(cam.tzoom, minZ, 4.2);
    const coverScale = Math.max(viewW / MAP_W, viewH / MAP_H);
    const scale = coverScale * cam.tzoom;
    const halfW = (viewW * 0.5) / (MAP_W * scale);
    const halfH = (viewH * 0.5) / (MAP_H * scale);
    cam.tx = halfW >= 0.5 ? 0.5 : clamp(cam.tx, halfW, 1 - halfW);
    cam.ty = halfH >= 0.5 ? 0.5 : clamp(cam.ty, halfH, 1 - halfH);
  }

  function getStageZoom(st) {
    // Portrait/mobile screens start wider so town + firefront fit comfortably
    const isPortrait = viewH > viewW * 1.05;
    if (isPortrait) return Math.max(getMinZoom(), Math.min(st.cam.zoom * 0.42, 0.95));
    return st.cam.zoom;
  }

  function screenToWorld(sx, sy) {
    const tr = getRenderTransform();
    return { x: (sx - tr.ox) / tr.scale, y: (sy - tr.oy) / tr.scale };
  }

  function worldToGrid(wx, wy) {
    const gx = clamp(Math.floor((wx / MAP_W) * GW), 0, GW - 1);
    const gy = clamp(Math.floor((wy / MAP_H) * GH), 0, GH - 1);
    return { gx, gy };
  }

  function isLandCell(gx, gy) {
    if (gx < 0 || gx >= GW || gy < 0 || gy >= GH) return false;
    return terrainType[idx(gx, gy)] !== 0;
  }

  // ==== WEATHER: OPEN-METEO LIVE + OFFLINE FALLBACK ====
  function applyPresetWeather(i) {
    const p = WEATHER_PRESETS[(i + WEATHER_PRESETS.length) % WEATHER_PRESETS.length];
    weather.source = 'preset';
    weather.presetIdx = (i + WEATHER_PRESETS.length) % WEATHER_PRESETS.length;
    weather.name = p.name;
    weather.short = p.short;
    weather.windFromDeg = p.windFromDeg;
    weather.targetWindFromDeg = p.windFromDeg;
    weather.speedKmh = p.speedKmh;
    weather.gustsKmh = p.gustsKmh;
    weather.tempC = p.tempC;
    weather.rh = p.rh;
    weather.precipMm = p.precipMm;
    weather.precipProb = p.precipProb;
    presetName.textContent = p.short;
    updateWeatherUI();
  }

  async function fetchLiveWeather(manual) {
    const now = Date.now();
    // Cache TTL 20 minutes
    if (weather.liveCache && (now - weather.fetchedAt < 20 * 60 * 1000) && !manual) {
      applyLiveCache(weather.liveCache);
      return true;
    }
    liveStatus.textContent = '...';
    try {
      const arr = await requestForecast();
      weather.liveCache = arr;
      weather.fetchedAt = now;
      applyLiveCache(arr);
      liveStatus.textContent = 'Live';
      if (manual) showToast('Synced live South Australia weather (Open-Meteo)');
      return true;
    } catch (_) {
      liveStatus.textContent = 'Offline';
      if (manual) showToast('Offline — using South Australia weather presets');
      return false;
    }
  }

  function applyLiveCache(arr) {
    // Average Adelaide / Barossa / Victor Harbor / KI readings
    const sample = arr[Math.min(stageIdx === 3 ? 3 : stageIdx === 2 ? 2 : stageIdx === 1 ? 1 : 0, arr.length - 1)] || arr[0];
    const c = sample && sample.current ? sample.current : null;
    if (!c) return;
    weather.source = 'live';
    weather.name = 'Live SA Weather';
    weather.short = 'Live';
    weather.windFromDeg = Number.isFinite(c.wind_direction_10m) ? c.wind_direction_10m : 220;
    weather.targetWindFromDeg = weather.windFromDeg;
    weather.speedKmh = Number.isFinite(c.wind_speed_10m) ? Math.round(c.wind_speed_10m) : 18;
    weather.gustsKmh = Number.isFinite(c.wind_gusts_10m) ? Math.round(c.wind_gusts_10m) : weather.speedKmh + 10;
    weather.tempC = Number.isFinite(c.temperature_2m) ? Math.round(c.temperature_2m) : 26;
    weather.rh = Number.isFinite(c.relative_humidity_2m) ? Math.round(c.relative_humidity_2m) : 40;
    weather.precipMm = Number.isFinite(c.precipitation) ? c.precipitation : 0;
    const pp = sample.hourly && sample.hourly.precipitation_probability ? sample.hourly.precipitation_probability[0] : 0;
    weather.precipProb = Number.isFinite(pp) ? pp : 0;
    updateWeatherUI();
  }

  function updateWeatherUI() {
    const dir = degToCompass(weather.windFromDeg);
    // Arrow points where wind blows TO (fromDeg + 180)
    windArrow.style.transform = `rotate(${(weather.windFromDeg + 180) % 360}deg)`;
    windVal.textContent = `${Math.round(weather.speedKmh)} km/h ${dir}`;
    const srcTag = weather.source === 'live' ? 'Live' : weather.short;
    const rainTag = weather.precipMm > 0.1 ? ` · ${weather.precipMm.toFixed(1)}mm` : '';
    weatherSub.textContent = `${srcTag} · ${Math.round(weather.tempC)}°C · ${Math.round(weather.rh)}% RH${rainTag}`;
    weatherDot.className = weather.source === 'live' ? 'dot-live' : 'dot-live dot-offline';
  }

  // ==== STAGE INIT ====
  function loadStage(idxNum, keepPlaying) {
    stageIdx = clamp(idxNum, 0, STAGES.length - 1);
    const st = STAGES[stageIdx];
    budget = st.startBudget;
    upgradeLevel = 1;
    timeLeft = st.duration;
    elapsed = 0;
    simAccum = 0;
    bomberCooldown = 0;
    windShiftTriggered = false;
    windShiftAlertTimer = 0;
    cellsExtinguished = 0;
    selectedUnit = null;
    bombers = [];
    emberAlerts = [];
    particles = [];
    activeDozerVisual = null;

    // Reset grid
    for (let i = 0; i < CELL_COUNT; i++) {
      fuel[i] = baseFuelForType(terrainType[i]);
      fire[i] = 0;
      burn[i] = 0;
      moisture[i] = 0.08;
      retardant[i] = 0;
      firebreak[i] = 0;
    }

    // Towns
    towns = TOWN_DEFS.map(t => ({
      ...t,
      wx: t.nx * MAP_W,
      wy: t.ny * MAP_H,
      hp: t.maxHp,
      lost: false,
      underThreat: false
    }));

    // Ignitions
    st.ignitions.forEach(ig => {
      const { gx, gy } = worldToGrid(ig.nx * MAP_W, ig.ny * MAP_H);
      for (let dy = -ig.r; dy <= ig.r; dy++) {
        for (let dx = -ig.r; dx <= ig.r; dx++) {
          const x = gx + dx, y = gy + dy;
          if (x >= 0 && x < GW && y >= 0 && y < GH && isLandCell(x, y)) {
            if (Math.hypot(dx, dy) <= ig.r + 0.35) {
              fire[idx(x, y)] = 0.65 + Math.random() * 0.3;
            }
          }
        }
      }
    });

    // Starting units
    units = [];
    st.startUnits.forEach(su => {
      const u = createUnit(su.type, su.nx * MAP_W, su.ny * MAP_H);
      if (u) units.push(u);
    });

    // Weather preset if not live
    if (weather.source !== 'live') {
      applyPresetWeather(st.windPresetIdx);
    } else if (weather.liveCache) {
      applyLiveCache(weather.liveCache);
    }

    // Camera director target (responsive for desktop & portrait mobile)
    cam.tx = st.cam.nx;
    cam.ty = st.cam.ny;
    cam.tzoom = getStageZoom(st);
    clampCamTarget();

    // Seed wind particles
    windParticles = [];
    for (let i = 0; i < 40; i++) {
      windParticles.push({
        x: Math.random() * MAP_W, y: Math.random() * MAP_H,
        len: 18 + Math.random() * 20, alpha: 0.14 + Math.random() * 0.2
      });
    }

    // UI sync
    stageLabel.textContent = st.short;
    updateStageListUI();
    updateHUD();
    if (keepPlaying) {
      mode = 'playing';
      overlay.classList.add('hidden');
      pauseBtn.textContent = 'Pause';
      showToast(`${st.name} — ${st.desc}`, 3.8);
    }
  }

  function createUnit(type, wx, wy) {
    const { gx, gy } = worldToGrid(wx, wy);
    if (type !== 'drone' && !isLandCell(gx, gy)) return null;
    const isTanker = type === 'tanker';
    return {
      id: Math.random().toString(36).slice(2),
      type,
      x: wx, y: wy,
      tx: wx, ty: wy,
      facing: 1, // 1 right, -1 left (with hysteresis)
      sprayAngle: 0,
      spraying: false,
      speed: isTanker ? 58 : type === 'volunteer' ? 28 : 42,
      range: isTanker ? 54 : type === 'volunteer' ? 38 : type === 'drone' ? 96 : 24,
      power: isTanker ? 0.58 : type === 'volunteer' ? 0.34 : 0,
      boosted: false,
      bobPhase: Math.random() * Math.PI * 2
    };
  }

  // ==== FIRE SIMULATION (5 Hz fixed step) ====
  function stepFireSimulation(dt) {
    const st = STAGES[stageIdx];
    timeLeft -= dt;
    elapsed += dt;

    if (bomberCooldown > 0) bomberCooldown = Math.max(0, bomberCooldown - dt);

    // Mid-wave wind shift warning (lead beat!)
    if (!windShiftTriggered && st.windShiftAt < 900) {
      const timeToShift = st.windShiftAt - elapsed;
      if (timeToShift <= 5 && timeToShift > 0 && windShiftAlertTimer <= 0) {
        windShiftAlertTimer = 5.5;
        showToast(`WIND SHIFT INCOMING — turning ${degToCompass(st.shiftWindDeg)}`, 4.0);
        playWindAlert();
      }
      if (elapsed >= st.windShiftAt) {
        windShiftTriggered = true;
        weather.targetWindFromDeg = st.shiftWindDeg;
        weather.speedKmh = Math.min(54, weather.speedKmh + 12);
        weather.gustsKmh = Math.min(72, weather.gustsKmh + 14);
        showToast(`WIND REVERSED to ${degToCompass(st.shiftWindDeg)} — ${weather.speedKmh} km/h`, 3.6);
        playWindAlert();
      }
    }
    if (windShiftAlertTimer > 0) windShiftAlertTimer -= dt;
    weather.windFromDeg = lerpAngle(weather.windFromDeg, weather.targetWindFromDeg, dt * 0.65);

    // Fire weather danger factor (high temp + low RH = fierce spread)
    const tempFactor = clamp((weather.tempC - 14) / 28, 0.25, 1.35);
    const dryFactor = clamp((100 - weather.rh) / 85, 0.2, 1.25);
    const rainOn = weather.precipMm > 0.15;
    const danger = tempFactor * dryFactor * (rainOn ? 0.45 : 1.0);

    // Wind blow vector (toward downwind direction)
    const blowRad = ((weather.windFromDeg + 180) * Math.PI) / 180;
    const wdx = Math.sin(blowRad);
    const wdy = -Math.cos(blowRad);
    const windStrength = clamp(weather.speedKmh / 35, 0.2, 1.65);

    const newFire = new Float32Array(fire);
    let activeBurning = 0;

    // 1. Update moisture & retardant, natural burn & spread
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = idx(gx, gy);
        if (terrainType[i] === 0 || firebreak[i]) {
          newFire[i] = 0;
          continue;
        }
        if (rainOn) {
          moisture[i] = Math.min(1, moisture[i] + 0.032 * dt * (1 + weather.precipMm * 0.4));
        } else {
          moisture[i] = Math.max(0.04, moisture[i] - 0.008 * dt * danger);
        }
        if (retardant[i] > 0) retardant[i] = Math.max(0, retardant[i] - 0.004 * dt);

        const fi = fire[i];
        if (fi <= 0.01) continue;
        activeBurning++;

        // Burn fuel down slowly
        const fBurnRate = 0.028 * (0.6 + danger * 0.45);
        fuel[i] = Math.max(0, fuel[i] - fBurnRate * dt);
        burn[i] = Math.min(1, burn[i] + fBurnRate * 1.4 * dt);

        // Damp/retardant/rain extinguishes fire
        const suppress = (moisture[i] > 0.52 ? 0.22 * moisture[i] : 0) + (retardant[i] > 0.1 ? 0.55 * retardant[i] : 0);
        if (fuel[i] <= 0.02) {
          newFire[i] = Math.max(0, fi - 0.35 * dt);
        } else {
          newFire[i] = clamp(fi + (0.14 * danger - suppress) * dt, 0, 1);
        }

        // Spread to 8 neighbors
        if (fi > 0.22 && fuel[i] > 0.08) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = gx + dx, ny = gy + dy;
              if (nx < 0 || nx >= GW || ny < 0 || ny >= GH) continue;
              const ni = idx(nx, ny);
              if (terrainType[ni] === 0 || firebreak[ni] || fuel[ni] <= 0.06 || fire[ni] > 0.35) continue;

              const dist = Math.hypot(dx, dy);
              const align = (dx * wdx + dy * wdy) / dist; // -1..1
              const windBias = 1 + align * windStrength * 0.95;
              const slope = elev[ni] - elev[i];
              const slopeBias = 1 + clamp(slope * 3.5, -0.3, 1.1);
              const moistResist = 1 - clamp(moisture[ni] * 0.85, 0, 0.88);
              const retResist = retardant[ni] > 0.08 ? 0.14 : 1;

              const pSpread = 0.20 * danger * windBias * slopeBias * fuel[ni] * moistResist * retResist * (dt / 0.2);
              if (Math.random() < clamp(pSpread * 0.22, 0, 0.65)) {
                newFire[ni] = Math.max(newFire[ni], 0.32 + Math.random() * 0.18);
              }
            }
          }

          // Ember spotting during strong gusts in bushland
          if (terrainType[i] === 3 && weather.gustsKmh > 32 && Math.random() < 0.0022 * windStrength * danger) {
            const hop = 3 + Math.floor(Math.random() * (weather.gustsKmh / 10));
            const ex = gx + Math.round(wdx * hop + (Math.random() - 0.5) * 2);
            const ey = gy + Math.round(wdy * hop + (Math.random() - 0.5) * 2);
            if (ex >= 0 && ex < GW && ey >= 0 && ey < GH && isLandCell(ex, ey) && !firebreak[idx(ex, ey)] && fire[idx(ex, ey)] < 0.1) {
              // Lead-beat alert before ignition!
              emberAlerts.push({
                sx: (gx + 0.5) / GW * MAP_W, sy: (gy + 0.5) / GH * MAP_H,
                tx: (ex + 0.5) / GW * MAP_W, ty: (ey + 0.5) / GH * MAP_H,
                gx: ex, gy: ey,
                timer: 2.2, maxTimer: 2.2,
                spottedByDrone: units.some(u => u.type === 'drone' && Math.hypot(u.x - (ex + 0.5) / GW * MAP_W, u.y - (ey + 0.5) / GH * MAP_H) < u.range * 1.6)
              });
            }
          }
        }
      }
    }

    fire.set(newFire);

    // 2. Resolve ember spotting alerts (Three-beat rhythm: Warning -> Land -> Ignites!)
    for (let k = emberAlerts.length - 1; k >= 0; k--) {
      const ea = emberAlerts[k];
      ea.timer -= dt;
      if (ea.timer <= 0) {
        const ti = idx(ea.gx, ea.gy);
        if (isLandCell(ea.gx, ea.gy) && !firebreak[ti] && moisture[ti] < 0.65 && retardant[ti] < 0.15) {
          fire[ti] = Math.max(fire[ti], 0.48);
        }
        emberAlerts.splice(k, 1);
      }
    }

    // 3. Unit boosting from drones + automated firefighting suppression
    const effRangeMult = 1 + (upgradeLevel - 1) * 0.18;
    const effPowMult = 1 + (upgradeLevel - 1) * 0.25;
    let anySpraying = false;

    for (const u of units) {
      u.boosted = false;
      if (u.type !== 'drone') {
        for (const d of units) {
          if (d.type === 'drone' && Math.hypot(d.x - u.x, d.y - u.y) <= d.range) {
            u.boosted = true;
            break;
          }
        }
      }
      if (u.type === 'drone') continue;

      const rPx = u.range * effRangeMult;
      const pow = u.power * effPowMult * (u.boosted ? 1.3 : 1.0);
      let bestDist = Infinity, bestX = u.x, bestY = u.y;
      let hitAny = false;

      const minG = worldToGrid(u.x - rPx, u.y - rPx);
      const maxG = worldToGrid(u.x + rPx, u.y + rPx);
      for (let gy = minG.gy; gy <= maxG.gy; gy++) {
        for (let gx = minG.gx; gx <= maxG.gx; gx++) {
          const i = idx(gx, gy);
          const cx = (gx + 0.5) / GW * MAP_W;
          const cy = (gy + 0.5) / GH * MAP_H;
          const dist = Math.hypot(cx - u.x, cy - u.y);
          if (dist > rPx) continue;
          if (fire[i] > 0.04) {
            hitAny = true;
            const prev = fire[i];
            fire[i] = Math.max(0, fire[i] - pow * dt * (1.2 - 0.5 * (dist / rPx)));
            moisture[i] = Math.min(1, moisture[i] + 0.35 * dt);
            if (prev > 0.08 && fire[i] <= 0.04) {
              cellsExtinguished++;
              budget += 4;
            }
            if (dist < bestDist) { bestDist = dist; bestX = cx; bestY = cy; }
          } else {
            // Mild preventive dampening
            moisture[i] = Math.min(0.45, moisture[i] + 0.04 * dt);
          }
        }
      }
      u.spraying = hitAny;
      if (hitAny) {
        anySpraying = true;
        u.sprayAngle = Math.atan2(bestY - u.y, bestX - u.x);
        const dx = bestX - u.x;
        if (Math.abs(dx) > 8) u.facing = dx >= 0 ? 1 : -1;
        // Emit water mist particle
        if (particles.length < MAX_PARTICLES && Math.random() < 0.7) {
          particles.push({
            kind: 'water', x: u.x, y: u.y - 8,
            vx: Math.cos(u.sprayAngle) * (75 + Math.random() * 40),
            vy: Math.sin(u.sprayAngle) * (75 + Math.random() * 40) - 8,
            life: 0.45, maxLife: 0.45, size: 3.5 + Math.random() * 3
          });
        }
      }
    }

    // Also let water spray extinguish airborne ember alerts near units
    for (let k = emberAlerts.length - 1; k >= 0; k--) {
      const ea = emberAlerts[k];
      if (units.some(u => u.type !== 'drone' && Math.hypot(u.x - ea.tx, u.y - ea.ty) < u.range * effRangeMult * 0.8)) {
        emberAlerts.splice(k, 1);
        budget += 6;
      }
    }

    // 4. Town damage & steady response income
    let lostCount = 0;
    let adelaideLost = false;
    for (const t of towns) {
      if (t.lost) {
        lostCount++;
        if (t.key) adelaideLost = true;
        continue;
      }
      const { gx, gy } = worldToGrid(t.wx, t.wy);
      let threat = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = gx + dx, y = gy + dy;
          if (x < 0 || x >= GW || y < 0 || y >= GH) continue;
          const fi = fire[idx(x, y)];
          if (fi > 0.15) threat += fi;
        }
      }
      t.underThreat = threat > 0.25;
      if (t.underThreat) {
        t.hp = Math.max(0, t.hp - threat * 2.2 * dt);
        if (t.hp <= 0) {
          t.lost = true;
          lostCount++;
          if (t.key) adelaideLost = true;
          showToast(`${t.name} has been overrun!`, 3.6);
          playWindAlert();
        }
      }
    }

    // Passive response funding
    budget += 3.5 * dt;

    // Audio modulation
    if (audioCtx && !muted) {
      if (crackleGain) crackleGain.gain.setTargetAtTime(clamp(activeBurning / 160, 0, 0.16), audioCtx.currentTime, 0.2);
      if (hoseGain) hoseGain.gain.setTargetAtTime(anySpraying ? 0.045 : 0, audioCtx.currentTime, 0.12);
    }

    // 5. Win / Loss check
    if (adelaideLost || lostCount >= 3) {
      finishGame('defeat', adelaideLost ? 'Adelaide fell to the firefront.' : 'Three key towns were overrun.');
    } else if (timeLeft <= 0 || activeBurning === 0) {
      const reason = activeBurning === 0 ? 'All active firefronts extinguished!' : 'Containment window survived!';
      finishGame('victory', reason);
    }
  }

  function finishGame(outcome, reason) {
    mode = outcome;
    if (crackleGain && audioCtx) crackleGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.15);
    if (hoseGain && audioCtx) hoseGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.15);

    const safeTowns = towns.filter(t => !t.lost).length;
    ovEyebrow.textContent = outcome === 'victory' ? `Stage ${stageIdx + 1} Contained` : 'Line Breached';
    ovTitle.innerHTML = outcome === 'victory' ? 'FIRE <span>CONTAINED</span>' : 'LINE <span>LOST</span>';
    ovSub.textContent = reason;
    ovStats.style.display = 'flex';
    ovStats.innerHTML = `
      <div class="ov-stat"><strong>${safeTowns} / ${towns.length}</strong><span>Towns Safe</span></div>
      <div class="ov-stat"><strong>${cellsExtinguished}</strong><span>Cells Cleared</span></div>
      <div class="ov-stat"><strong>$${Math.floor(budget)}</strong><span>Budget Left</span></div>
    `;
    ovSprites.style.display = 'flex';
    ovPrompt.textContent = outcome === 'victory' && stageIdx < STAGES.length - 1
      ? 'Click or Tap for Next Stage'
      : 'Click or Tap to Redeploy';
    overlay.classList.remove('hidden');
  }

  // ==== AIR SUPPORT: WATER BOMBER ====
  function launchBomber(tx, ty) {
    if (bomberCooldown > 0 || budget < COSTS.bomber) return;
    budget -= COSTS.bomber;
    bomberCooldown = BOMBER_COOLDOWN;
    playBomberFlyby();
    // Curve from ocean/west side across target
    const fromLeft = tx > MAP_W * 0.32;
    const sx = fromLeft ? tx - 380 : tx + 380;
    const sy = ty + (Math.random() - 0.5) * 90;
    const ex = fromLeft ? tx + 380 : tx - 380;
    const ey = ty - (sy - ty) * 0.5;
    bombers.push({
      sx, sy, tx, ty, ex, ey,
      t: 0, dur: 2.8, dropped: false, facing: fromLeft ? 1 : -1
    });
    showToast('Water bomber inbound!', 1.8);
  }

  function updateBombersAndParticles(dt) {
    // Move units smoothly toward target
    for (const u of units) {
      u.bobPhase += dt * (u.type === 'drone' ? 4.8 : 2.6);
      const dx = u.tx - u.x, dy = u.ty - u.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 2) {
        const step = Math.min(dist, u.speed * dt);
        const nx = u.x + (dx / dist) * step;
        const ny = u.y + (dy / dist) * step;
        const { gx, gy } = worldToGrid(nx, ny);
        if (u.type === 'drone' || isLandCell(gx, gy)) {
          u.x = nx; u.y = ny;
        } else {
          u.tx = u.x; u.ty = u.y;
        }
        if (Math.abs(dx) > 6) u.facing = dx > 0 ? 1 : -1;
      }
    }

    // Bombers
    for (let i = bombers.length - 1; i >= 0; i--) {
      const b = bombers[i];
      b.t += dt / b.dur;
      const u = clamp(b.t, 0, 1);
      // Quadratic bezier passing near target at u=0.5
      const x = (1 - u) * (1 - u) * b.sx + 2 * (1 - u) * u * b.tx + u * u * b.ex;
      const y = (1 - u) * (1 - u) * b.sy + 2 * (1 - u) * u * b.ty + u * u * b.ey;
      b.x = x; b.y = y;

      if (u >= 0.40 && u <= 0.62) {
        // Apply retardant & extinguish strip
        const { gx, gy } = worldToGrid(x, y);
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const cx = gx + dx, cy = gy + dy;
            if (cx >= 0 && cx < GW && cy >= 0 && cy < GH && Math.hypot(dx, dy) <= 2.2) {
              const ci = idx(cx, cy);
              if (fire[ci] > 0.08) { cellsExtinguished++; budget += 3; }
              fire[ci] = Math.max(0, fire[ci] - 0.65);
              retardant[ci] = Math.min(1, retardant[ci] + 0.85);
              moisture[ci] = Math.min(1, moisture[ci] + 0.7);
            }
          }
        }
        if (particles.length < MAX_PARTICLES) {
          particles.push({
            kind: 'retardant', x: x + (Math.random() - 0.5) * 18, y: y + (Math.random() - 0.5) * 12,
            vx: (Math.random() - 0.5) * 20, vy: 18 + Math.random() * 14,
            life: 0.75, maxLife: 0.75, size: 10 + Math.random() * 8
          });
        }
      }
      if (b.t >= 1) bombers.splice(i, 1);
    }

    // Active dozer fade
    if (activeDozerVisual) {
      activeDozerVisual.life -= dt;
      if (activeDozerVisual.life <= 0) activeDozerVisual = null;
    }

    // Ambient smoke/sparks from burning cells
    if (particles.length < MAX_PARTICLES) {
      for (let s = 0; s < 5; s++) {
        const gi = Math.floor(Math.random() * CELL_COUNT);
        if (fire[gi] > 0.35) {
          const gx = gi % GW, gy = Math.floor(gi / GW);
          const wx = (gx + 0.5) / GW * MAP_W;
          const wy = (gy + 0.5) / GH * MAP_H;
          const blowRad = ((weather.windFromDeg + 180) * Math.PI) / 180;
          const wvx = Math.sin(blowRad) * (18 + weather.speedKmh * 0.5);
          const wvy = -Math.cos(blowRad) * (18 + weather.speedKmh * 0.5);
          particles.push({
            kind: Math.random() > 0.32 ? 'smoke' : 'spark',
            x: wx, y: wy,
            vx: wvx + (Math.random() - 0.5) * 10,
            vy: wvy - 18 - Math.random() * 14,
            life: 1.0 + Math.random() * 0.8,
            maxLife: 1.8,
            size: Math.random() > 0.32 ? 8 + Math.random() * 10 : 2.5
          });
        }
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') p.size += 5 * dt;
    }

    // Update wind streaks
    const blowRad = ((weather.windFromDeg + 180) * Math.PI) / 180;
    const wvx = Math.sin(blowRad) * (25 + weather.speedKmh * 1.4);
    const wvy = -Math.cos(blowRad) * (25 + weather.speedKmh * 1.4);
    for (const wp of windParticles) {
      wp.x = (wp.x + wvx * dt + MAP_W) % MAP_W;
      wp.y = (wp.y + wvy * dt + MAP_H) % MAP_H;
    }
  }

  // ==== 8-LAYER DECOUPLED RENDERER ====
  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#121c20';
    ctx.fillRect(0, 0, viewW, viewH);

    // Smooth camera lerp
    cam.nx = lerp(cam.nx, cam.tx, 0.08);
    cam.ny = lerp(cam.ny, cam.ty, 0.08);
    cam.zoom = lerp(cam.zoom, cam.tzoom, 0.08);

    const tr = getRenderTransform();
    ctx.save();
    ctx.translate(tr.ox, tr.oy);
    ctx.scale(tr.scale, tr.scale);

    const cw = MAP_W / GW;
    const ch = MAP_H / GH;

    // LAYER 1: Base terrain map
    if (images.map.complete && images.map.naturalWidth > 0) {
      ctx.drawImage(images.map, 0, 0, MAP_W, MAP_H);
    } else {
      ctx.fillStyle = '#5c7246';
      ctx.fillRect(0, 0, MAP_W, MAP_H);
    }

    // LAYER 2: Fuel/risk, burn scars, moisture, firebreaks & retardant overlay
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = idx(gx, gy);
        const x = gx * cw, y = gy * ch;
        if (layers.fuel && terrainType[i] === 3 && burn[i] < 0.1) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.06)';
          ctx.fillRect(x, y, cw + 0.4, ch + 0.4);
        }
        if (layers.scars && burn[i] > 0.06) {
          ctx.fillStyle = `rgba(28, 22, 18, ${clamp(burn[i] * 0.62, 0, 0.62)})`;
          ctx.fillRect(x, y, cw + 0.4, ch + 0.4);
        }
        if (layers.scars && moisture[i] > 0.25 && terrainType[i] !== 0) {
          ctx.fillStyle = `rgba(56, 189, 248, ${clamp((moisture[i] - 0.22) * 0.34, 0, 0.28)})`;
          ctx.fillRect(x, y, cw + 0.4, ch + 0.4);
        }
        if (firebreak[i]) {
          ctx.fillStyle = 'rgba(196, 162, 112, 0.88)';
          ctx.fillRect(x, y, cw + 0.4, ch + 0.4);
          ctx.strokeStyle = 'rgba(102, 74, 42, 0.55)';
          ctx.lineWidth = 0.6;
          ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
        }
        if (retardant[i] > 0.08) {
          ctx.fillStyle = `rgba(220, 56, 72, ${clamp(retardant[i] * 0.52, 0, 0.48)})`;
          ctx.fillRect(x, y, cw + 0.4, ch + 0.4);
        }
      }
    }

    // LAYER 3: Organic radial-glow bushfire flames & soft ember cores
    const pulse = 0.88 + 0.12 * Math.sin(elapsed * 8.5);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const fi = fire[idx(gx, gy)];
        if (fi <= 0.04) continue;
        const cx = (gx + 0.5) * cw;
        const cy = (gy + 0.5) * ch;
        const rOuter = cw * (0.88 + fi * 0.32) * pulse;
        const g = ctx.createRadialGradient(cx, cy, cw * 0.08, cx, cy, rOuter);
        g.addColorStop(0, `rgba(255, 224, 102, ${clamp(fi * 0.92, 0.2, 0.95)})`);
        g.addColorStop(0.42, `rgba(249, 115, 22, ${clamp(fi * 0.78, 0.15, 0.82)})`);
        g.addColorStop(0.75, `rgba(220, 38, 38, ${clamp(fi * 0.42, 0.08, 0.45)})`);
        g.addColorStop(1, 'rgba(185, 28, 28, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp animated dashed front-edge contour on cells bordering unburned land
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.9)';
    ctx.lineWidth = 1.4 / Math.sqrt(cam.zoom);
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -elapsed * 18;
    ctx.beginPath();
    for (let gy = 1; gy < GH - 1; gy++) {
      for (let gx = 1; gx < GW - 1; gx++) {
        if (fire[idx(gx, gy)] > 0.22) {
          const x = gx * cw, y = gy * ch;
          if (fire[idx(gx + 1, gy)] <= 0.12) { ctx.moveTo(x + cw, y); ctx.lineTo(x + cw, y + ch); }
          if (fire[idx(gx - 1, gy)] <= 0.12) { ctx.moveTo(x, y); ctx.lineTo(x, y + ch); }
          if (fire[idx(gx, gy + 1)] <= 0.12) { ctx.moveTo(x, y + ch); ctx.lineTo(x + cw, y + ch); }
          if (fire[idx(gx, gy - 1)] <= 0.12) { ctx.moveTo(x, y); ctx.lineTo(x + cw, y); }
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // LAYER 4: Wind flow streaks & ember spotting warning arcs
    if (layers.wind) {
      const blowRad = ((weather.windFromDeg + 180) * Math.PI) / 180;
      const dx = Math.sin(blowRad), dy = -Math.cos(blowRad);
      ctx.save();
      ctx.strokeStyle = 'rgba(230, 248, 255, 0.28)';
      ctx.lineWidth = 1.2 / Math.sqrt(cam.zoom);
      ctx.beginPath();
      for (const wp of windParticles) {
        ctx.moveTo(wp.x, wp.y);
        ctx.lineTo(wp.x + dx * wp.len, wp.y + dy * wp.len);
      }
      ctx.stroke();
      ctx.restore();

      // Ember landing zone alerts
      for (const ea of emberAlerts) {
        const prog = 1 - ea.timer / ea.maxTimer;
        ctx.save();
        ctx.strokeStyle = ea.spottedByDrone ? 'rgba(56, 189, 248, 0.9)' : 'rgba(251, 146, 60, 0.85)';
        ctx.lineWidth = 1.5 / Math.sqrt(cam.zoom);
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(ea.sx, ea.sy);
        ctx.quadraticCurveTo((ea.sx + ea.tx) * 0.5, Math.min(ea.sy, ea.ty) - 26, ea.tx, ea.ty);
        ctx.stroke();
        ctx.setLineDash([]);
        // Pulsing landing ring
        ctx.beginPath();
        ctx.arc(ea.tx, ea.ty, 7 + (1 - prog) * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Placement preview cursor (when playing)
    if (mode === 'playing' && pointerWorld.inside) {
      const inv = 1 / Math.sqrt(cam.zoom);
      const { gx, gy } = worldToGrid(pointerWorld.x, pointerWorld.y);
      const valid = activeTool === 'bomber' || activeTool === 'drone' || isLandCell(gx, gy);
      const prevR = activeTool === 'tanker' ? 54 : activeTool === 'volunteer' ? 38 : activeTool === 'drone' ? 96 : activeTool === 'bomber' ? 36 : 12;
      ctx.save();
      ctx.strokeStyle = valid ? 'rgba(255,255,255,0.55)' : 'rgba(239,68,68,0.85)';
      ctx.fillStyle = valid ? 'rgba(56,189,248,0.08)' : 'rgba(239,68,68,0.16)';
      ctx.lineWidth = 1.3 * inv;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(pointerWorld.x, pointerWorld.y, prevR * (activeTool === 'tanker' || activeTool === 'volunteer' ? (1 + (upgradeLevel - 1) * 0.18) : 1), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // LAYER 5: Ground & aerial drop shadows
    const spriteScale = 1 / Math.pow(cam.zoom, 0.55);
    const drawUnits = units.slice().sort((a, b) => a.y - b.y);
    for (const u of drawUnits) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      if (u.type === 'drone') {
        ctx.ellipse(u.x, u.y + 14 * spriteScale, 10 * spriteScale, 4.5 * spriteScale, 0, 0, Math.PI * 2);
      } else {
        ctx.ellipse(u.x, u.y + 2 * spriteScale, 16 * spriteScale, 6 * spriteScale, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    if (activeDozerVisual) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(activeDozerVisual.x, activeDozerVisual.y + 2 * spriteScale, 16 * spriteScale, 6 * spriteScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // LAYER 6: Unit sprites (bottom-Y sorted; bomber & drone always on top!)
    const groundUnits = drawUnits.filter(u => u.type !== 'drone');
    const airUnits = drawUnits.filter(u => u.type === 'drone');

    for (const u of groundUnits) {
      drawUnitSprite(u, spriteScale);
    }
    if (activeDozerVisual) {
      const im = images.dozer;
      if (im.complete && im.naturalWidth > 0) {
        const w = 38 * spriteScale;
        const h = w * (im.naturalHeight / im.naturalWidth);
        ctx.save();
        ctx.translate(activeDozerVisual.x, activeDozerVisual.y);
        ctx.scale(activeDozerVisual.facing, 1);
        ctx.drawImage(im, -w * 0.5, -h + 3 * spriteScale, w, h);
        ctx.restore();
      }
    }
    for (const u of airUnits) {
      drawUnitSprite(u, spriteScale);
    }

    // Water Bombers on absolute top
    for (const b of bombers) {
      const im = images.bomber;
      if (im.complete && im.naturalWidth > 0) {
        const w = 68 * spriteScale;
        const h = w * (im.naturalHeight / im.naturalWidth);
        // Shadow offset
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(b.x + 12, b.y + 26, 26 * spriteScale, 10 * spriteScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(b.facing, 1);
        ctx.drawImage(im, -w * 0.5, -h * 0.5, w, h);
        ctx.restore();
      }
    }

    // LAYER 7: Particles (smoke, sparks, water mist, retardant, rain curtain)
    for (const p of particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(34, 38, 42, ${a * 0.42})`;
      } else if (p.kind === 'spark') {
        ctx.fillStyle = `rgba(255, 204, 70, ${a})`;
      } else if (p.kind === 'water') {
        ctx.fillStyle = `rgba(125, 211, 252, ${a * 0.72})`;
      } else {
        ctx.fillStyle = `rgba(239, 68, 68, ${a * 0.58})`;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Light rain curtain when live/preset precipitation active
    if (weather.precipMm > 0.15) {
      ctx.save();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.lineWidth = 1.0;
      const rx = (elapsed * 320) % MAP_W;
      ctx.beginPath();
      for (let i = 0; i < 48; i++) {
        const x = (i * 29 + rx * 0.5) % MAP_W;
        const y = ((i * 73 + elapsed * 460) % MAP_H);
        ctx.moveTo(x, y);
        ctx.lineTo(x - 6, y + 18);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // LAYER 8: Crisp screen-space town beacons & anti-clip English nameplates (never oversized or cut off!)
    if (layers.labels && mode !== 'title') {
      const fontSize = viewW < 640 ? 10.5 : 11.5;
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
      for (const t of towns) {
        const sx = t.wx * tr.scale + tr.ox;
        const sy = t.wy * tr.scale + tr.oy;
        if (sx < -40 || sx > viewW + 40 || sy < -30 || sy > viewH + 30) continue;

        ctx.save();
        const pinColor = t.lost ? '#6b7280' : t.underThreat ? '#ef4444' : '#f8fafc';
        ctx.fillStyle = pinColor;
        ctx.strokeStyle = 'rgba(10,14,16,0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const tw = ctx.measureText(t.name).width;
        const padX = 6;
        const boxW = tw + padX * 2;
        const boxH = fontSize + 10;
        const offset = 9;
        let bx = t.align === 'right' ? (sx - offset - boxW) : (sx + offset);
        // Flip side automatically if it would clip off viewport edge
        if (bx + boxW > viewW - 8) bx = sx - offset - boxW;
        if (bx < 8) bx = sx + offset;
        bx = clamp(bx, 6, viewW - boxW - 6);
        const by = clamp(sy - boxH * 0.5, 6, viewH - boxH - 6);

        ctx.fillStyle = t.lost ? 'rgba(30,30,34,0.84)' : t.underThreat ? 'rgba(127,29,29,0.9)' : 'rgba(14,20,22,0.84)';
        ctx.strokeStyle = t.underThreat && !t.lost ? 'rgba(248,113,113,0.92)' : 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        roundRect(ctx, bx, by, boxW, boxH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = t.lost ? '#9ca3af' : '#f8fafc';
        ctx.textBaseline = 'top';
        ctx.fillText(t.name, bx + padX, by + 2.5);

        const barW = boxW - padX * 2;
        const barH = 2.5;
        const barY = by + boxH - barH - 2.5;
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(bx + padX, barY, barW, barH);
        const hpFrac = t.hp / t.maxHp;
        ctx.fillStyle = hpFrac > 0.55 ? '#22c55e' : hpFrac > 0.25 ? '#f59e0b' : '#ef4444';
        ctx.fillRect(bx + padX, barY, barW * hpFrac, barH);
        ctx.restore();
      }
    }
  }

  function drawUnitSprite(u, spriteScale) {
    const im = images[u.type];
    if (!im || !im.complete || im.naturalWidth === 0) return;

    // Selection ring
    if (selectedUnit && selectedUnit.id === u.id) {
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.0 * spriteScale;
      ctx.beginPath();
      ctx.ellipse(u.x, u.y + 1 * spriteScale, 20 * spriteScale, 9 * spriteScale, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Range preview
      ctx.strokeStyle = 'rgba(56,189,248,0.45)';
      ctx.lineWidth = 1.2 * spriteScale;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.range * (1 + (upgradeLevel - 1) * 0.18), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Recon drone aura ring
    if (u.type === 'drone') {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
      ctx.lineWidth = 1.2 * spriteScale;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(u.x, u.y, u.range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Spray fan visual
    if (u.spraying && u.type !== 'drone') {
      const rLen = (u.type === 'tanker' ? 42 : 28) * (1 + (upgradeLevel - 1) * 0.18);
      ctx.save();
      ctx.translate(u.x, u.y - 10 * spriteScale);
      ctx.rotate(u.sprayAngle);
      const grad = ctx.createLinearGradient(0, 0, rLen, 0);
      grad.addColorStop(0, 'rgba(186, 230, 253, 0.72)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rLen, -0.32, 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const baseW = u.type === 'tanker' ? 42 : u.type === 'volunteer' ? 23 : u.type === 'drone' ? 32 : 38;
    const w = baseW * spriteScale;
    const h = w * (im.naturalHeight / im.naturalWidth);
    const hoverY = u.type === 'drone' ? -14 * spriteScale + Math.sin(u.bobPhase) * 2.5 * spriteScale : 0;

    ctx.save();
    ctx.translate(u.x, u.y + hoverY);
    ctx.scale(u.facing, 1);
    if (u.type === 'drone') {
      ctx.drawImage(im, -w * 0.5, -h * 0.5, w, h);
    } else {
      ctx.drawImage(im, -w * 0.5, -h + 3 * spriteScale, w, h);
    }
    ctx.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // ==== HUD SYNC ====
  function updateHUD() {
    budgetVal.textContent = '$' + Math.floor(budget);
    const safeTowns = towns.filter(t => !t.lost).length;
    townsVal.textContent = `${safeTowns} / ${towns.length}`;
    waveTimerVal.textContent = formatTime(timeLeft);
    waveLabel.textContent = windShiftAlertTimer > 0 ? 'Shift Alert' : 'Containment';

    toolBtns.forEach(btn => {
      const t = btn.getAttribute('data-tool');
      btn.classList.toggle('active', activeTool === t);
      const cost = COSTS[t] || 0;
      btn.classList.toggle('cant-afford', t !== 'pan' && budget < cost);
      if (t === 'bomber') {
        const cooling = bomberCooldown > 0.1;
        btn.classList.toggle('cooling', cooling);
        bomberCdEl.textContent = Math.ceil(bomberCooldown) + 's';
      }
    });

    const upCost = 140 + (upgradeLevel - 1) * 95;
    upgradeLabel.textContent = upgradeLevel >= 4 ? 'Water MAX' : `Water Lv${upgradeLevel}`;
    upgradeCostEl.textContent = upgradeLevel >= 4 ? 'Ready' : `$${upCost}`;
    upgradeBtn.classList.toggle('upgrade-max', upgradeLevel >= 4);
    upgradeBtn.classList.toggle('cant-afford', upgradeLevel < 4 && budget < upCost);
  }

  function updateStageListUI() {
    stageList.innerHTML = '';
    STAGES.forEach((st, i) => {
      const b = document.createElement('button');
      b.className = 'pop-btn' + (i === stageIdx ? ' selected' : '');
      b.innerHTML = `<span>${st.short}</span><span>${i === stageIdx ? 'Active' : 'Play'}</span>`;
      b.addEventListener('click', () => {
        ensureAudio();
        layersPopover.classList.remove('open');
        loadStage(i, true);
      });
      stageList.appendChild(b);
    });
  }

  // ==== POINTER INTERACTION ====
  function carveFirebreakAt(wx, wy) {
    const { gx, gy } = worldToGrid(wx, wy);
    const i = idx(gx, gy);
    if (!isLandCell(gx, gy) || firebreak[i] || i === lastDozerCell) return;
    if (budget < COSTS.dozer) {
      if (lastDozerCell !== -2) showToast('Not enough budget for firebreak', 1.4);
      lastDozerCell = -2;
      return;
    }
    const prevX = lastDozerCell >= 0 ? ((lastDozerCell % GW) + 0.5) / GW * MAP_W : wx - 1;
    firebreak[i] = 1;
    fuel[i] = 0;
    fire[i] = 0;
    budget -= COSTS.dozer;
    lastDozerCell = i;
    activeDozerVisual = { x: (gx + 0.5) / GW * MAP_W, y: (gy + 0.5) / GH * MAP_H, facing: wx >= prevX ? 1 : -1, life: 1.6 };
    playDozerSound();
  }

  const activePointers = new Map();
  let isPanning = false;
  let panLast = { x: 0, y: 0 };
  let lastPinchDist = 0;

  function zoomAtScreen(factor, sx, sy) {
    const before = screenToWorld(sx, sy);
    cam.tzoom = clamp(cam.tzoom * factor, getMinZoom(), 4.2);
    cam.zoom = cam.tzoom;
    const tr = getRenderTransform();
    const afterX = (sx - tr.ox) / tr.scale;
    const afterY = (sy - tr.oy) / tr.scale;
    cam.tx -= (afterX - before.x) / MAP_W;
    cam.ty -= (afterY - before.y) / MAP_H;
    clampCamTarget();
    cam.nx = cam.tx;
    cam.ny = cam.ty;
  }

  function handleCanvasDown(e) {
    ensureAudio();
    if (layersPopover.classList.contains('open')) {
      layersPopover.classList.remove('open');
    }
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch start -> cancel dozer, enter pinch/pan mode
    if (activePointers.size === 2) {
      isDraggingDozer = false;
      isPanning = false;
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      panLast = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
      return;
    }

    if (mode !== 'playing') return;

    // Pan tool OR middle/right mouse button drag
    if (activeTool === 'pan' || e.button === 1 || e.button === 2) {
      isPanning = true;
      panLast = { x: e.clientX, y: e.clientY };
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const wp = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    pointerWorld = { x: wp.x, y: wp.y, inside: true };

    if (activeTool === 'dozer') {
      isDraggingDozer = true;
      lastDozerCell = -1;
      carveFirebreakAt(wp.x, wp.y);
      return;
    }

    if (activeTool === 'bomber') {
      if (bomberCooldown > 0) {
        showToast(`Water bomber refueling (${Math.ceil(bomberCooldown)}s)`, 1.5);
        return;
      }
      if (budget < COSTS.bomber) {
        showToast('Insufficient budget for Water Bomber', 1.5);
        return;
      }
      launchBomber(wp.x, wp.y);
      return;
    }

    // Check if clicking an existing ground/drone unit to select for redeployment
    const hitUnit = units.find(u => Math.hypot(u.x - wp.x, u.y - wp.y) < 22);
    if (hitUnit) {
      selectedUnit = (selectedUnit && selectedUnit.id === hitUnit.id) ? null : hitUnit;
      playPlaceSound();
      if (selectedUnit) showToast('Click land to redeploy selected unit', 1.8);
      return;
    }

    // Redeploy selected unit
    if (selectedUnit) {
      const { gx, gy } = worldToGrid(wp.x, wp.y);
      if (selectedUnit.type !== 'drone' && !isLandCell(gx, gy)) {
        showToast('Ground units cannot enter water!', 1.5);
        return;
      }
      selectedUnit.tx = wp.x;
      selectedUnit.ty = wp.y;
      playPlaceSound();
      selectedUnit = null;
      return;
    }

    // Place new unit
    const cost = COSTS[activeTool];
    if (budget < cost) {
      showToast(`Need $${cost} to deploy ${activeTool}`, 1.5);
      return;
    }
    const created = createUnit(activeTool, wp.x, wp.y);
    if (!created) {
      showToast('Place ground units on land!', 1.5);
      return;
    }
    units.push(created);
    budget -= cost;
    playPlaceSound();
  }

  function handleCanvasMove(e) {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch-zoom + pan
    if (activePointers.size >= 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const tr = getRenderTransform();
      cam.tx -= (midX - panLast.x) / (MAP_W * tr.scale);
      cam.ty -= (midY - panLast.y) / (MAP_H * tr.scale);
      if (lastPinchDist > 8) {
        const factor = clamp(dist / lastPinchDist, 0.85, 1.18);
        const rect = canvas.getBoundingClientRect();
        zoomAtScreen(factor, midX - rect.left, midY - rect.top);
      }
      clampCamTarget();
      cam.nx = cam.tx; cam.ny = cam.ty;
      lastPinchDist = dist;
      panLast = { x: midX, y: midY };
      return;
    }

    if (isPanning) {
      const tr = getRenderTransform();
      cam.tx -= (e.clientX - panLast.x) / (MAP_W * tr.scale);
      cam.ty -= (e.clientY - panLast.y) / (MAP_H * tr.scale);
      clampCamTarget();
      cam.nx = cam.tx; cam.ny = cam.ty;
      panLast = { x: e.clientX, y: e.clientY };
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const wp = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    pointerWorld = { x: wp.x, y: wp.y, inside: true };
    if (isDraggingDozer && mode === 'playing' && activeTool === 'dozer') {
      carveFirebreakAt(wp.x, wp.y);
    }
  }

  function handleCanvasUp(e) {
    if (e && activePointers.has(e.pointerId)) activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = 0;
    isPanning = false;
    isDraggingDozer = false;
    lastDozerCell = -1;
  }

  // ==== EVENT BINDINGS (all DOM refs already declared above) ====
  canvas.addEventListener('pointerdown', handleCanvasDown);
  canvas.addEventListener('pointermove', handleCanvasMove);
  window.addEventListener('pointerup', handleCanvasUp);
  window.addEventListener('pointercancel', handleCanvasUp);
  canvas.addEventListener('pointerleave', () => { pointerWorld.inside = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.16 : 0.86;
    zoomAtScreen(factor, e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  zoomInBtn.addEventListener('click', () => {
    zoomAtScreen(1.28, viewW * 0.5, viewH * 0.5);
  });
  zoomOutBtn.addEventListener('click', () => {
    zoomAtScreen(0.76, viewW * 0.5, viewH * 0.5);
  });
  zoomFitBtn.addEventListener('click', () => {
    cam.tx = 0.5; cam.ty = 0.5; cam.tzoom = getMinZoom();
    clampCamTarget();
  });

  overlay.addEventListener('click', () => {
    ensureAudio();
    if (mode === 'title') {
      loadStage(0, true);
      fetchLiveWeather(false);
    } else if (mode === 'victory') {
      const next = stageIdx < STAGES.length - 1 ? stageIdx + 1 : 0;
      loadStage(next, true);
    } else {
      loadStage(stageIdx, true);
    }
  });

  toolBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      ensureAudio();
      activeTool = btn.getAttribute('data-tool');
      selectedUnit = null;
      updateHUD();
    });
  });

  upgradeBtn.addEventListener('click', () => {
    ensureAudio();
    if (upgradeLevel >= 4) { showToast('Water pressure already at maximum!', 1.5); return; }
    const upCost = 140 + (upgradeLevel - 1) * 95;
    if (budget < upCost) { showToast(`Need $${upCost} to upgrade pressure`, 1.5); return; }
    budget -= upCost;
    upgradeLevel++;
    playPlaceSound();
    showToast(`Water Pressure upgraded to Lv${upgradeLevel}!`, 2.0);
    updateHUD();
  });

  camResetBtn.addEventListener('click', () => {
    const st = STAGES[stageIdx];
    const fullZ = getMinZoom();
    const zoomedOut = Math.abs(cam.tzoom - fullZ) < 0.08;
    if (zoomedOut) {
      cam.tx = st.cam.nx; cam.ty = st.cam.ny; cam.tzoom = getStageZoom(st);
    } else {
      cam.tx = 0.5; cam.ty = 0.5; cam.tzoom = fullZ;
    }
    clampCamTarget();
  });

  stageBtn.addEventListener('click', () => {
    ensureAudio();
    layersPopover.classList.toggle('open');
  });

  layersBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    ensureAudio();
    layersPopover.classList.toggle('open');
  });

  // Close popover on clicking outside
  document.addEventListener('pointerdown', (e) => {
    if (!layersPopover.contains(e.target) && e.target !== layersBtn && e.target !== stageBtn) {
      layersPopover.classList.remove('open');
    }
  });

  chkFuel.addEventListener('change', () => { layers.fuel = chkFuel.checked; });
  chkScars.addEventListener('change', () => { layers.scars = chkScars.checked; });
  chkWind.addEventListener('change', () => { layers.wind = chkWind.checked; });
  chkLabels.addEventListener('change', () => { layers.labels = chkLabels.checked; });

  btnWeatherLive.addEventListener('click', () => { ensureAudio(); fetchLiveWeather(true); });
  btnWeatherPreset.addEventListener('click', () => {
    ensureAudio();
    applyPresetWeather(weather.presetIdx + 1);
    showToast(`Weather preset: ${weather.name}`, 2.2);
  });

  pauseBtn.addEventListener('click', () => {
    ensureAudio();
    if (mode === 'playing') { mode = 'paused'; pauseBtn.textContent = 'Resume'; }
    else if (mode === 'paused') { mode = 'playing'; pauseBtn.textContent = 'Pause'; }
  });

  cleanBtn.addEventListener('click', () => { document.body.classList.add('clean-view'); });
  cleanExitBtn.addEventListener('click', () => { document.body.classList.remove('clean-view'); });

  muteBtn.addEventListener('click', () => {
    ensureAudio();
    muted = !muted;
    muteBtn.textContent = muted ? 'Muted' : 'Sound On';
    if (muted && audioCtx) {
      if (crackleGain) crackleGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
      if (hoseGain) hoseGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
    }
  });

  window.addEventListener('resize', resizeCanvas);

  // ==== MAIN LOOP (clamped dt <= 0.05) ====
  let lastFrame = 0;
  function tick(ts) {
    const rawDt = lastFrame ? (ts - lastFrame) / 1000 : 1 / 60;
    lastFrame = ts;
    const dt = Math.min(rawDt, 0.05);

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) toastEl.classList.remove('show');
    }

    if (mode === 'playing') {
      simAccum += dt;
      while (simAccum >= SIM_STEP) {
        stepFireSimulation(SIM_STEP);
        simAccum -= SIM_STEP;
      }
      updateBombersAndParticles(dt);
      updateHUD();
    } else if (mode === 'title') {
      // Gentle panoramic drift behind frosted overlay
      cam.tx = 0.5 + Math.sin(ts * 0.00018) * 0.03;
      cam.ty = 0.5;
      cam.tzoom = 1.04;
      updateBombersAndParticles(dt);
    }

    render();
    requestAnimationFrame(tick);
  }

  // ==== BOOTSTRAP ====
  resizeCanvas();
  loadStage(0, false);
  // Show full panorama on title overlay
  cam.nx = 0.5; cam.ny = 0.5; cam.zoom = 1.04; cam.tx = 0.5; cam.ty = 0.5; cam.tzoom = 1.04;
  // Opportunistic live weather check on load (falls back silently)
  fetchLiveWeather(false);
  requestAnimationFrame(tick);
})();
