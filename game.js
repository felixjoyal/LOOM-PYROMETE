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
  };

  const FILAMENT_PALETTE = {
    amber: { name: "Amber", hex: "#e89b3c", glow: "rgba(232, 155, 60, 0.45)" },
    crimson: { name: "Crimson", hex: "#d64545", glow: "rgba(214, 69, 69, 0.45)" },
    cobalt: { name: "Cobalt", hex: "#4a8fe7", glow: "rgba(74, 143, 231, 0.45)" },
    verdigris: { name: "Verdigris", hex: "#45b39d", glow: "rgba(69, 179, 157, 0.45)" },
  };

  // Architecture prepared for two playable levels
  const LEVELS = [
    {
      id: 1,
      name: "Apprentice Hearth",
      kilnCount: 3,
      filamentKeys: ["amber", "crimson", "cobalt"],
      targetBandDegrees: 35,
      shuttleSpeed: 280,
      ambientWarmth: 0.2,
    },
    {
      id: 2,
      name: "Master Tapestry Kiln",
      kilnCount: 4,
      filamentKeys: ["amber", "crimson", "cobalt", "verdigris"],
      targetBandDegrees: 22,
      shuttleSpeed: 390,
      ambientWarmth: 0.32,
    },
  ];

  // ---------------------------------------------------------------------------
  // Game State
  // ---------------------------------------------------------------------------
  const state = {
    running: false,
    lastTimestamp: 0,
    elapsedTime: 0,
    currentLevelIndex: 0,
    level: null,
    kilns: [],
    shuttle: {
      x: CONFIG.WIDTH / 2,
      y: 445,
      width: 116,
      height: 30,
      direction: 1,
      filamentKey: "amber",
    },
    input: {
      left: false,
      right: false,
    },
  };

  // ---------------------------------------------------------------------------
  // Canvas Setup & Responsive Scaling
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  function configureCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CONFIG.WIDTH * dpr;
    canvas.height = CONFIG.HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

  function loadLevel(index) {
    const safeIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    state.currentLevelIndex = safeIndex;
    state.level = LEVELS[safeIndex];
    state.kilns = createKilnsForLevel(state.level);
    state.shuttle.x = CONFIG.WIDTH / 2;
    state.shuttle.filamentKey = state.level.filamentKeys[0];
  }

  // ---------------------------------------------------------------------------
  // Input Handling
  // ---------------------------------------------------------------------------
  function bindEvents() {
    window.addEventListener("resize", configureCanvasResolution);

    window.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        state.input.left = true;
      } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        state.input.right = true;
      } else if (event.key === "1") {
        loadLevel(0);
      } else if (event.key === "2") {
        loadLevel(1);
      }
    });

    window.addEventListener("keyup", (event) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
        state.input.left = false;
      } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
        state.input.right = false;
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Update Logic (Foundation)
  // ---------------------------------------------------------------------------
  function update(dt) {
    state.elapsedTime += dt;

    // Basic shuttle preview motion (autonomous drift when idle, manual when keys held)
    const minX = CONFIG.LOOM_MARGIN_X + state.shuttle.width / 2 + 16;
    const maxX = CONFIG.WIDTH - CONFIG.LOOM_MARGIN_X - state.shuttle.width / 2 - 16;
    const moveDir = (state.input.right ? 1 : 0) - (state.input.left ? 1 : 0);

    if (moveDir !== 0) {
      state.shuttle.x += moveDir * state.level.shuttleSpeed * dt;
      state.shuttle.direction = moveDir;
    } else {
      state.shuttle.x += state.shuttle.direction * (state.level.shuttleSpeed * 0.35) * dt;
    }

    if (state.shuttle.x <= minX) {
      state.shuttle.x = minX;
      state.shuttle.direction = 1;
    } else if (state.shuttle.x >= maxX) {
      state.shuttle.x = maxX;
      state.shuttle.direction = -1;
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering Helpers
  // ---------------------------------------------------------------------------
  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
    grad.addColorStop(0, "#241913");
    grad.addColorStop(0.55, "#1b130e");
    grad.addColorStop(1, "#120c09");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // Subtle wooden loft beams
    ctx.fillStyle = "rgba(10, 6, 4, 0.35)";
    ctx.fillRect(0, 0, CONFIG.WIDTH, 76);
    ctx.fillRect(0, CONFIG.HEIGHT - 64, CONFIG.WIDTH, 64);

    // Warm skylight glow
    const glow = ctx.createRadialGradient(
      CONFIG.WIDTH / 2,
      160,
      40,
      CONFIG.WIDTH / 2,
      260,
      540
    );
    glow.addColorStop(0, `rgba(232, 168, 92, ${state.level.ambientWarmth})`);
    glow.addColorStop(1, "rgba(232, 168, 92, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  }

  function drawLoomFrame() {
    const left = CONFIG.LOOM_MARGIN_X;
    const width = CONFIG.WIDTH - CONFIG.LOOM_MARGIN_X * 2;
    const top = CONFIG.LOOM_TOP_Y;
    const bottom = CONFIG.LOOM_BOTTOM_Y;

    // Warp threads
    ctx.strokeStyle = "rgba(235, 214, 179, 0.16)";
    ctx.lineWidth = 1.5;
    const step = width / (CONFIG.WARP_COUNT - 1);
    for (let i = 0; i < CONFIG.WARP_COUNT; i++) {
      const x = left + i * step;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }

    // Timber loom crossbars
    ctx.fillStyle = "#3c281a";
    ctx.strokeStyle = "#8a6636";
    ctx.lineWidth = 2;

    ctx.fillRect(left - 24, top - 16, width + 48, 22);
    ctx.strokeRect(left - 24, top - 16, width + 48, 22);

    ctx.fillRect(left - 24, bottom - 6, width + 48, 22);
    ctx.strokeRect(left - 24, bottom - 6, width + 48, 22);

    // Side posts
    ctx.fillRect(left - 24, top - 16, 22, bottom - top + 32);
    ctx.strokeRect(left - 24, top - 16, 22, bottom - top + 32);

    ctx.fillRect(left + width + 2, top - 16, 22, bottom - top + 32);
    ctx.strokeRect(left + width + 2, top - 16, 22, bottom - top + 32);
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
        kiln.radius * (1.45 + pulse * 0.12)
      );
      halo.addColorStop(0, palette.glow);
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(kiln.x, kiln.y, kiln.radius * 1.6, 0, Math.PI * 2);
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

      // Placeholder pyrometer readout
      ctx.fillStyle = "#f3e6cf";
      ctx.font = "bold 15px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(`Kiln ${kiln.id}`, kiln.x, kiln.y + kiln.radius + 26);

      ctx.fillStyle = "rgba(243, 230, 207, 0.72)";
      ctx.font = "13px Georgia, serif";
      ctx.fillText(`${kiln.temperature}°C`, kiln.x, kiln.y + kiln.radius + 46);
    }
  }

  function drawShuttle() {
    const s = state.shuttle;
    const palette = FILAMENT_PALETTE[s.filamentKey];

    // Weft guide rail
    ctx.strokeStyle = "rgba(184, 138, 68, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(CONFIG.LOOM_MARGIN_X, s.y);
    ctx.lineTo(CONFIG.WIDTH - CONFIG.LOOM_MARGIN_X, s.y);
    ctx.stroke();

    // Shuttle body
    ctx.save();
    ctx.translate(s.x, s.y);

    ctx.fillStyle = "#5c3d28";
    ctx.strokeStyle = "#c99b52";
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
    ctx.roundRect(-22, -7, 44, 14, 6);
    ctx.fill();

    ctx.restore();
  }

  function drawHUD() {
    // Title
    ctx.fillStyle = "#f5e3c3";
    ctx.font = "bold 28px Georgia, serif";
    ctx.textAlign = "left";
    ctx.fillText("LOOM PYROMETER", 36, 48);

    // Active level badge
    ctx.textAlign = "right";
    ctx.font = "bold 18px Georgia, serif";
    ctx.fillStyle = "#e8be78";
    ctx.fillText(
      `Level ${state.level.id}: ${state.level.name}`,
      CONFIG.WIDTH - 36,
      46
    );

    // Footer status / controls hint
    ctx.textAlign = "center";
    ctx.font = "15px Georgia, serif";
    ctx.fillStyle = "rgba(243, 230, 207, 0.78)";
    ctx.fillText(
      "Foundation Ready  •  1280×720  •  Press A/D or Arrow Keys to test shuttle  •  Press 1 or 2 to preview levels",
      CONFIG.WIDTH / 2,
      CONFIG.HEIGHT - 26
    );
  }

  function render() {
    ctx.clearRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
    drawBackground();
    drawLoomFrame();
    drawKilnPorts();
    drawShuttle();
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
    bindEvents();
    loadLevel(0);
    state.running = true;
    window.requestAnimationFrame(gameLoop);
  }

  init();
})();
