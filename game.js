(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const timeLeftEl = document.getElementById("time-left");
  const waterLevelsEl = document.getElementById("water-levels");
  const pressureStatusEl = document.getElementById("pressure-status");
  const comboEl = document.getElementById("combo");
  const levelEl = document.getElementById("level");
  const inkFillEl = document.getElementById("ink-fill");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const startBtn = document.getElementById("start-btn");
  const levelSelectBtn = document.getElementById("level-select-btn");
  const menuBtn = document.getElementById("menu-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const restartBtn = document.getElementById("restart-btn");
  const muteBtn = document.getElementById("mute-btn");

  const LOGICAL_W = 960;
  const LOGICAL_H = 600;
  canvas.width = LOGICAL_W;
  canvas.height = LOGICAL_H;

  // Offscreen scroll parchment texture
  const parchmentCanvas = document.createElement("canvas");
  parchmentCanvas.width = LOGICAL_W;
  parchmentCanvas.height = LOGICAL_H;
  const pCtx = parchmentCanvas.getContext("2d");

  function buildScrollParchment() {
    // Base parchment gradient
    const grad = pCtx.createRadialGradient(
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.45,
      80,
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.5,
      LOGICAL_W * 0.75
    );
    grad.addColorStop(0, "#f8efd8");
    grad.addColorStop(0.65, "#ecd9b0");
    grad.addColorStop(1, "#cfa972");
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Paper grain & fibers
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * LOGICAL_W;
      const y = Math.random() * LOGICAL_H;
      const alpha = Math.random() * 0.045;
      pCtx.fillStyle =
        Math.random() > 0.5
          ? `rgba(82, 58, 30, ${alpha})`
          : `rgba(255, 252, 240, ${alpha})`;
      pCtx.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 2 + 1);
    }

    // Subtle alchemical / blueprint grid lines
    pCtx.save();
    pCtx.strokeStyle = "rgba(92, 66, 36, 0.07)";
    pCtx.lineWidth = 1;
    for (let x = 60; x < LOGICAL_W - 40; x += 60) {
      pCtx.beginPath();
      pCtx.moveTo(x, 28);
      pCtx.lineTo(x, LOGICAL_H - 28);
      pCtx.stroke();
    }
    for (let y = 60; y < LOGICAL_H - 40; y += 60) {
      pCtx.beginPath();
      pCtx.moveTo(28, y);
      pCtx.lineTo(LOGICAL_W - 28, y);
      pCtx.stroke();
    }
    pCtx.restore();

    // Scroll wooden rollers (left & right edges)
    const drawRoller = (x) => {
      const rGrad = pCtx.createLinearGradient(x - 14, 0, x + 14, 0);
      rGrad.addColorStop(0, "#4a321d");
      rGrad.addColorStop(0.4, "#8a623c");
      rGrad.addColorStop(1, "#3b2614");
      pCtx.fillStyle = rGrad;
      pCtx.fillRect(x - 12, 8, 24, LOGICAL_H - 16);
      pCtx.strokeStyle = "#24170c";
      pCtx.lineWidth = 2;
      pCtx.strokeRect(x - 12, 8, 24, LOGICAL_H - 16);
    };
    drawRoller(14);
    drawRoller(LOGICAL_W - 14);
  }
  buildScrollParchment();

  // Web Audio synthesizer
  let audioCtx = null;
  let muted = false;

  function playTone(freq, duration, type = "sine", gainVal = 0.05) {
    if (muted) return;
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioCtx = new AudioContext();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  // Laboratory layout
  const vessels = [
    { id: "left", x: 185, y: 430, w: 110, h: 120, level: 45, targetLevel: 75, targetReached: false },
    { id: "right", x: LOGICAL_W - 185, y: 430, w: 110, h: 120, level: 45, targetLevel: 75, targetReached: false },
  ];

  const gauge = {
    x: LOGICAL_W / 2,
    y: 445,
    radius: 52,
    pressure: 0.65, // 0..1
  };

  const clepsydraMachines = [
    { id: "left", x: 315, y: 505, gearAngle: 0, gateOpen: false, gateAnim: 0, gateX: 252, gateY: 505, alignment: -1, timingPhase: 0 },
    { id: "right", x: LOGICAL_W - 315, y: 505, gearAngle: 0, gateOpen: false, gateAnim: 0, gateX: LOGICAL_W - 252, gateY: 505, alignment: 1, timingPhase: 0.5 },
  ];

  // Game state
  let selectedStartLevel = 0; // 0 = Tutorial, 1..3 = Cycle 1..3
  const state = {
    running: false,
    paused: false,
    gameOver: false,
    isTutorial: true,
    score: 0,
    combo: 1,
    level: 1,
    ink: 100,
    maxInk: 100,
    spawnTimer: 0,
    elapsed: 0,
    timeLeft: 90,
    pipePulse: 0,
    strokes: [],
    activeStroke: null,
    drops: [],
    siphonDrops: [],
    siphonTimer: 0,
    inkSpills: [],
    spillTimer: 5,
    particles: [],
  };

  function resetGame() {
    state.running = true;
    state.paused = false;
    state.gameOver = false;
    state.isTutorial = selectedStartLevel === 0;
    state.score = 0;
    state.combo = 1;
    state.level = state.isTutorial ? 1 : selectedStartLevel;
    state.ink = 100;
    state.spawnTimer = 0.6;
    state.elapsed = state.isTutorial ? 0 : (selectedStartLevel - 1) * 20;
    state.timeLeft = state.isTutorial ? 120 : 90;
    state.strokes = [];
    state.activeStroke = null;
    state.drops = [];
    state.siphonDrops = [];
    state.siphonTimer = 0;
    state.inkSpills = [];
    state.spillTimer = 4.5;
    state.particles = [];
    vessels[0].level = 45;
    vessels[1].level = 45;
    vessels[0].targetReached = false;
    vessels[1].targetReached = false;
    clepsydraMachines[0].gateOpen = false;
    clepsydraMachines[1].gateOpen = false;
    clepsydraMachines[0].gateAnim = 0;
    clepsydraMachines[1].gateAnim = 0;
    clepsydraMachines[0].alignment = -1;
    clepsydraMachines[1].alignment = 1;
    gauge.pressure = 0.3;
    pauseBtn.textContent = "Pause";
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = Math.floor(state.score);
    timeLeftEl.textContent = `${Math.ceil(state.timeLeft)}s`;
    waterLevelsEl.textContent = state.isTutorial
      ? `${Math.ceil(vessels[0].level)}%`
      : `${Math.ceil(vessels[0].level)}% | ${Math.ceil(vessels[1].level)}%`;

    if (gauge.pressure >= 0.78) {
      pressureStatusEl.textContent = "Critical";
      pressureStatusEl.style.color = "#9e2a2b";
    } else if (gauge.pressure >= 0.58) {
      pressureStatusEl.textContent = "High";
      pressureStatusEl.style.color = "#b2760a";
    } else {
      pressureStatusEl.textContent = "Safe";
      pressureStatusEl.style.color = "#2e7d32";
    }

    comboEl.textContent = `x${state.combo}`;
    levelEl.textContent = state.isTutorial ? "Tutorial" : state.level;
    inkFillEl.style.width = `${Math.max(0, Math.min(100, (state.ink / state.maxInk) * 100))}%`;
  }

  function spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 120;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        radius: 1.5 + Math.random() * 3,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color,
      });
    }
  }

  function spawnDrop() {
    const isAsh = Math.random() < Math.min(0.42, 0.22 + state.level * 0.03);
    const x = 90 + Math.random() * (LOGICAL_W - 180);
    const speedY = (95 + Math.random() * 55) * (1 + (state.level - 1) * 0.08);
    state.drops.push({
      x,
      y: -18,
      vx: (Math.random() - 0.5) * 28,
      vy: speedY,
      radius: isAsh ? 11 : 10,
      type: isAsh ? "ash" : "gold",
    });
  }

  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * LOGICAL_W) / rect.width,
      y: ((e.clientY - rect.top) * LOGICAL_H) / rect.height,
    };
  }

  function toggleGate(index) {
    if (!state.running || state.paused) return;
    const m = clepsydraMachines[index];
    const v = vessels[index];
    if (!m || !v) return;

    // Require vessel to reach its target water level before opening the gate
    if (!m.gateOpen && v.level < v.targetLevel) {
      playTone(160, 0.14, "sawtooth", 0.05);
      spawnParticles(m.gateX, m.gateY, "#9e2a2b", 6);
      return;
    }

    m.gateOpen = !m.gateOpen;

    // Timing-based gate control: tighter window at higher cycles
    const halfWin = state.isTutorial ? 0.15 : Math.max(0.08, 0.15 - (state.level - 1) * 0.03);
    const inTimingWindow = Math.abs(m.timingPhase - 0.5) <= halfWin;
    if (inTimingWindow) {
      state.score += 30 * state.combo;
      state.combo = Math.min(8, state.combo + 1);
      spawnParticles(m.gateX, m.gateY, "#c28b22", 12);
      playTone(660, 0.12, "sine", 0.06);
    } else {
      state.combo = 1;
      gauge.pressure = Math.min(1, gauge.pressure + 0.1);
      spawnParticles(m.gateX, m.gateY, "#9e2a2b", 10);
      playTone(180, 0.14, "sawtooth", 0.05);
    }
  }

  function adjustAlignment(index, delta) {
    if (!state.running || state.paused) return;
    const m = clepsydraMachines[index];
    if (!m) return;
    m.alignment = Math.max(-2, Math.min(2, m.alignment + delta));
    playTone(m.alignment === 0 ? 587 : 360, 0.08, "sine", 0.05);
  }

  function startStroke(e) {
    if (!state.running || state.paused) return;
    const pos = getCanvasPos(e);

    // Check if player clicked a clepsydra gate valve
    for (let i = 0; i < clepsydraMachines.length; i++) {
      const m = clepsydraMachines[i];
      if (Math.hypot(pos.x - m.gateX, pos.y - m.gateY) <= 22) {
        toggleGate(i);
        return;
      }
      // Click on clepsydra machine gear to step alignment toward 0
      if (Math.hypot(pos.x - m.x, pos.y - m.y) <= 26) {
        const step = m.alignment === 0 ? 1 : -Math.sign(m.alignment);
        adjustAlignment(i, step);
        return;
      }
    }

    if (state.ink <= 2) return;
    state.activeStroke = {
      points: [{ x: pos.x, y: pos.y, width: 7 }],
      life: 4.5,
      maxLife: 4.5,
    };
  }

  function moveStroke(e) {
    if (!state.activeStroke || !state.running || state.paused) return;
    const pos = getCanvasPos(e);
    const pts = state.activeStroke.points;
    const last = pts[pts.length - 1];
    const dist = Math.hypot(pos.x - last.x, pos.y - last.y);
    if (dist < 4) return;

    const inkCost = dist * 0.09;
    if (state.ink < inkCost) {
      endStroke();
      return;
    }

    state.ink -= inkCost;
    const width = Math.max(3, Math.min(10, 9 - dist * 0.12));
    pts.push({ x: pos.x, y: pos.y, width });
  }

  function endStroke() {
    if (state.activeStroke && state.activeStroke.points.length > 1) {
      state.strokes.push(state.activeStroke);
    }
    state.activeStroke = null;
  }

  canvas.addEventListener("pointerdown", startStroke);
  canvas.addEventListener("pointermove", moveStroke);
  window.addEventListener("pointerup", endStroke);

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (key === "1" || key === "q" || key === "a" || e.key === "ArrowLeft") {
      toggleGate(0);
    } else if (key === "2" || key === "e" || key === "d" || e.key === "ArrowRight") {
      toggleGate(1);
    } else if (key === "z") {
      adjustAlignment(0, -1);
    } else if (key === "x") {
      adjustAlignment(0, 1);
    } else if (key === "n") {
      adjustAlignment(1, -1);
    } else if (key === "m") {
      adjustAlignment(1, 1);
    } else if (key === " " || key === "p") {
      if (!state.running) return;
      e.preventDefault();
      state.paused = !state.paused;
      pauseBtn.textContent = state.paused ? "Resume" : "Pause";
    } else if (key === "r") {
      overlay.classList.add("hidden");
      resetGame();
    }
  });

  function collideCircleWithStroke(circle, stroke, bounceScale = 0.88) {
    const pts = stroke.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lenSq = abx * abx + aby * aby;
      if (lenSq === 0) continue;

      let t = ((circle.x - a.x) * abx + (circle.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + t * abx;
      const cy = a.y + t * aby;
      const dist = Math.hypot(circle.x - cx, circle.y - cy);

      if (dist <= circle.radius + 4) {
        const len = Math.sqrt(lenSq);
        let nx = -aby / len;
        let ny = abx / len;
        if (circle.vx * nx + circle.vy * ny > 0) {
          nx = -nx;
          ny = -ny;
        }
        const dot = circle.vx * nx + circle.vy * ny;
        circle.vx = (circle.vx - 2 * dot * nx) * bounceScale;
        circle.vy = (circle.vy - 2 * dot * ny) * bounceScale;
        circle.x = cx + nx * (circle.radius + 5);
        circle.y = cy + ny * (circle.radius + 5);
        return true;
      }
    }
    return false;
  }

  function update(dt) {
    if (!state.running || state.paused) return;

    state.elapsed += dt;
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    state.level = 1 + Math.floor(state.elapsed / 20);
    state.pipePulse = (state.pipePulse + dt * (45 + state.level * 18)) % 40;

    // Passive ink regen & vessel drain (closed gates hold water in)
    state.ink = Math.min(state.maxInk, state.ink + dt * 11);
    const drain = dt * (state.isTutorial ? 1.1 : 2.2 + state.level * 0.3);
    if (clepsydraMachines[0].gateOpen) vessels[0].level -= drain;
    if (!state.isTutorial && clepsydraMachines[1].gateOpen) vessels[1].level -= drain;

    // Central pressure gauge increases when water flow is poorly managed:
    // - misaligned clepsydra machines
    // - imbalance between left & right vessels
    const misalignment = Math.abs(clepsydraMachines[0].alignment) + Math.abs(clepsydraMachines[1].alignment);
    const vesselImbalance = Math.abs(vessels[0].level - vessels[1].level) / 100;
    const pressureRise = (misalignment * 0.025 + vesselImbalance * 0.06) * dt;
    const pressureRelief = (misalignment === 0 ? 0.045 : 0.01) * dt;
    gauge.pressure = Math.max(0.1, Math.min(1, gauge.pressure + pressureRise - pressureRelief));

    // Rotate clepsydra machine gears when their gate is open
    const gearSpeed = 0.6 + gauge.pressure * 2.2;
    if (clepsydraMachines[0].gateOpen) clepsydraMachines[0].gearAngle += dt * gearSpeed;
    if (clepsydraMachines[1].gateOpen) clepsydraMachines[1].gearAngle -= dt * gearSpeed;

    // Advance timing-based gate pulse & smooth gate movement animation
    const pulseSpeed = state.isTutorial ? 0.5 : 0.55 + (state.level - 1) * 0.15;
    clepsydraMachines.forEach((m) => {
      m.timingPhase = (m.timingPhase + dt * pulseSpeed) % 1;
      const targetAnim = m.gateOpen ? 1 : 0;
      m.gateAnim += (targetAnim - m.gateAnim) * Math.min(1, dt * 12);
    });

    // Water-drip siphon system: faster drips at higher cycles
    state.siphonTimer -= dt;
    if (state.siphonTimer <= 0) {
      state.siphonTimer = Math.max(0.22, 0.45 - (state.level - 1) * 0.08);
      clepsydraMachines.forEach((m, idx) => {
        if (m.gateOpen) {
          state.siphonDrops.push({
            vesselIndex: idx,
            x: vessels[idx].x + (idx === 0 ? 18 : -18),
            y: vessels[idx].y - 14,
            vy: 60,
          });
        }
      });
    }

    for (let i = state.siphonDrops.length - 1; i >= 0; i--) {
      const sd = state.siphonDrops[i];
      sd.vy += 260 * dt;
      sd.y += sd.vy * dt;
      const v = vessels[sd.vesselIndex];
      const waterSurfaceY = v.y + v.h - (v.h - 10) * Math.max(0, Math.min(1, v.level / 100)) - 3;
      if (sd.y >= waterSurfaceY) {
        const alignEfficiency = 1 - Math.abs(clepsydraMachines[sd.vesselIndex].alignment) * 0.35;
        v.level = Math.min(100, v.level + 1.6 * Math.max(0.2, alignEfficiency));
        spawnParticles(sd.x, waterSurfaceY, "rgba(110, 195, 225, 0.9)", 4);
        playTone(880 + Math.random() * 140, 0.045, "sine", 0.025);
        state.siphonDrops.splice(i, 1);
      }
    }

    // Spawn drops
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnDrop();
      state.spawnTimer = Math.max(0.38, 1.25 - state.level * 0.08);
    }

    // Spawn & update moving ink spills that block paths (more frequent in higher cycles)
    if (!state.isTutorial) {
      state.spillTimer -= dt;
      if (state.spillTimer <= 0 && state.inkSpills.length < 3 + state.level) {
        state.spillTimer = Math.max(2.2, 6.5 - state.level * 1.1);
        const fromLeft = Math.random() < 0.5;
        state.inkSpills.push({
          x: fromLeft ? 50 : LOGICAL_W - 50,
          y: 120 + Math.random() * 210,
          vx: (fromLeft ? 1 : -1) * (22 + Math.random() * 18 + state.level * 3),
          vy: (Math.random() - 0.5) * 14,
          radius: 22,
          maxRadius: 34 + Math.min(14, state.level * 2),
          life: 14,
        });
      }
    }

    for (let i = state.inkSpills.length - 1; i >= 0; i--) {
      const sp = state.inkSpills[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.radius = Math.min(sp.maxRadius, sp.radius + dt * 2.2);
      sp.life -= dt;
      if (sp.x < 40 || sp.x > LOGICAL_W - 40) sp.vx *= -1;
      if (sp.y < 90 || sp.y > 380) sp.vy *= -1;

      // Ink spills bounce off player-drawn ink strokes (obstacles)
      for (const s of state.strokes) {
        if (collideCircleWithStroke(sp, s, 0.95)) {
          playTone(150, 0.06, "sine", 0.03);
          break;
        }
      }

      if (sp.life <= 0) state.inkSpills.splice(i, 1);
    }

    // Age strokes
    for (let i = state.strokes.length - 1; i >= 0; i--) {
      state.strokes[i].life -= dt;
      if (state.strokes[i].life <= 0) state.strokes.splice(i, 1);
    }

    // Update drops
    for (let i = state.drops.length - 1; i >= 0; i--) {
      const d = state.drops[i];
      d.vy += 120 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (d.x < d.radius + 26) {
        d.x = d.radius + 26;
        d.vx = Math.abs(d.vx) * 0.8;
      } else if (d.x > LOGICAL_W - d.radius - 26) {
        d.x = LOGICAL_W - d.radius - 26;
        d.vx = -Math.abs(d.vx) * 0.8;
      }

      // Split-lane central divider in Cycle 2+
      if (!state.isTutorial && state.level >= 2 && d.y >= 70 && d.y <= 370) {
        const midX = LOGICAL_W / 2;
        if (Math.abs(d.x - midX) < d.radius + 5) {
          d.x = d.x < midX ? midX - d.radius - 5 : midX + d.radius + 5;
          d.vx = -d.vx * 0.85;
        }
      }

      // Stroke collision
      for (const s of state.strokes) {
        if (collideCircleWithStroke(d, s)) {
          if (d.type === "ash") {
            spawnParticles(d.x, d.y, "#9e2a2b", 12);
            playTone(220, 0.12, "triangle", 0.05);
            state.score += 15 * state.combo;
            state.drops.splice(i, 1);
            d.removed = true;
          } else {
            playTone(520, 0.08, "sine", 0.04);
          }
          break;
        }
      }
      if (d.removed) continue;

      // Collide with moving ink spills (absorbs Golden Drops)
      if (d.type === "gold") {
        let absorbed = false;
        for (const sp of state.inkSpills) {
          if (Math.hypot(d.x - sp.x, d.y - sp.y) <= sp.radius + d.radius) {
            spawnParticles(d.x, d.y, "#1e1a16", 10);
            playTone(190, 0.1, "triangle", 0.04);
            state.combo = 1;
            state.drops.splice(i, 1);
            absorbed = true;
            break;
          }
        }
        if (absorbed) continue;
      }

      // Check vessel catch
      let caught = false;
      for (const v of vessels) {
        if (
          d.x >= v.x - v.w / 2 &&
          d.x <= v.x + v.w / 2 &&
          d.y >= v.y - 8 &&
          d.y <= v.y + v.h
        ) {
          if (d.type === "gold") {
            v.level = Math.min(100, v.level + 12);
            state.ink = Math.min(state.maxInk, state.ink + 8);
            state.score += 25 * state.combo;
            state.combo = Math.min(8, state.combo + 1);
            spawnParticles(d.x, d.y, "#2e7d9b", 14);
            playTone(660, 0.15, "sine", 0.06);
          } else {
            v.level -= 16;
            state.combo = 1;
            spawnParticles(d.x, d.y, "#9e2a2b", 16);
            playTone(130, 0.2, "sawtooth", 0.06);
          }
          state.drops.splice(i, 1);
          caught = true;
          break;
        }
      }
      if (caught) continue;

      if (d.y > LOGICAL_H + 20) {
        if (d.type === "gold") state.combo = 1;
        state.drops.splice(i, 1);
      }
    }

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    // Visual feedback when a vessel reaches its target water level
    for (const v of vessels) {
      if (!v.targetReached && v.level >= v.targetLevel) {
        v.targetReached = true;
        spawnParticles(v.x, v.y + 20, "#2e7d32", 18);
        playTone(740, 0.16, "sine", 0.06);
      } else if (v.level < v.targetLevel) {
        v.targetReached = false;
      }
    }

    // Cycle completion: match target water level(s) without reaching critical pressure
    const targetMet = state.isTutorial
      ? vessels[0].level >= vessels[0].targetLevel
      : vessels[0].level >= vessels[0].targetLevel &&
        vessels[1].level >= vessels[1].targetLevel;

    if (targetMet && gauge.pressure < 0.78) {
      state.running = false;
      playTone(784, 0.22, "sine", 0.07);
      const completedLabel = state.isTutorial ? "Tutorial" : `Cycle ${state.level}`;
      overlayTitle.textContent = `Victory — ${completedLabel} Complete!`;
      overlayDesc.innerHTML = `Both target water levels matched safely without overpressure!<br>Final Score: <strong>${Math.floor(state.score)}</strong>`;
      selectedStartLevel = state.isTutorial ? 1 : Math.min(3, state.level + 1);
      levelSelectBtn.textContent = `Level: Cycle ${selectedStartLevel}`;
      startBtn.textContent = `Start Cycle ${selectedStartLevel}`;
      menuBtn.classList.remove("hidden");
      overlay.classList.remove("hidden");
    }

    // Game over if either vessel runs dry, central pressure ruptures, or time runs out
    if (vessels[0].level <= 0 || vessels[1].level <= 0 || gauge.pressure >= 0.98 || state.timeLeft <= 0) {
      vessels[0].level = Math.max(0, vessels[0].level);
      vessels[1].level = Math.max(0, vessels[1].level);
      state.running = false;
      state.gameOver = true;
      overlayTitle.textContent =
        state.timeLeft <= 0
          ? "Failure — Time Expired!"
          : gauge.pressure >= 0.98
          ? "Failure — Central Gauge Overpressure!"
          : "Failure — Vessel Ran Dry!";
      overlayDesc.innerHTML =
        (state.timeLeft <= 0
          ? "The cycle timer ran out before both vessels were stabilized."
          : gauge.pressure >= 0.98
          ? "Poorly managed flow or mistimed gates caused a pressure rupture."
          : "A target water vessel drained completely.") +
        `<br>Final Score: <strong>${Math.floor(state.score)}</strong> &bull; Reached Cycle <strong>${state.level}</strong>`;
      startBtn.textContent = "Restart Level";
      menuBtn.classList.remove("hidden");
      overlay.classList.remove("hidden");
    }

    updateHUD();
  }

  function drawWaterPipes() {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Outer pipe casing
    ctx.strokeStyle = "#3a2c1e";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(vessels[0].x + 55, 505);
    ctx.lineTo(gauge.x, 505);
    ctx.lineTo(gauge.x, gauge.y + gauge.radius - 4);
    ctx.moveTo(vessels[1].x - 55, 505);
    ctx.lineTo(gauge.x, 505);
    ctx.stroke();

    // Inner water channel (left side flows only when left gate is open)
    if (clepsydraMachines[0].gateOpen) {
      ctx.strokeStyle = "rgba(62, 138, 168, 0.72)";
      ctx.lineWidth = 7;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -state.pipePulse;
      ctx.beginPath();
      ctx.moveTo(vessels[0].x + 55, 505);
      ctx.lineTo(gauge.x, 505);
      ctx.stroke();
    }

    // Inner water channel (right side flows only when right gate is open)
    if (clepsydraMachines[1].gateOpen) {
      ctx.strokeStyle = "rgba(62, 138, 168, 0.72)";
      ctx.lineWidth = 7;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = state.pipePulse;
      ctx.beginPath();
      ctx.moveTo(vessels[1].x - 55, 505);
      ctx.lineTo(gauge.x, 505);
      ctx.stroke();
    }
    ctx.restore();

    // Siphon tubes arching from clepsydra machines into the top of each vessel
    clepsydraMachines.forEach((m, idx) => {
      const v = vessels[idx];
      const nozzleX = v.x + (idx === 0 ? 18 : -18);
      const nozzleY = v.y - 16;
      ctx.save();
      ctx.strokeStyle = "#3a2c1e";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - 18);
      ctx.quadraticCurveTo((m.x + nozzleX) / 2, v.y - 68, nozzleX, nozzleY);
      ctx.stroke();

      if (m.gateOpen) {
        ctx.strokeStyle = "rgba(74, 158, 188, 0.8)";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = -state.pipePulse;
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawWaterVessel(v) {
    const left = v.x - v.w / 2;
    const top = v.y;
    ctx.save();

    // Vessel glass body
    ctx.fillStyle = "rgba(255, 250, 236, 0.45)";
    ctx.fillRect(left, top, v.w, v.h);

    // Water fill with animated surface wave
    const ratio = Math.max(0, Math.min(1, v.level / 100));
    const fillH = (v.h - 10) * ratio;
    const waterTop = top + v.h - fillH - 3;

    if (fillH > 1) {
      const waterGrad = ctx.createLinearGradient(0, waterTop, 0, top + v.h);
      waterGrad.addColorStop(0, "rgba(74, 158, 188, 0.85)");
      waterGrad.addColorStop(1, "rgba(38, 96, 124, 0.92)");
      ctx.fillStyle = waterGrad;

      ctx.beginPath();
      ctx.moveTo(left + 4, top + v.h - 3);
      ctx.lineTo(left + 4, waterTop);
      for (let wx = 4; wx <= v.w - 4; wx += 8) {
        const wave = Math.sin(state.elapsed * 4 + wx * 0.12 + (v.id === "left" ? 0 : 2)) * 2.2;
        ctx.lineTo(left + wx, waterTop + wave);
      }
      ctx.lineTo(left + v.w - 4, top + v.h - 3);
      ctx.closePath();
      ctx.fill();

      // Surface meniscus highlight
      ctx.strokeStyle = "rgba(220, 246, 255, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let wx = 4; wx <= v.w - 4; wx += 8) {
        const wave = Math.sin(state.elapsed * 4 + wx * 0.12 + (v.id === "left" ? 0 : 2)) * 2.2;
        if (wx === 4) ctx.moveTo(left + wx, waterTop + wave);
        else ctx.lineTo(left + wx, waterTop + wave);
      }
      ctx.stroke();
    }

    // Ink-drawn vessel outline
    ctx.strokeStyle = "#231c15";
    ctx.lineWidth = 3.5;
    ctx.strokeRect(left, top, v.w, v.h);

    // Measurement ticks
    ctx.strokeStyle = "rgba(35, 28, 21, 0.45)";
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) {
      const ty = top + (v.h / 5) * i;
      ctx.beginPath();
      ctx.moveTo(left + 4, ty);
      ctx.lineTo(left + 16, ty);
      ctx.stroke();
    }

    // Target water level line
    const targetY = top + v.h - (v.h - 10) * (v.targetLevel / 100) - 3;
    ctx.save();
    ctx.strokeStyle = v.level >= v.targetLevel ? "#2e7d32" : "#c28b22";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(left + 2, targetY);
    ctx.lineTo(left + v.w - 2, targetY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#2c2218";
    ctx.font = "bold 12px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.ceil(v.level)}% / ${v.targetLevel}%`, v.x, top + v.h + 18);
    ctx.restore();
  }

  function drawClepsydraMachine(m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.gearAngle);

    // Gear teeth
    ctx.fillStyle = "#8a6838";
    ctx.strokeStyle = "#231c15";
    ctx.lineWidth = 2;
    const teeth = 8;
    for (let i = 0; i < teeth; i++) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / teeth);
      ctx.fillRect(-4, -24, 8, 10);
      ctx.strokeRect(-4, -24, 8, 10);
      ctx.restore();
    }

    // Gear hub
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = "#cfa76b";
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#231c15";
    ctx.fill();
    ctx.restore();

    // Draw interactive sluice gate valve on the pipe
    ctx.save();
    ctx.translate(m.gateX, m.gateY);

    // Timing-based pulse ring around gate
    const halfWin = state.isTutorial ? 0.15 : Math.max(0.08, 0.15 - (state.level - 1) * 0.03);
    const inWindow = Math.abs(m.timingPhase - 0.5) <= halfWin;
    const ringRadius = 17 + Math.sin(m.timingPhase * Math.PI) * 7;
    ctx.beginPath();
    ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = inWindow ? "rgba(46, 125, 50, 0.85)" : "rgba(194, 139, 34, 0.45)";
    ctx.lineWidth = inWindow ? 3 : 1.5;
    ctx.stroke();

    ctx.fillStyle = m.gateOpen ? "#2e7d9b" : "#9e2a2b";
    ctx.strokeStyle = "#231c15";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gate bar smoothly rotates between vertical (SHUT) and horizontal (OPEN)
    ctx.save();
    ctx.rotate((1 - m.gateAnim) * (Math.PI / 2));
    ctx.strokeStyle = "#f8efd8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.stroke();
    ctx.restore();

    // Keybind & state label
    ctx.fillStyle = "#2c2218";
    ctx.font = "bold 11px Georgia, serif";
    ctx.textAlign = "center";
    const keyLabel = m.id === "left" ? "[1]" : "[2]";
    ctx.fillText(`${keyLabel} ${m.gateOpen ? "OPEN" : "SHUT"}`, 0, -20);
    ctx.restore();

    // Alignment indicator above clepsydra machine
    ctx.save();
    ctx.translate(m.x, m.y - 34);
    ctx.fillStyle = m.alignment === 0 ? "#2e7d32" : "#9e2a2b";
    ctx.font = "bold 11px Georgia, serif";
    ctx.textAlign = "center";
    const alignKeys = m.id === "left" ? "[Z/X]" : "[N/M]";
    const alignText = m.alignment === 0 ? "ALIGNED" : `TILT ${m.alignment > 0 ? "+" : ""}${m.alignment}`;
    ctx.fillText(`${alignKeys} ${alignText}`, 0, 0);
    ctx.restore();
  }

  function drawPressureGauge() {
    const { x, y, radius, pressure } = gauge;
    ctx.save();

    // Outer brass/ink bezel (pulses crimson when pressure is critical)
    const isCritical = pressure >= 0.78;
    const isWarning = pressure >= 0.58 && !isCritical;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#f4e7c6";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle =
      isCritical && Math.sin(state.elapsed * 10) > 0 ? "#9e2a2b" : "#3a2c1e";
    ctx.stroke();

    // Colored pressure zone arcs (Green -> Yellow -> Red)
    const startAng = Math.PI * 0.75;
    const totalAng = Math.PI * 1.5;
    const zones = [
      { from: 0, to: 0.55, color: "#2e7d32" },
      { from: 0.55, to: 0.8, color: "#d49a2a" },
      { from: 0.8, to: 1.0, color: "#9e2a2b" },
    ];
    for (const z of zones) {
      ctx.beginPath();
      ctx.arc(
        x,
        y,
        radius - 9,
        startAng + totalAng * z.from,
        startAng + totalAng * z.to
      );
      ctx.strokeStyle = z.color;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // Tick marks
    for (let i = 0; i <= 10; i++) {
      const ang = startAng + (totalAng * i) / 10;
      const inner = radius - 14;
      const outer = radius - 5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * inner, y + Math.sin(ang) * inner);
      ctx.lineTo(x + Math.cos(ang) * outer, y + Math.sin(ang) * outer);
      ctx.lineWidth = i % 5 === 0 ? 2.5 : 1.2;
      ctx.strokeStyle = "#231c15";
      ctx.stroke();
    }

    // Needle
    const needleAngle = Math.PI * 0.75 + Math.PI * 1.5 * pressure;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(
      x + Math.cos(needleAngle) * (radius - 14),
      y + Math.sin(needleAngle) * (radius - 14)
    );
    ctx.strokeStyle = "#9e2a2b";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Center cap
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#231c15";
    ctx.fill();

    ctx.fillStyle = "#3a2c1e";
    ctx.font = "bold 11px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("PRESSURE", x, y + 26);

    // Warning banner when pressure approaches critical limit
    if (isCritical) {
      ctx.fillStyle = "#9e2a2b";
      ctx.font = "bold 13px Georgia, serif";
      ctx.fillText("CRITICAL PRESSURE!", x, y - radius - 10);
    } else if (isWarning) {
      ctx.fillStyle = "#b2760a";
      ctx.font = "bold 12px Georgia, serif";
      ctx.fillText("HIGH PRESSURE", x, y - radius - 10);
    }
    ctx.restore();
  }

  function drawStroke(stroke) {
    const pts = stroke.points;
    if (pts.length < 2) return;
    const alpha = Math.max(0, Math.min(1, stroke.life / stroke.maxLife));
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = `rgba(24, 20, 16, ${0.88 * alpha})`;

    for (let i = 0; i < pts.length - 1; i++) {
      ctx.lineWidth = pts[i].width;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.drawImage(parchmentCanvas, 0, 0);

    drawWaterPipes();
    const activeMachines = state.isTutorial ? [clepsydraMachines[0]] : clepsydraMachines;
    const activeVessels = state.isTutorial ? [vessels[0]] : vessels;
    for (const m of activeMachines) drawClepsydraMachine(m);
    for (const v of activeVessels) drawWaterVessel(v);
    drawPressureGauge();

    // Split-lane divider for Cycle 2+ (challenging parchment studio)
    if (!state.isTutorial && state.level >= 2) {
      ctx.save();
      ctx.strokeStyle = "#3a2c1e";
      ctx.lineWidth = 6;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.moveTo(LOGICAL_W / 2, 70);
      ctx.lineTo(LOGICAL_W / 2, 370);
      ctx.stroke();
      ctx.restore();
    }

    if (state.isTutorial) {
      ctx.save();
      ctx.fillStyle = "rgba(44, 34, 24, 0.85)";
      ctx.font = "bold 14px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(
        "Tutorial: Draw ink strokes to fill the vessel to 75%, then press [1] or click the gate on the green ring!",
        LOGICAL_W / 2,
        36
      );
      ctx.restore();
    }

    for (const s of state.strokes) drawStroke(s);
    if (state.activeStroke) drawStroke(state.activeStroke);

    // Moving ink spills
    for (const sp of state.inkSpills) {
      ctx.save();
      const alpha = Math.min(0.85, sp.life / 2);
      ctx.fillStyle = `rgba(22, 18, 14, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(60, 45, 30, ${alpha * 0.6})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Siphon droplets dripping into vessels
    for (const sd of state.siphonDrops) {
      ctx.save();
      ctx.fillStyle = "rgba(74, 158, 188, 0.92)";
      ctx.strokeStyle = "#234e63";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sd.x, sd.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const d of state.drops) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      if (d.type === "gold") {
        ctx.fillStyle = "#d49a2a";
        ctx.strokeStyle = "#5c3d0c";
      } else {
        ctx.fillStyle = "#9e2a2b";
        ctx.strokeStyle = "#2a0c0c";
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Critical pressure warning vignette animation
    if (state.running && gauge.pressure >= 0.78) {
      const pulse = (Math.sin(state.elapsed * 8) * 0.5 + 0.5) * 0.25;
      ctx.save();
      ctx.strokeStyle = `rgba(158, 42, 43, ${0.25 + pulse})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, LOGICAL_W - 14, LOGICAL_H - 14);
      ctx.restore();
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  levelSelectBtn.addEventListener("click", () => {
    selectedStartLevel = (selectedStartLevel + 1) % 4; // 0: Tutorial, 1..3: Cycle 1..3
    levelSelectBtn.textContent =
      selectedStartLevel === 0 ? "Level: Tutorial" : `Level: Cycle ${selectedStartLevel}`;
  });

  startBtn.addEventListener("click", () => {
    overlay.classList.add("hidden");
    menuBtn.classList.add("hidden");
    resetGame();
  });

  menuBtn.addEventListener("click", () => {
    state.running = false;
    state.paused = false;
    overlayTitle.textContent = "Ink-Stroke Clepsydra";
    overlayDesc.innerHTML =
      "Draw calligraphic ink strokes on the scroll parchment laboratory to guide <strong>Golden Drops</strong> into the two water vessels and deflect <strong>Ash Embers</strong> away.";
    startBtn.textContent = "Start Game";
    menuBtn.classList.add("hidden");
    overlay.classList.remove("hidden");
  });

  pauseBtn.addEventListener("click", () => {
    if (!state.running) return;
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  });

  restartBtn.addEventListener("click", () => {
    overlay.classList.add("hidden");
    resetGame();
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On";
  });

  render();
  requestAnimationFrame(loop);
})();
