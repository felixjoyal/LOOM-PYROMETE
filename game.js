(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // Constants & Configuration
  // ---------------------------------------------------------------------------
  const CONFIG = {
    WIDTH: 1280,
    HEIGHT: 720,
    MAX_DT: 0.05, // Clamp delta time to keep simulation stable on tab switches
    LOOM_MARGIN_X: 140,
    LOOM_TOP_Y: 110,
    LOOM_BOTTOM_Y: 575,
    WARP_COUNT: 26,
    EMBER_COUNT: 28,
    ARENA: {
      x: 196,
      y: 108,
      width: 888,
      height: 500,
    },
  };

  // Two pyrometer node positions inside the central gameplay area
  const PYROMETER_NODES = [
    { id: "N1", label: "Left Pyrometer", x: 386, y: 232, radius: 42, filamentKey: "red" },
    { id: "N2", label: "Right Pyrometer", x: 894, y: 232, radius: 42, filamentKey: "blue" },
  ];

  // Angled bumper walls for deflecting filaments inside the arena
  const BUMPER_WALLS = [
    { x1: 238, y1: 318, x2: 326, y2: 392, side: "left" },
    { x1: 1042, y1: 318, x2: 954, y2: 392, side: "right" },
    { x1: 540, y1: 332, x2: 640, y2: 294, side: "center-left" },
    { x1: 740, y1: 332, x2: 640, y2: 294, side: "center-right" },
  ];

  // Additional angled bumpers used in Level 2 for tighter bank-shot routes
  const LEVEL2_EXTRA_BUMPERS = [
    { x1: 420, y1: 426, x2: 500, y2: 382, side: "inner-left" },
    { x1: 860, y1: 426, x2: 780, y2: 382, side: "inner-right" },
  ];

  function getActiveBumpers() {
    if (state.level && state.level.id === 2) {
      return BUMPER_WALLS.concat(LEVEL2_EXTRA_BUMPERS);
    }
    return BUMPER_WALLS;
  }

  // Filament conduit paths connecting kiln sections, bumpers, and pyrometer nodes
  const FILAMENT_PATHS = [
    { color: "red", points: [[196, 200], [295, 200], [344, 232]] },
    { color: "yellow", points: [[386, 274], [386, 355], [540, 332], [640, 294]] },
    { color: "blue", points: [[1084, 200], [985, 200], [936, 232]] },
    { color: "green", points: [[894, 274], [894, 355], [740, 332], [640, 294]] },
  ];

  const SCREENS = {
    MENU: "menu",
    LEVEL_SELECT: "level_select",
    HOW_TO_PLAY: "how_to_play",
    LEVEL_COMPLETE: "level_complete",
    EXIT: "exit",
    PLAYING: "playing",
  };

  const FILAMENT_PALETTE = {
    red: { name: "Red", hex: "#e54b4b", glow: "rgba(229, 75, 75, 0.48)", key: "1" },
    blue: { name: "Blue", hex: "#4a90e2", glow: "rgba(74, 144, 226, 0.48)", key: "2" },
    yellow: { name: "Yellow", hex: "#f4c542", glow: "rgba(244, 197, 66, 0.48)", key: "3" },
    green: { name: "Green", hex: "#42c68a", glow: "rgba(66, 198, 138, 0.48)", key: "4" },
  };

  // Architecture prepared for two playable levels
  const LEVELS = [
    {
      id: 1,
      name: "Apprentice Hearth",
      kilnCount: 3,
      filamentKeys: ["red", "blue", "yellow"],
      targetBandDegrees: 35,
      targetMatches: 6,
      shuttleSpeed: 280,
      ambientWarmth: 0.24,
      safeMax: 800,
      coreMaxTemp: 850,
      driftRate: 3.4,
    },
    {
      id: 2,
      name: "Master Tapestry Kiln",
      kilnCount: 4,
      filamentKeys: ["red", "blue", "yellow", "green"],
      targetBandDegrees: 22,
      targetMatches: 10,
      shuttleSpeed: 390,
      ambientWarmth: 0.34,
      safeMax: 780,
      coreMaxTemp: 820,
      driftRate: 5.8,
    },
  ];

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    running: false,
    lastTimestamp: 0,
    elapsedTime: 0,
    screen: SCREENS.MENU,
    currentLevelIndex: 0,
    level: null,
    kilns: [],
    pyrometers: [],
    score: 0,
    savedScore: 0,
    streak: 0,
    matchesCompleted: 0,
    successfulRegulations: 0,
    mistakes: 0,
    warnings: 0,
    levelComplete: false,
    gameOver: false,
    gameOverReason: "",
    kilnTemperature: 720,
    kilnZones: [],
    feedbackEffects: [],
    sparks: [],
    statusBanner: { text: "", color: "#f6ead4", timer: 0 },
    embers: [],
    shuttle: {
      x: CONFIG.WIDTH / 2,
      y: 470,
      vx: 0,
      vy: 0,
      width: 84,
      height: 24,
      maxSpeed: 420,
      accel: 2200,
      drag: 9.5,
      tilt: 0,
      trail: [],
      direction: 1,
      filamentKey: "red",
      reboundCharged: false,
      reboundTimer: 0,
    },
    input: {
      left: false,
      right: false,
      up: false,
      down: false,
      mouseActive: false,
      mouseX: CONFIG.WIDTH / 2,
      mouseY: 470,
    },
  };

  // ---------------------------------------------------------------------------
  // DOM References
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const overlays = {
    [SCREENS.MENU]: document.getElementById("mainMenu"),
    [SCREENS.LEVEL_SELECT]: document.getElementById("levelSelectScreen"),
    [SCREENS.HOW_TO_PLAY]: document.getElementById("howToPlayScreen"),
    [SCREENS.LEVEL_COMPLETE]: document.getElementById("levelCompleteScreen"),
    [SCREENS.EXIT]: document.getElementById("exitScreen"),
  };

  // ---------------------------------------------------------------------------
  // Canvas Setup & Responsive Scaling
  // ---------------------------------------------------------------------------
  function configureCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CONFIG.WIDTH * dpr;
    canvas.height = CONFIG.HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------------------------------------------------------------------------
  // Screen Navigation
  // ---------------------------------------------------------------------------
  function setScreen(targetScreen) {
    state.screen = targetScreen;

    Object.entries(overlays).forEach(([key, el]) => {
      if (!el) return;
      el.classList.toggle("hidden", key !== targetScreen);
    });
  }

  function handleExit() {
    // Attempt to close window (only works if opened by script), then show graceful fallback
    try {
      window.close();
    } catch (_) {
      // Ignore browser restrictions
    }
    setScreen(SCREENS.EXIT);
  }

  // ---------------------------------------------------------------------------
  // Ambient Animated Background Elements
  // ---------------------------------------------------------------------------
  function createEmbers() {
    const paletteKeys = Object.keys(FILAMENT_PALETTE);
    const embers = [];

    for (let i = 0; i < CONFIG.EMBER_COUNT; i++) {
      embers.push({
        x: Math.random() * CONFIG.WIDTH,
        y: Math.random() * CONFIG.HEIGHT,
        radius: 1.5 + Math.random() * 2.8,
        speedY: 14 + Math.random() * 24,
        driftPhase: Math.random() * Math.PI * 2,
        driftAmp: 12 + Math.random() * 20,
        alpha: 0.25 + Math.random() * 0.45,
        color: i % 4 === 0 ? FILAMENT_PALETTE[paletteKeys[i % paletteKeys.length]].hex : "#f4c879",
      });
    }

    return embers;
  }

  function updateEmbers(dt) {
    for (const ember of state.embers) {
      ember.y -= ember.speedY * dt;
      ember.x += Math.sin(state.elapsedTime * 0.9 + ember.driftPhase) * ember.driftAmp * dt;

      if (ember.y < -12) {
        ember.y = CONFIG.HEIGHT + 12;
        ember.x = Math.random() * CONFIG.WIDTH;
      }
      if (ember.x < -12) ember.x = CONFIG.WIDTH + 12;
      if (ember.x > CONFIG.WIDTH + 12) ember.x = -12;
    }
  }

  // ---------------------------------------------------------------------------
  // Level Management
  // ---------------------------------------------------------------------------
  function createKilnsForLevel(level) {
    const kilns = [];
    const usableWidth = CONFIG.WIDTH - CONFIG.LOOM_MARGIN_X * 2;
    const spacing = usableWidth / (level.kilnCount + 1);

    for (let i = 0; i < level.kilnCount; i++) {
      const filamentKey = level.filamentKeys[i % level.filamentKeys.length];
      kilns.push({
        id: i + 1,
        x: CONFIG.LOOM_MARGIN_X + spacing * (i + 1),
        y: 235,
        radius: 56,
        filamentKey,
        temperature: 680 + i * 65,
        targetTemperature: 720 + i * 50,
      });
    }

    return kilns;
  }

  function createPyrometersForLevel(level) {
    return PYROMETER_NODES.map((node, index) => {
      const filamentKey = level.filamentKeys[index % level.filamentKeys.length];
      return {
        ...node,
        filamentKey,
        active: true,
        inRange: false,
        cooldown: 0,
        temperature: 700 + index * 45,
        targetTemperature: 680,
        pulseType: null, // "correct" | "incorrect"
        pulseTimer: 0,
      };
    });
  }

  function createKilnZonesForLevel(level) {
    const baseDrift = level.driftRate || (level.id === 1 ? 3.4 : 5.8);
    const safeMax = level.safeMax || 780;
    const coreMaxTemp = level.coreMaxTemp || 820;
    return [
      {
        id: 0,
        label: "WEST KILN",
        x: 152,
        y: 162,
        width: 24,
        height: 290,
        temp: 700,
        min: 560,
        max: 960,
        safeMin: 640,
        safeMax,
        coreMaxTemp,
        coreIntegrity: 100,
        coreMelting: false,
        meltProgress: 0,
        driftRate: baseDrift,
        status: "safe",
      },
      {
        id: 1,
        label: "EAST KILN",
        x: CONFIG.WIDTH - 176,
        y: 162,
        width: 24,
        height: 290,
        temp: 720,
        min: 560,
        max: 960,
        safeMin: 640,
        safeMax,
        coreMaxTemp,
        coreIntegrity: 100,
        coreMelting: false,
        meltProgress: 0,
        driftRate: baseDrift * 1.08,
        status: "safe",
      },
    ];
  }

  function loadLevel(index, carryScore = false) {
    const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    state.currentLevelIndex = safeIndex;
    state.level = LEVELS[safeIndex];
    state.kilns = createKilnsForLevel(state.level);
    state.pyrometers = createPyrometersForLevel(state.level);
    state.kilnZones = createKilnZonesForLevel(state.level);
    state.score = carryScore ? state.savedScore : 0;
    state.streak = 0;
    state.matchesCompleted = 0;
    state.successfulRegulations = 0;
    state.mistakes = 0;
    state.warnings = 0;
    state.levelComplete = false;
    state.gameOver = false;
    state.gameOverReason = "";
    state.kilnTemperature = 710;
    state.feedbackEffects = [];
    state.sparks = [];
    state.statusBanner = {
      text:
        state.level.id === 1
          ? `Objective: Complete ${state.level.targetMatches} matches! Bounce off a bumper first.`
          : `Level 2 Finale: Match 4 colors (${state.level.targetMatches} hits) under high kiln pressure!`,
      color: state.level.id === 1 ? "#f3c46b" : "#ff9f6b",
      timer: 4.5,
    };
    state.shuttle.x = CONFIG.WIDTH / 2;
    state.shuttle.y = 470;
    state.shuttle.vx = 0;
    state.shuttle.vy = 0;
    state.shuttle.tilt = 0;
    state.shuttle.trail = [];
    state.shuttle.reboundCharged = false;
    state.shuttle.reboundTimer = 0;
    state.shuttle.filamentKey = state.level.filamentKeys[0];
    state.bumperFlash = getActiveBumpers().map(() => 0);
    state.bumperCooldown = getActiveBumpers().map(() => 0);
  }

  function cycleShuttleFilament(step = 1) {
    if (!state.level) return;
    const keys = state.level.filamentKeys;
    const currentIdx = keys.indexOf(state.shuttle.filamentKey);
    const nextIdx = (currentIdx + step + keys.length) % keys.length;
    state.shuttle.filamentKey = keys[nextIdx];
  }

  function spawnMatchSparks(x, y, colorHex, count = 18) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const speed = 75 + Math.random() * 145;
      state.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2.5 + Math.random() * 3.5,
        color: colorHex,
        life: 0.75 + Math.random() * 0.3,
      });
    }
  }

  function pickNextTargetColor(currentKey) {
    const keys = state.level.filamentKeys;
    const candidates = keys.filter((k) => k !== currentKey);
    if (!candidates.length) return currentKey;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function interactWithPyrometer(node) {
    if (!node || !node.active || state.screen !== SCREENS.PLAYING) return;

    // Require an indirect rebound off an angled bumper wall before matching
    if (!state.shuttle.reboundCharged) {
      node.pulseType = "incorrect";
      node.pulseTimer = 0.35;
      state.feedbackEffects.push({
        x: node.x,
        y: node.y - node.radius - 10,
        text: "BOUNCE OFF BUMPER FIRST!",
        color: "#f3c46b",
        life: 0.95,
      });
      state.statusBanner = {
        text: "Direct hit blocked! Rebound off an angled brass bumper first.",
        color: "#f3c46b",
        timer: 1.8,
      };
      // Gently push shuttle away from the node
      const dx = state.shuttle.x - node.x;
      const dy = state.shuttle.y - node.y;
      const dist = Math.hypot(dx, dy) || 1;
      state.shuttle.x = node.x + (dx / dist) * (node.radius + 46);
      state.shuttle.y = node.y + (dy / dist) * (node.radius + 46);
      state.shuttle.vx = (dx / dist) * 260;
      state.shuttle.vy = (dy / dist) * 260;
      return;
    }

    // Consume rebound charge on node contact
    state.shuttle.reboundCharged = false;
    state.shuttle.reboundTimer = 0;

    const isMatch = state.shuttle.filamentKey === node.filamentKey;
    const palette = FILAMENT_PALETTE[node.filamentKey];
    const zoneIndex = node.id === "N1" ? 0 : 1;
    const zone = state.kilnZones[zoneIndex];

    if (isMatch) {
      state.streak += 1;
      const bonus = Math.min(100, (state.streak - 1) * 25);
      const earned = 100 + bonus;

      if (zone) {
        zone.temp = Math.max(zone.min, zone.temp - 48);
        node.temperature = zone.temp;
      } else {
        node.temperature = Math.max(600, node.temperature - 35);
      }
      state.score += earned;
      state.matchesCompleted += 1;
      state.successfulRegulations += 1;
      node.pulseType = "correct";
      node.pulseTimer = 0.7;
      node.active = false;
      node.cooldown = 1.4;

      spawnMatchSparks(node.x, node.y, palette.hex, 20);

      // Check level objective completion
      if (state.level && state.matchesCompleted >= state.level.targetMatches) {
        state.levelComplete = true;
        state.savedScore = state.score;
        const lcHeading = document.getElementById("lcHeading");
        const lcSummary = document.getElementById("lcSummary");
        const btnNext = document.getElementById("btnContinueLevel2");
        if (lcHeading) lcHeading.textContent = `Level ${state.level.id} Completed!`;
        if (lcSummary) {
          lcSummary.textContent = `Score: ${state.score}  •  Regulations: ${state.successfulRegulations}  •  Mistakes: ${state.mistakes}  •  Warnings: ${state.warnings}`;
        }
        if (btnNext) {
          btnNext.style.display = state.currentLevelIndex < LEVELS.length - 1 ? "block" : "none";
        }
        setScreen(SCREENS.LEVEL_COMPLETE);
      }

      // Generate a fresh matching target color
      node.filamentKey = pickNextTargetColor(node.filamentKey);

      const label = bonus > 0 ? `MATCH! +${earned} (x${state.streak})` : `MATCH! +${earned}`;
      state.feedbackEffects.push({
        x: node.x,
        y: node.y - node.radius - 10,
        text: label,
        color: "#6ee7a8",
        life: 1.15,
      });
      state.statusBanner = {
        text: `Great match! ${palette.name} regulated — ${state.streak > 1 ? `${state.streak} streak!` : "keep going!"}`,
        color: "#6ee7a8",
        timer: 1.8,
      };
    } else {
      state.streak = 0;
      state.mistakes += 1;
      state.score = Math.max(0, state.score - 25);
      if (zone) {
        zone.temp = Math.min(zone.max, zone.temp + 34);
        node.temperature = zone.temp;
      } else {
        node.temperature = Math.min(980, node.temperature + 25);
      }
      node.pulseType = "incorrect";
      node.pulseTimer = 0.65;
      node.active = false;
      node.cooldown = 0.9;

      state.feedbackEffects.push({
        x: node.x,
        y: node.y - node.radius - 10,
        text: "WRONG COLOR! -25",
        color: "#ff6b6b",
        life: 1.1,
      });
      state.statusBanner = {
        text: `Mismatch! ${node.label} needs ${palette.name}.`,
        color: "#ff8080",
        timer: 2.0,
      };
    }
  }

  function startLevel(index) {
    loadLevel(index);
    setScreen(SCREENS.PLAYING);
  }

  // ---------------------------------------------------------------------------
  // Input & UI Event Binding
  // ---------------------------------------------------------------------------
  function bindEvents() {
    window.addEventListener("resize", configureCanvasResolution);

    // Main Menu buttons
    document.getElementById("btnPlay").addEventListener("click", () => {
      setScreen(SCREENS.LEVEL_SELECT);
    });

    document.getElementById("btnHowToPlay").addEventListener("click", () => {
      setScreen(SCREENS.HOW_TO_PLAY);
    });

    document.getElementById("btnExit").addEventListener("click", handleExit);

    // Back buttons
    document.getElementById("btnBackFromLevels").addEventListener("click", () => {
      setScreen(SCREENS.MENU);
    });

    document.getElementById("btnBackFromHelp").addEventListener("click", () => {
      setScreen(SCREENS.MENU);
    });

    document.getElementById("btnReturnFromExit").addEventListener("click", () => {
      setScreen(SCREENS.MENU);
    });

    // Level Complete buttons
    document.getElementById("btnContinueLevel2").addEventListener("click", () => {
      loadLevel(1, true);
      setScreen(SCREENS.PLAYING);
    });

    document.getElementById("btnReplayLevel").addEventListener("click", () => {
      loadLevel(state.currentLevelIndex, false);
      setScreen(SCREENS.PLAYING);
    });

    document.getElementById("btnMenuFromComplete").addEventListener("click", () => {
      setScreen(SCREENS.MENU);
    });

    // Level selection cards
    document.querySelectorAll("[data-level-index]").forEach((card) => {
      card.addEventListener("click", () => {
        const index = Number(card.getAttribute("data-level-index"));
        startLevel(index);
      });
    });

    // Keyboard controls
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.screen !== SCREENS.MENU) {
        setScreen(SCREENS.MENU);
        return;
      }

      if (state.screen === SCREENS.PLAYING && state.gameOver && (event.key === "r" || event.key === "R" || event.key === "Enter")) {
        loadLevel(state.currentLevelIndex);
        return;
      }

      if (state.screen === SCREENS.PLAYING && state.levelComplete) {
        if ((event.key === "n" || event.key === "N" || event.key === "Enter") && state.currentLevelIndex < LEVELS.length - 1) {
          loadLevel(state.currentLevelIndex + 1);
          return;
        }
        if (event.key === "r" || event.key === "R") {
          loadLevel(state.currentLevelIndex);
          return;
        }
      }

      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        state.input.left = true;
        state.input.mouseActive = false;
      } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        state.input.right = true;
        state.input.mouseActive = false;
      } else if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
        state.input.up = true;
        state.input.mouseActive = false;
      } else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
        state.input.down = true;
        state.input.mouseActive = false;
      } else if (state.screen === SCREENS.PLAYING && (event.key === " " || event.key === "e" || event.key === "E")) {
        event.preventDefault();
        cycleShuttleFilament(1);
      } else if (state.screen === SCREENS.PLAYING && (event.key === "q" || event.key === "Q")) {
        cycleShuttleFilament(-1);
      } else if (state.screen === SCREENS.PLAYING && event.key === "1") {
        loadLevel(0);
      } else if (state.screen === SCREENS.PLAYING && event.key === "2") {
        loadLevel(1);
      }
    });

    window.addEventListener("keyup", (event) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        state.input.left = false;
      } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        state.input.right = false;
      } else if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
        state.input.up = false;
      } else if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
        state.input.down = false;
      }
    });

    // Mouse controls mapped to logical 1280x720 canvas coordinates
    canvas.addEventListener("mousemove", (event) => {
      if (state.screen !== SCREENS.PLAYING) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      state.input.mouseX = ((event.clientX - rect.left) / rect.width) * CONFIG.WIDTH;
      state.input.mouseY = ((event.clientY - rect.top) / rect.height) * CONFIG.HEIGHT;
      state.input.mouseActive = true;
    });

    canvas.addEventListener("mouseleave", () => {
      state.input.mouseActive = false;
    });

    canvas.addEventListener("click", (event) => {
      if (state.screen !== SCREENS.PLAYING) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const mx = ((event.clientX - rect.left) / rect.width) * CONFIG.WIDTH;
      const my = ((event.clientY - rect.top) / rect.height) * CONFIG.HEIGHT;

      // Clicking a pyrometer node interacts with it directly; clicking elsewhere cycles filament
      const hitNode = state.pyrometers.find(
        (node) => Math.hypot(mx - node.x, my - node.y) <= node.radius + 12
      );
      if (hitNode) {
        interactWithPyrometer(hitNode);
      } else {
        cycleShuttleFilament(1);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Update Logic
  // ---------------------------------------------------------------------------
  function resolveBumperCollisions() {
    if (state.screen !== SCREENS.PLAYING) return;
    const s = state.shuttle;
    const hitRadius = 22;
    const minDist = hitRadius + 8;
    const minDistSq = minDist * minDist;

    getActiveBumpers().forEach((wall, idx) => {
      const wx = wall.x2 - wall.x1;
      const wy = wall.y2 - wall.y1;
      const lenSq = wx * wx + wy * wy;
      if (lenSq === 0) return;

      // Closest point on the bumper segment to the shuttle center
      const t = Math.max(0, Math.min(1, ((s.x - wall.x1) * wx + (s.y - wall.y1) * wy) / lenSq));
      const cx = wall.x1 + t * wx;
      const cy = wall.y1 + t * wy;

      const dx = s.x - cx;
      const dy = s.y - cy;
      const distSq = dx * dx + dy * dy;

      // Fast squared-distance reject
      if (distSq >= minDistSq) return;

      const dist = Math.sqrt(distSq);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : -1;

      // Always resolve penetration so objects never pass through obstacles
      const overlap = minDist - dist;
      s.x += nx * (overlap + 1);
      s.y += ny * (overlap + 1);

      // Avoid repeated collision response registration on consecutive frames
      if (state.bumperCooldown && state.bumperCooldown[idx] > 0) return;

      // Reflect velocity: r = v - 2 * (v . n) * n
      const dot = s.vx * nx + s.vy * ny;
      if (dot < 0) {
        s.vx = (s.vx - 2 * dot * nx) * 1.05;
        s.vy = (s.vy - 2 * dot * ny) * 1.05;

        // Charge shuttle for indirect pyrometer match
        s.reboundCharged = true;
        s.reboundTimer = 3.5;

        if (state.bumperFlash) state.bumperFlash[idx] = 0.55;
        if (state.bumperCooldown) state.bumperCooldown[idx] = 0.14;
        spawnMatchSparks(cx, cy, "#f2cf88", 8);
        state.statusBanner = {
          text: "Rebound charged! Now hit a matching pyrometer node.",
          color: "#f2cf88",
          timer: 1.5,
        };
      }
    });
  }

  function updateShuttle(dt) {
    const s = state.shuttle;
    const a = CONFIG.ARENA;
    const padX = s.width / 2 + 10;
    const padY = s.height / 2 + 10;
    const minX = a.x + padX;
    const maxX = a.x + a.width - padX;
    const minY = a.y + padY;
    const maxY = a.y + a.height - padY;

    if (state.screen === SCREENS.PLAYING) {
      let ax = 0;
      let ay = 0;
      const moveX = (state.input.right ? 1 : 0) - (state.input.left ? 1 : 0);
      const moveY = (state.input.down ? 1 : 0) - (state.input.up ? 1 : 0);

      if (moveX !== 0 || moveY !== 0) {
        const len = Math.hypot(moveX, moveY);
        ax = (moveX / len) * s.accel;
        ay = (moveY / len) * s.accel;
      } else if (state.input.mouseActive) {
        const dx = state.input.mouseX - s.x;
        const dy = state.input.mouseY - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          const pull = Math.min(dist * 14, s.accel);
          ax = (dx / dist) * pull;
          ay = (dy / dist) * pull;
        }
      }

      // Apply acceleration and smooth drag
      s.vx += ax * dt;
      s.vy += ay * dt;

      const damping = Math.exp(-s.drag * dt);
      if (ax === 0) s.vx *= damping;
      if (ay === 0) s.vy *= damping;

      // Clamp speed
      const speedLimit = state.level ? Math.max(s.maxSpeed, state.level.shuttleSpeed * 1.2) : s.maxSpeed;
      const speed = Math.hypot(s.vx, s.vy);
      if (speed > speedLimit) {
        const scale = speedLimit / speed;
        s.vx *= scale;
        s.vy *= scale;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;
    } else {
      // Gentle autonomous glide behind menu overlays
      s.vx = s.direction * 95;
      s.vy = Math.sin(state.elapsedTime * 1.3) * 18;
      s.x += s.vx * dt;
      s.y = 470 + Math.sin(state.elapsedTime * 1.3) * 14;
      if (s.x <= minX) s.direction = 1;
      if (s.x >= maxX) s.direction = -1;
    }

    // Strict arena boundaries with gentle bounce response
    if (s.x < minX) {
      s.x = minX;
      if (s.vx < 0) s.vx = -s.vx * 0.45;
    } else if (s.x > maxX) {
      s.x = maxX;
      if (s.vx > 0) s.vx = -s.vx * 0.45;
    }

    if (s.y < minY) {
      s.y = minY;
      if (s.vy < 0) s.vy = -s.vy * 0.45;
    } else if (s.y > maxY) {
      s.y = maxY;
      if (s.vy > 0) s.vy = -s.vy * 0.45;
    }

    if (s.reboundTimer > 0) {
      s.reboundTimer = Math.max(0, s.reboundTimer - dt);
      if (s.reboundTimer === 0) s.reboundCharged = false;
    }

    resolveBumperCollisions();

    // Visual tilt feedback based on horizontal velocity
    const targetTilt = Math.max(-0.22, Math.min(0.22, s.vx / 1800));
    s.tilt += (targetTilt - s.tilt) * Math.min(1, dt * 12);

    // Record motion trail
    const speedNow = Math.hypot(s.vx, s.vy);
    if (speedNow > 25) {
      s.trail.push({ x: s.x, y: s.y, life: 1, radius: Math.min(10, 4 + speedNow / 95) });
      if (s.trail.length > 18) s.trail.shift();
    }

    for (let i = s.trail.length - 1; i >= 0; i--) {
      s.trail[i].life -= dt * 3.4;
      if (s.trail[i].life <= 0) s.trail.splice(i, 1);
    }
  }

  function updatePyrometers(dt) {
    if (state.screen !== SCREENS.PLAYING || state.gameOver || state.levelComplete) return;

    const s = state.shuttle;

    // Update both kiln temperature zones
    if (state.kilnZones.length === 2) {
      let sum = 0;
      state.kilnZones.forEach((zone, idx) => {
        zone.temp = Math.min(zone.max, zone.temp + zone.driftRate * dt);
        const prevStatus = zone.status;
        if (zone.temp > zone.safeMax + 65) {
          zone.status = "overheat";
        } else if (zone.temp > zone.safeMax) {
          zone.status = "warning";
        } else {
          zone.status = "safe";
        }
        if (prevStatus === "safe" && zone.status !== "safe") {
          state.warnings += 1;
        }

        // Fragile core integrity & melting logic
        if (zone.coreMelting) {
          zone.meltProgress = Math.min(1, zone.meltProgress + dt * 0.9);
          if (Math.random() < 0.45) {
            spawnMatchSparks(zone.x + zone.width / 2, zone.y + zone.height + 54, "#ff6b3d", 2);
          }
          if (zone.meltProgress >= 1 && !state.gameOver) {
            state.gameOver = true;
            state.gameOverReason = `${zone.label} fragile core melted above ${zone.coreMaxTemp}°C!`;
            state.statusBanner = {
              text: "GAME OVER — Core Melted! Press R or Enter to retry.",
              color: "#ff6b6b",
              timer: 99,
            };
          }
        } else if (zone.temp > zone.coreMaxTemp) {
          const excess = (zone.temp - zone.coreMaxTemp) / 40;
          const drain = (9 + excess * 10) * dt;
          zone.coreIntegrity = Math.max(0, zone.coreIntegrity - drain);
          if (zone.coreIntegrity <= 0) {
            zone.coreMelting = true;
            spawnMatchSparks(zone.x + zone.width / 2, zone.y + zone.height + 54, "#ff4d4d", 16);
          }
        } else if (zone.temp <= zone.safeMax && zone.coreIntegrity < 100) {
          zone.coreIntegrity = Math.min(100, zone.coreIntegrity + 4.5 * dt);
        }

        sum += zone.temp;
        if (state.pyrometers[idx]) {
          state.pyrometers[idx].temperature = zone.temp;
        }
      });
      state.kilnTemperature = sum / 2;
    } else {
      state.kilnTemperature = Math.min(980, state.kilnTemperature + dt * 2.2);
    }

    for (const node of state.pyrometers) {
      if (node.pulseTimer > 0) {
        node.pulseTimer = Math.max(0, node.pulseTimer - dt);
        if (node.pulseTimer === 0) node.pulseType = null;
      }

      if (!node.active) {
        node.cooldown = Math.max(0, node.cooldown - dt);
        if (node.cooldown === 0) node.active = true;
      }

      const dist = Math.hypot(s.x - node.x, s.y - node.y);
      node.inRange = dist <= node.radius + 42;

      // Auto-interact when the shuttle touches an active pyrometer node
      if (node.active && node.inRange) {
        interactWithPyrometer(node);
      }
    }

    for (let i = state.feedbackEffects.length - 1; i >= 0; i--) {
      const fx = state.feedbackEffects[i];
      fx.y -= dt * 38;
      fx.life -= dt * 1.1;
      if (fx.life <= 0) state.feedbackEffects.splice(i, 1);
    }

    for (let i = state.sparks.length - 1; i >= 0; i--) {
      const sp = state.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy *= 0.96;
      sp.life -= dt * 1.25;
      if (sp.life <= 0) state.sparks.splice(i, 1);
    }

    if (state.statusBanner.timer > 0) {
      state.statusBanner.timer = Math.max(0, state.statusBanner.timer - dt);
    }

    if (state.bumperFlash) {
      for (let i = 0; i < state.bumperFlash.length; i++) {
        if (state.bumperFlash[i] > 0) {
          state.bumperFlash[i] = Math.max(0, state.bumperFlash[i] - dt);
        }
      }
    }

    if (state.bumperCooldown) {
      for (let i = 0; i < state.bumperCooldown.length; i++) {
        if (state.bumperCooldown[i] > 0) {
          state.bumperCooldown[i] = Math.max(0, state.bumperCooldown[i] - dt);
        }
      }
    }
  }

  function update(dt) {
    state.elapsedTime += dt;
    updateEmbers(dt);
    updateShuttle(dt);
    updatePyrometers(dt);
  }

  // ---------------------------------------------------------------------------
  // Rendering Helpers
  // ---------------------------------------------------------------------------
  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
    grad.addColorStop(0, "#2c1e15");
    grad.addColorStop(0.52, "#1c130d");
    grad.addColorStop(1, "#110b08");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Subtle timber wainscoting planks across the back wall
    ctx.fillStyle = "rgba(42, 26, 16, 0.45)";
    for (let x = 0; x < CONFIG.WIDTH; x += 64) {
      ctx.fillRect(x, 76, 2, CONFIG.HEIGHT - 140);
    }

    // Diagonal warm skylight shafts
    const shaftGrad = ctx.createLinearGradient(CONFIG.WIDTH / 2, 0, CONFIG.WIDTH / 2, 540);
    shaftGrad.addColorStop(0, "rgba(255, 214, 148, 0.14)");
    shaftGrad.addColorStop(1, "rgba(255, 214, 148, 0)");
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(410, 0);
    ctx.lineTo(870, 0);
    ctx.lineTo(1060, 580);
    ctx.lineTo(220, 580);
    ctx.closePath();
    ctx.fill();

    // Hanging woven tapestries on left & right walls
    const bannerSpecs = [
      { x: 22, w: 72, base: "rgba(138, 44, 44, 0.48)", trim: "#d69e4e" },
      { x: CONFIG.WIDTH - 94, w: 72, base: "rgba(44, 88, 144, 0.48)", trim: "#d69e4e" },
    ];
    for (const b of bannerSpecs) {
      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(b.x + 6, 82, b.w, 232);

      // Cloth body
      ctx.fillStyle = b.base;
      ctx.fillRect(b.x, 76, b.w, 224);
      ctx.strokeStyle = b.trim;
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 7, 88, b.w - 14, 198);

      // Diamond woven motif
      ctx.strokeStyle = "rgba(246, 234, 212, 0.32)";
      ctx.lineWidth = 1.5;
      for (let my = 128; my <= 248; my += 56) {
        ctx.beginPath();
        ctx.moveTo(b.x + b.w / 2, my - 18);
        ctx.lineTo(b.x + b.w / 2 + 16, my);
        ctx.lineTo(b.x + b.w / 2, my + 18);
        ctx.lineTo(b.x + b.w / 2 - 16, my);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Wooden ceiling rafters and floor platform
    ctx.fillStyle = "#2b1c12";
    ctx.fillRect(0, 0, CONFIG.WIDTH, 76);
    ctx.fillStyle = "#18100a";
    ctx.fillRect(0, CONFIG.HEIGHT - 64, CONFIG.WIDTH, 64);

    // Subtle brass trim line on beams
    ctx.fillStyle = "rgba(196, 146, 69, 0.45)";
    ctx.fillRect(0, 74, CONFIG.WIDTH, 2);
    ctx.fillRect(0, CONFIG.HEIGHT - 64, CONFIG.WIDTH, 2);

    // Diagonal loft support trusses
    ctx.strokeStyle = "rgba(62, 39, 24, 0.85)";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(118, 76);
    ctx.lineTo(205, 165);
    ctx.moveTo(CONFIG.WIDTH - 118, 76);
    ctx.lineTo(CONFIG.WIDTH - 205, 165);
    ctx.stroke();

    // Flickering warm skylight / hearth glow
    const flicker = Math.sin(state.elapsedTime * 1.9) * 0.03;
    const glow = ctx.createRadialGradient(
      CONFIG.WIDTH / 2,
      165,
      40,
      CONFIG.WIDTH / 2,
      265,
      580
    );
    glow.addColorStop(0, `rgba(232, 168, 92, ${state.level.ambientWarmth + flicker})`);
    glow.addColorStop(1, "rgba(232, 168, 92, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  }

  function drawSideWeavingMachinesAndMaterials() {
    // Left weaving machine frame & rotating bobbin rack
    const drawMachine = (baseX, dir) => {
      ctx.save();
      // Drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.fillRect(baseX + 6, 330, 128, 300);

      // Timber cabinet
      ctx.fillStyle = "#3a2517";
      ctx.strokeStyle = "#8a6636";
      ctx.lineWidth = 2;
      ctx.fillRect(baseX, 326, 126, 300);
      ctx.strokeRect(baseX, 326, 126, 300);

      // Kiln alcove arch
      ctx.fillStyle = "#1a110c";
      ctx.beginPath();
      ctx.roundRect(baseX + 18, 356, 90, 96, [45, 45, 8, 8]);
      ctx.fill();
      ctx.strokeStyle = "#b88a44";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Glowing kiln embers inside alcove
      const pulse = 0.55 + 0.25 * Math.sin(state.elapsedTime * 2.2 + dir);
      const alcoveGlow = ctx.createRadialGradient(
        baseX + 63,
        420,
        6,
        baseX + 63,
        412,
        48
      );
      alcoveGlow.addColorStop(0, `rgba(232, 125, 52, ${pulse})`);
      alcoveGlow.addColorStop(1, "rgba(232, 125, 52, 0)");
      ctx.fillStyle = alcoveGlow;
      ctx.beginPath();
      ctx.arc(baseX + 63, 412, 46, 0, Math.PI * 2);
      ctx.fill();

      // Stacked textile spools / yarn bolts on lower shelf
      const colors =
        dir < 0
          ? ["#d64545", "#e89b3c", "#4a8fe7"]
          : ["#45b39d", "#e89b3c", "#d64545"];
      colors.forEach((c, i) => {
        const sy = 492 + i * 36;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.roundRect(baseX + 18, sy, 90, 22, 10);
        ctx.fill();

        // Highlight stripe
        ctx.fillStyle = "rgba(255, 245, 225, 0.22)";
        ctx.beginPath();
        ctx.roundRect(baseX + 24, sy + 4, 78, 5, 3);
        ctx.fill();
      });

      // Small rotating flywheel gear
      const gx = dir < 0 ? baseX + 106 : baseX + 20;
      const gy = 310;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(state.elapsedTime * (dir < 0 ? 0.5 : -0.5));
      ctx.strokeStyle = "#c49245";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let a = 0; a < 4; a++) {
        const ang = (a * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * -18, Math.sin(ang) * -18);
        ctx.lineTo(Math.cos(ang) * 18, Math.sin(ang) * 18);
        ctx.stroke();
      }
      ctx.restore();

      ctx.restore();
    };

    drawMachine(32, -1);
    drawMachine(CONFIG.WIDTH - 158, 1);
  }

  function drawEmbers() {
    for (const ember of state.embers) {
      ctx.save();
      ctx.globalAlpha = ember.alpha * (0.75 + 0.25 * Math.sin(state.elapsedTime * 3 + ember.driftPhase));
      ctx.fillStyle = ember.color;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, ember.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawLoomFrame() {
    const a = CONFIG.ARENA;

    // Deep drop shadow behind central arena
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.roundRect(a.x + 10, a.y + 12, a.width, a.height, 10);
    ctx.fill();

    // Central gameplay area backing (clean, dark, readable)
    const arenaGrad = ctx.createLinearGradient(a.x, a.y, a.x, a.y + a.height);
    arenaGrad.addColorStop(0, "rgba(32, 22, 16, 0.92)");
    arenaGrad.addColorStop(1, "rgba(18, 12, 9, 0.94)");
    ctx.fillStyle = arenaGrad;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, a.width, a.height, 8);
    ctx.fill();

    // Warp threads (calm & static on Level 1; gentle sway on Level 2)
    ctx.strokeStyle = "rgba(235, 214, 179, 0.12)";
    ctx.lineWidth = 1.25;
    const step = a.width / (CONFIG.WARP_COUNT - 1);
    const isLevelOne = state.level && state.level.id === 1;
    for (let i = 0; i < CONFIG.WARP_COUNT; i++) {
      const x = a.x + i * step;
      const sway = isLevelOne ? 0 : Math.sin(state.elapsedTime * 1.1 + i * 0.42) * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, a.y + 12);
      ctx.quadraticCurveTo(x + sway, a.y + a.height / 2, x, a.y + a.height - 12);
      ctx.stroke();
    }

    // Timber loom border & brass corners
    ctx.strokeStyle = "#9c733a";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, a.width, a.height, 8);
    ctx.stroke();

    ctx.strokeStyle = "rgba(240, 201, 125, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(a.x + 8, a.y + 8, a.width - 16, a.height - 16, 5);
    ctx.stroke();
  }

  function drawFilamentPaths() {
    ctx.save();
    for (const path of FILAMENT_PATHS) {
      const palette = FILAMENT_PALETTE[path.color];
      ctx.beginPath();
      path.points.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });

      // Soft recessed track
      ctx.strokeStyle = "rgba(10, 6, 4, 0.65)";
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();

      // Outer filament glow
      ctx.strokeStyle = palette.glow;
      ctx.lineWidth = 7;
      ctx.stroke();

      // Animated dashed core pulse
      ctx.strokeStyle = palette.hex;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 16]);
      ctx.lineDashOffset = -state.elapsedTime * 36;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawBumperWalls() {
    ctx.save();
    getActiveBumpers().forEach((wall, idx) => {
      const flash = state.bumperFlash && state.bumperFlash[idx] ? state.bumperFlash[idx] / 0.55 : 0;

      // Shadow
      ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
      ctx.lineWidth = 18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1 + 5);
      ctx.lineTo(wall.x2, wall.y2 + 5);
      ctx.stroke();

      // Oak body
      ctx.strokeStyle = flash > 0 ? "#8a5a2c" : "#4d321f";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1);
      ctx.lineTo(wall.x2, wall.y2);
      ctx.stroke();

      // Brass deflector face (glows brightly on rebound impact)
      ctx.strokeStyle = flash > 0 ? "#fff0b8" : "#d9a959";
      ctx.lineWidth = flash > 0 ? 7 : 5;
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1);
      ctx.lineTo(wall.x2, wall.y2);
      ctx.stroke();

      // Rivet endcaps
      ctx.fillStyle = "#f2cf88";
      for (const [rx, ry] of [
        [wall.x1, wall.y1],
        [wall.x2, wall.y2],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }

  function drawPyrometerNodes() {
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 2.5);
    const nodes = state.pyrometers.length ? state.pyrometers : PYROMETER_NODES;

    for (const node of nodes) {
      const palette = FILAMENT_PALETTE[node.filamentKey];
      const isActive = node.active !== false;

      // Ambient halo (dimmer when inactive/on cooldown)
      const halo = ctx.createRadialGradient(
        node.x,
        node.y,
        node.radius * 0.25,
        node.x,
        node.y,
        node.radius * (isActive ? 1.55 + pulse * 0.14 : 1.15)
      );
      halo.addColorStop(0, isActive ? palette.glow : "rgba(120, 100, 86, 0.22)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // Match/Mismatch feedback ring
      if (node.pulseTimer > 0 && node.pulseType) {
        ctx.save();
        ctx.globalAlpha = node.pulseTimer / 0.65;
        ctx.strokeStyle = node.pulseType === "correct" ? "#6ee7a8" : "#ff6b6b";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 10 + (0.65 - node.pulseTimer) * 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Active vs Inactive outer indicator ring
      ctx.save();
      ctx.strokeStyle = isActive ? palette.hex : "rgba(160, 145, 130, 0.35)";
      ctx.lineWidth = isActive ? 3 : 2;
      ctx.setLineDash(isActive ? [] : [6, 6]);
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Brass bezel
      ctx.fillStyle = "#160f0b";
      ctx.strokeStyle = isActive ? "#e0b364" : "#6f5b43";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner filament core
      ctx.fillStyle = isActive ? palette.hex : "rgba(110, 96, 84, 0.55)";
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // Pyrometer tick marks
      ctx.strokeStyle = "rgba(246, 234, 212, 0.55)";
      ctx.lineWidth = 1.5;
      for (let t = -3; t <= 3; t++) {
        const ang = -Math.PI / 2 + t * 0.36;
        ctx.beginPath();
        ctx.moveTo(node.x + Math.cos(ang) * (node.radius - 10), node.y + Math.sin(ang) * (node.radius - 10));
        ctx.lineTo(node.x + Math.cos(ang) * (node.radius - 4), node.y + Math.sin(ang) * (node.radius - 4));
        ctx.stroke();
      }

      // Label, status & kiln temperature readout (in-game only)
      if (state.screen === SCREENS.PLAYING) {
        ctx.fillStyle = isActive ? "#f3e6cf" : "rgba(243, 230, 207, 0.5)";
        ctx.font = "bold 13px 'Trebuchet MS', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(node.label, node.x, node.y + node.radius + 22);

        ctx.fillStyle = isActive ? palette.hex : "rgba(190, 175, 160, 0.6)";
        ctx.font = "12px 'Trebuchet MS', sans-serif";
        ctx.fillText(
          isActive ? `${palette.name} • ${Math.round(node.temperature)}°C` : `Cooling... ${Math.round(node.temperature)}°C`,
          node.x,
          node.y + node.radius + 39
        );
      }
    }

    // Celebration sparks for successful matches
    for (const sp of state.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.life);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius * Math.max(0.3, sp.life), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating match/mismatch feedback labels
    for (const fx of state.feedbackEffects) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fx.life);
      ctx.font = "bold 15px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.text, fx.x, fx.y);
      ctx.restore();
    }
  }

  function drawKilnPorts() {
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 2.4);

    for (const kiln of state.kilns) {
      const palette = FILAMENT_PALETTE[kiln.filamentKey];

      // Ambient filament halo
      const halo = ctx.createRadialGradient(
        kiln.x,
        kiln.y,
        kiln.radius * 0.25,
        kiln.x,
        kiln.y,
        kiln.radius * (1.45 + pulse * 0.14)
      );
      halo.addColorStop(0, palette.glow);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(kiln.x, kiln.y, kiln.radius * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Kiln aperture ring
      ctx.fillStyle = "#17100c";
      ctx.strokeStyle = "#b88a44";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(kiln.x, kiln.y, kiln.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner colored filament core
      ctx.fillStyle = palette.hex;
      ctx.beginPath();
      ctx.arc(kiln.x, kiln.y, kiln.radius * 0.52, 0, Math.PI * 2);
      ctx.fill();

      // Placeholder pyrometer readout (shown in-game)
      if (state.screen === SCREENS.PLAYING) {
        ctx.fillStyle = "#f3e6cf";
        ctx.font = "bold 15px Georgia, serif";
        ctx.textAlign = "center";
        ctx.fillText(`Kiln ${kiln.id}`, kiln.x, kiln.y + kiln.radius + 26);

        ctx.fillStyle = "rgba(243, 230, 207, 0.72)";
        ctx.font = "13px Georgia, serif";
        ctx.fillText(`${kiln.temperature}°C`, kiln.x, kiln.y + kiln.radius + 46);
      }
    }
  }

  function drawShuttle() {
    const s = state.shuttle;
    const palette = FILAMENT_PALETTE[s.filamentKey];
    const speed = Math.hypot(s.vx, s.vy);
    const boost = Math.min(1, speed / 360);

    // Motion trail behind the shuttle
    for (const point of s.trail) {
      ctx.save();
      ctx.globalAlpha = point.life * 0.35;
      ctx.fillStyle = palette.hex;
      ctx.beginPath();
      ctx.arc(point.x, point.y, point.radius * point.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Shuttle shadow for depth
    ctx.save();
    ctx.translate(s.x + 4, s.y + 8);
    ctx.rotate(s.tilt);
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.beginPath();
    ctx.moveTo(-s.width / 2, 0);
    ctx.quadraticCurveTo(0, -s.height, s.width / 2, 0);
    ctx.quadraticCurveTo(0, s.height, -s.width / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Shuttle body
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.tilt);

    // Active filament movement halo
    const haloRadius = 32 + boost * 16;
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloRadius);
    halo.addColorStop(0, palette.glow);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#5c3d28";
    ctx.strokeStyle = boost > 0.35 ? "#f2cf88" : "#c99b52";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-s.width / 2, 0);
    ctx.quadraticCurveTo(0, -s.height, s.width / 2, 0);
    ctx.quadraticCurveTo(0, s.height, -s.width / 2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Active filament spool
    ctx.fillStyle = palette.hex;
    ctx.beginPath();
    ctx.roundRect(-18, -6, 36, 12, 6);
    ctx.fill();

    // Bright ring when charged from a bumper rebound
    if (s.reboundCharged) {
      ctx.strokeStyle = "#fff0b8";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, s.width * 0.62, s.height * 0.95, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHUD() {
    if (state.screen !== SCREENS.PLAYING) return;

    ctx.fillStyle = "#f5e3c3";
    ctx.font = "bold 28px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText("LOOM PYROMETER", 36, 48);

    ctx.textAlign = "right";
    ctx.font = "bold 18px Georgia, serif";
    ctx.fillStyle = "#e8be78";
    ctx.fillText(
      `Level ${state.level.id}: ${state.level.name}`,
      CONFIG.WIDTH - 36,
      46
    );

    ctx.textAlign = "center";
    ctx.font = "bold 16px 'Trebuchet MS', sans-serif";
    const tempColor = state.kilnTemperature > 840 ? "#ff6b6b" : state.kilnTemperature > 760 ? "#f3c46b" : "#6ee7a8";
    ctx.fillStyle = tempColor;
    ctx.fillText(
      `Matches: ${state.matchesCompleted}/${state.level.targetMatches}   •   Score: ${state.score}   •   Shuttle: ${FILAMENT_PALETTE[state.shuttle.filamentKey].name}`,
      CONFIG.WIDTH / 2,
      46
    );

    // Visual level progress bar along top edge of arena
    const pbW = 280;
    const pbH = 8;
    const pbX = (CONFIG.WIDTH - pbW) / 2;
    const pbY = 62;
    const progress = Math.min(1, state.matchesCompleted / state.level.targetMatches);
    ctx.fillStyle = "rgba(18, 12, 9, 0.78)";
    ctx.beginPath();
    ctx.roundRect(pbX, pbY, pbW, pbH, 4);
    ctx.fill();
    if (progress > 0) {
      ctx.fillStyle = "#6ee7a8";
      ctx.beginPath();
      ctx.roundRect(pbX, pbY, pbW * progress, pbH, 4);
      ctx.fill();
    }

    // Brief status feedback banner inside the top of the arena
    if (state.statusBanner.timer > 0 && state.statusBanner.text) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.statusBanner.timer);
      ctx.font = "bold 15px 'Trebuchet MS', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = state.statusBanner.color;
      ctx.fillText(state.statusBanner.text, CONFIG.WIDTH / 2, CONFIG.ARENA.y + 32);
      ctx.restore();
    }

    ctx.textAlign = "center";
    ctx.font = "14px Georgia, serif";
    ctx.fillStyle = "rgba(243, 230, 207, 0.78)";
    ctx.fillText(
      "WASD / Arrows / Mouse: Move  •  Space / Q / E / Click: Cycle Filament  •  Touch or Click Node to Match  •  Esc: Menu",
      CONFIG.WIDTH / 2,
      CONFIG.HEIGHT - 26
    );
  }

  function drawKilnZones() {
    if (state.screen !== SCREENS.PLAYING || !state.kilnZones.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsedTime * 7);
    let anyUnstable = false;

    for (const zone of state.kilnZones) {
      const range = zone.max - zone.min;
      const ratio = Math.max(0, Math.min(1, (zone.temp - zone.min) / range));
      const safeBottomRatio = (zone.safeMin - zone.min) / range;
      const safeTopRatio = (zone.safeMax - zone.min) / range;

      if (zone.status !== "safe") anyUnstable = true;

      // Gauge background tube
      ctx.fillStyle = "rgba(18, 12, 9, 0.92)";
      ctx.strokeStyle =
        zone.status === "overheat"
          ? `rgba(255, 92, 92, ${0.65 + pulse * 0.35})`
          : zone.status === "warning"
          ? "#f3c46b"
          : "#b88a44";
      ctx.lineWidth = zone.status === "overheat" ? 3 : 2;
      ctx.beginPath();
      ctx.roundRect(zone.x, zone.y, zone.width, zone.height, 8);
      ctx.fill();
      ctx.stroke();

      // Safe temperature band highlight
      const safeY = zone.y + zone.height * (1 - safeTopRatio);
      const safeH = zone.height * (safeTopRatio - safeBottomRatio);
      ctx.fillStyle = "rgba(66, 198, 138, 0.22)";
      ctx.fillRect(zone.x + 2, safeY, zone.width - 4, safeH);

      // Active fill bar
      const fillH = Math.max(6, (zone.height - 6) * ratio);
      const fillY = zone.y + zone.height - 3 - fillH;
      const barColor =
        zone.status === "overheat"
          ? "#ff5a5a"
          : zone.status === "warning"
          ? "#f4c542"
          : "#42c68a";
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.roundRect(zone.x + 4, fillY, zone.width - 8, fillH, 5);
      ctx.fill();

      // Labels
      ctx.textAlign = "center";
      ctx.font = "bold 11px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = "#f3e6cf";
      ctx.fillText(zone.label, zone.x + zone.width / 2, zone.y - 10);

      ctx.font = "bold 13px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = barColor;
      ctx.fillText(`${Math.round(zone.temp)}°C`, zone.x + zone.width / 2, zone.y + zone.height + 18);

      if (zone.status !== "safe") {
        ctx.font = "bold 10px 'Trebuchet MS', sans-serif";
        ctx.fillStyle = zone.status === "overheat" ? "#ff6b6b" : "#f4c542";
        ctx.fillText(
          zone.status === "overheat" ? "OVERHEAT!" : "WARM",
          zone.x + zone.width / 2,
          zone.y + zone.height + 33
        );
      }

      // Fragile core condition indicator
      const coreX = zone.x + zone.width / 2;
      const coreY = zone.y + zone.height + 58;
      const coreScale = zone.coreMelting ? 1 - zone.meltProgress * 0.65 : 1;
      const coreColor =
        zone.coreMelting || zone.coreIntegrity < 35
          ? "#ff5a5a"
          : zone.coreIntegrity < 70
          ? "#f4c542"
          : "#78e8ff";

      ctx.save();
      ctx.translate(coreX, coreY + (zone.coreMelting ? zone.meltProgress * 8 : 0));
      ctx.scale(coreScale, coreScale + (zone.coreMelting ? zone.meltProgress * 0.45 : 0));
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = "center";
      ctx.font = "10px 'Trebuchet MS', sans-serif";
      ctx.fillStyle = "rgba(243, 230, 207, 0.8)";
      ctx.fillText(
        `Core ${Math.round(zone.coreIntegrity)}%`,
        coreX,
        coreY + 23
      );
    }

    // Subtle unstable-temperature border glow around the arena
    if (anyUnstable) {
      const a = CONFIG.ARENA;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 76, 76, ${0.22 + pulse * 0.28})`;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(a.x + 4, a.y + 4, a.width - 8, a.height - 8, 6);
      ctx.stroke();
      ctx.restore();
    }
    if (state.levelComplete) {
      ctx.save();
      ctx.fillStyle = "rgba(10, 16, 12, 0.76)";
      ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

      ctx.textAlign = "center";
      ctx.fillStyle = "#6ee7a8";
      ctx.font = "bold 46px Georgia, serif";
      ctx.fillText(`LEVEL ${state.level.id} COMPLETE!`, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 38);

      ctx.fillStyle = "#f6ead4";
      ctx.font = "19px 'Trebuchet MS', sans-serif";
      ctx.fillText(
        `You completed ${state.matchesCompleted}/${state.level.targetMatches} matches and kept the kilns safe.`,
        CONFIG.WIDTH / 2,
        CONFIG.HEIGHT / 2 + 8
      );

      ctx.fillStyle = "#f3c46b";
      ctx.font = "bold 20px 'Trebuchet MS', sans-serif";
      ctx.fillText(`Score: ${state.score}`, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 44);

      ctx.fillStyle = "rgba(246, 234, 212, 0.88)";
      ctx.font = "16px 'Trebuchet MS', sans-serif";
      const actionText =
        state.currentLevelIndex < LEVELS.length - 1
          ? "Press N or Enter for Level 2  •  R to Replay  •  Esc for Menu"
          : "Press R to Replay  •  Esc for Main Menu";
      ctx.fillText(actionText, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 84);
      ctx.restore();
    }

    if (state.gameOver) {
      ctx.save();
      ctx.fillStyle = "rgba(12, 6, 4, 0.72)";
      ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

      ctx.textAlign = "center";
      ctx.fillStyle = "#ff6b6b";
      ctx.font = "bold 48px Georgia, serif";
      ctx.fillText("CORE MELTED", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 36);

      ctx.fillStyle = "#f6ead4";
      ctx.font = "19px 'Trebuchet MS', sans-serif";
      ctx.fillText(state.gameOverReason, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 8);

      ctx.fillStyle = "#f3c46b";
      ctx.font = "bold 20px 'Trebuchet MS', sans-serif";
      ctx.fillText(`Final Score: ${state.score}`, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 44);

      ctx.fillStyle = "rgba(246, 234, 212, 0.85)";
      ctx.font = "16px 'Trebuchet MS', sans-serif";
      ctx.fillText("Press R or Enter to Retry  •  Esc for Main Menu", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 84);
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
    drawBackground();
    drawSideWeavingMachinesAndMaterials();
    drawLoomFrame();
    drawKilnZones();
    drawFilamentPaths();
    drawBumperWalls();
    drawPyrometerNodes();
    drawShuttle();
    drawEmbers();
    drawHUD();
  }

  // ---------------------------------------------------------------------------
  // Game Loop
  // ---------------------------------------------------------------------------
  function gameLoop(timestamp) {
    if (!state.running) return;

    if (state.lastTimestamp === 0) {
      state.lastTimestamp = timestamp;
    }

    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, CONFIG.MAX_DT);
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    window.requestAnimationFrame(gameLoop);
  }

  // ---------------------------------------------------------------------------
  // Initialization
  // ---------------------------------------------------------------------------
  function init() {
    configureCanvasResolution();
    state.embers = createEmbers();
    loadLevel(0);
    bindEvents();
    setScreen(SCREENS.MENU);
    state.running = true;
    window.requestAnimationFrame(gameLoop);
  }

  init();
})();
