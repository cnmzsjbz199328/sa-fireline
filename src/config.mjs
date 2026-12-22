  // ==== CONSTANTS & DATA ====
export const COSTS = { tanker: 120, volunteer: 60, dozer: 15, bomber: 90, drone: 85 };
export const BOMBER_COOLDOWN = 14;
export const MAX_PARTICLES = 250;
export const SIM_STEP = 1 / 5; // 5 Hz fixed cellular simulation

  // Calibrated town coordinates from 5% normalized grid verification
export const TOWN_DEFS = [
    { id: 'adelaide', name: 'Adelaide', nx: 0.465, ny: 0.365, maxHp: 100, align: 'right', key: true },
    { id: 'hahndorf', name: 'Hahndorf', nx: 0.545, ny: 0.415, maxHp: 100, align: 'left', key: false },
    { id: 'barossa', name: 'Barossa Valley', nx: 0.625, ny: 0.215, maxHp: 100, align: 'left', key: false },
    { id: 'victor', name: 'Victor Harbor', nx: 0.482, ny: 0.680, maxHp: 100, align: 'right', key: false },
    { id: 'goolwa', name: 'Goolwa', nx: 0.535, ny: 0.660, maxHp: 100, align: 'left', key: false },
    { id: 'ki', name: 'Kangaroo Island', nx: 0.215, ny: 0.805, maxHp: 100, align: 'left', key: false }
  ];

  // Offline SA classic weather presets
export const WEATHER_PRESETS = [
    { name: 'Hot Northerly', short: 'Hot N', windFromDeg: 350, speedKmh: 28, gustsKmh: 46, tempC: 39, rh: 14, precipMm: 0, precipProb: 5 },
    { name: 'Calm Morning', short: 'Calm AM', windFromDeg: 140, speedKmh: 11, gustsKmh: 18, tempC: 23, rh: 52, precipMm: 0, precipProb: 15 },
    { name: 'SW Cold Front', short: 'SW Front', windFromDeg: 225, speedKmh: 36, gustsKmh: 58, tempC: 28, rh: 28, precipMm: 0.2, precipProb: 35 },
    { name: 'Cooling Showers', short: 'Showers', windFromDeg: 265, speedKmh: 20, gustsKmh: 30, tempC: 19, rh: 78, precipMm: 3.4, precipProb: 88 }
  ];

  // 5-stage campaign with dynamic camera framing
export const STAGES = [
    {
      id: 0, short: 'S1 · Adelaide Hills', name: 'Adelaide Foothills',
      desc: 'Single ignition east of Adelaide. Place a CFS Tanker and carve a dozer firebreak.',
      cam: { nx: 0.515, ny: 0.39, zoom: 2.85 },
      duration: 58, startBudget: 420, windShiftAt: 999,
      windPresetIdx: 1,
      ignitions: [{ nx: 0.575, ny: 0.395, r: 1 }],
      startUnits: [{ type: 'tanker', nx: 0.502, ny: 0.378 }]
    },
    {
      id: 1, short: 'S2 · Barossa Valley', name: 'Barossa Valley',
      desc: 'Flank bushfires press toward the vineyards. Leverage low-fuel rows to hold the line.',
      cam: { nx: 0.605, ny: 0.23, zoom: 2.6 },
      duration: 68, startBudget: 480, windShiftAt: 34, shiftWindDeg: 295,
      windPresetIdx: 0,
      ignitions: [{ nx: 0.555, ny: 0.225, r: 1 }, { nx: 0.585, ny: 0.175, r: 1 }],
      startUnits: [{ type: 'tanker', nx: 0.605, ny: 0.235 }, { type: 'volunteer', nx: 0.635, ny: 0.222 }]
    },
    {
      id: 2, short: 'S3 · Fleurieu', name: 'Fleurieu Peninsula',
      desc: 'Sudden coastal wind shift threatens both Victor Harbor and Goolwa at once.',
      cam: { nx: 0.505, ny: 0.665, zoom: 3.0 },
      duration: 74, startBudget: 520, windShiftAt: 28, shiftWindDeg: 235,
      windPresetIdx: 0,
      ignitions: [{ nx: 0.448, ny: 0.655, r: 1 }, { nx: 0.515, ny: 0.585, r: 1 }],
      startUnits: [{ type: 'volunteer', nx: 0.486, ny: 0.674 }, { type: 'tanker', nx: 0.525, ny: 0.648 }]
    },
    {
      id: 3, short: 'S4 · Kangaroo Is.', name: 'Kangaroo Island',
      desc: 'Dense eucalyptus scrub fuels rapid runs. Coordinate water bombers and recon drones.',
      cam: { nx: 0.20, ny: 0.81, zoom: 2.35 },
      duration: 78, startBudget: 580, windShiftAt: 36, shiftWindDeg: 265,
      windPresetIdx: 2,
      ignitions: [{ nx: 0.105, ny: 0.82, r: 2 }, { nx: 0.155, ny: 0.77, r: 1 }],
      startUnits: [{ type: 'tanker', nx: 0.185, ny: 0.805 }, { type: 'drone', nx: 0.16, ny: 0.795 }]
    },
    {
      id: 4, short: 'S5 · Extreme Day', name: 'Extreme Fire Day',
      desc: 'Statewide multi-front emergency with mid-wave wind reversal and live Open-Meteo sync.',
      cam: { nx: 0.50, ny: 0.50, zoom: 1.0 },
      duration: 95, startBudget: 760, windShiftAt: 42, shiftWindDeg: 215,
      windPresetIdx: 0,
      ignitions: [
        { nx: 0.565, ny: 0.36, r: 1 },
        { nx: 0.575, ny: 0.20, r: 1 },
        { nx: 0.455, ny: 0.64, r: 1 },
        { nx: 0.115, ny: 0.81, r: 1 }
      ],
      startUnits: [
        { type: 'tanker', nx: 0.495, ny: 0.372 },
        { type: 'volunteer', nx: 0.618, ny: 0.228 },
        { type: 'drone', nx: 0.50, ny: 0.50 }
      ]
    }
  ];

