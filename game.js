(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const comboEl = document.getElementById("combo");
  const levelEl = document.getElementById("level");
  const inkFillEl = document.getElementById("ink-fill");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const startBtn = document.getElementById("start-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const muteBtn = document.getElementById("mute-btn");

  const LOGICAL_W = 960;
  const LOGICAL_H = 600;
  canvas.width = LOGICAL_W;
  canvas.height = LOGICAL_H;

  // Offscreen parchment texture for crisp 60fps rendering
  const parchmentCanvas = document.createElement("canvas");
  parchmentCanvas.width = LOGICAL_W;
  parchmentCanvas.height = LOGICAL_H;
  const pCtx = parchmentCanvas.getContext("2d");

  function buildParchmentTexture() {
    const grad = pCtx.createRadialGradient(
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.45,
      60,
      LOGICAL_W * 0.5,
      LOGICAL_H * 0.5,
      LOGICAL_W * 0.72
    );
    grad.addColorStop(0, "#f7eed6");
    grad.addColorStop(0.65, "#ecdab2");
    grad.addColorStop(1, "#d5bc89");
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle paper grain & fibers
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * LOGICAL_W;
      const y = Math.random() * LOGICAL_H;
      const alpha = Math.random() * 0.045;
      pCtx.fillStyle = Math.random() > 0.5 ? `rgba(82, 58, 30, ${alpha})` : `rgba(255, 252, 240, ${alpha})`;
      pCtx.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 2 + 1);
    }

    // Faint calligraphic measurement rings (clepsydra motif)
    pCtx.save();
    pCtx.strokeStyle = "rgba(92, 66, 36, 0.09)";
    pCtx.lineWidth = 1;
    for (let r = 120; r <= 360; r += 80) {
      pCtx.beginPath();
      pCtx.arc(LOGICAL_W / 2, LOGICAL_H * 0.84, r, Math.PI, 0);
      pCtx.stroke();
    }
    pCtx.restore();
  }
  buildParchmentTexture();

  // Simple Web Audio synthesizer for gentle feedback
  let audioCtx = null;
  let muted = false;

  function playTone(freq, duration, type = "sine", gainVal = 0.06) {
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

  // Game state
  const state = {
    running: false,
    paused: false,
    gameOver: false,
    score: 0,
    combo: 1,
    level: 1,
    ink: 100,
    maxInk: 100,
    basinLevel: 65, // 0 to 100
    spawnTimer: 0,
    elapsed: 0,
    strokes: [],
    activeStroke: null,
    drops: [],
    particles: [],
  };

  const basin = {
    x: LOGICAL_W / 2,
    y: LOGICAL_H - 64,
    width: 170,
    height: 46,
  };

  function resetGame() {
    state.running = true;
    state.paused = false;
    state.gameOver = false;
    state.score = 0;
    state.combo = 1;
    state.level = 1;
    state.ink = 100;
    state.basinLevel = 65;
    state.spawnTimer = 0.6;
    state.elapsed = 0;
    state.strokes = [];
    state.activeStroke = null;
    state.drops = [];
    state.particles = [];
    pauseBtn.textContent = "Pause";
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = Math.floor(state.score);
    comboEl.textContent = `x${state.combo}`;
    levelEl.textContent = state.level;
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
      bounced: false,
    });
  }

  // Pointer helpers
  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_W / rect.width;
    const scaleY = LOGICAL_H / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function startStroke(e) {
    if (!state.running || state.paused || state.ink <= 2) return;
    const pos = getCanvasPos(e);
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
    const dx = pos.x - last.x;
    const dy = pos.y - last.y;
    const dist = Math.hypot(dx, dy);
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

  // Segment-circle collision for ink strokes
  function collideDropWithStroke(drop, stroke) {
    const pts = stroke.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lenSq = abx * abx + aby * aby;
      if (lenSq === 0) continue;

      let t = ((drop.x - a.x) * abx + (drop.y - a.y) * aby) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + t * abx;
      const cy = a.y + t * aby;
      const dist = Math.hypot(drop.x - cx, drop.y - cy);

      if (dist <= drop.radius + 4) {
        // Reflect velocity along segment normal
        const len = Math.sqrt(lenSq);
        let nx = -aby / len;
        let ny = abx / len;
        if (drop.vx * nx + drop.vy * ny > 0) {
          nx = -nx;
          ny = -ny;
        }
        const dot = drop.vx * nx + drop.vy * ny;
        drop.vx = (drop.vx - 2 * dot * nx) * 0.88;
        drop.vy = (drop.vy - 2 * dot * ny) * 0.88;
        drop.x = cx + nx * (drop.radius + 5);
        drop.y = cy + ny * (drop.radius + 5);
        drop.bounced = true;
        return true;
      }
    }
    return false;
  }

  function update(dt) {
    if (!state.running || state.paused) return;

    state.elapsed += dt;
    state.level = 1 + Math.floor(state.elapsed / 20);

    // Passive ink regeneration & basin drain
    state.ink = Math.min(state.maxInk, state.ink + dt * 11);
    state.basinLevel -= dt * (2.6 + state.level * 0.35);

    // Spawn drops
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnDrop();
      state.spawnTimer = Math.max(0.38, 1.25 - state.level * 0.08);
    }

    // Age strokes
    for (let i = state.strokes.length - 1; i >= 0; i--) {
      state.strokes[i].life -= dt;
      if (state.strokes[i].life <= 0) {
        state.strokes.splice(i, 1);
      }
    }

    // Update drops
    for (let i = state.drops.length - 1; i >= 0; i--) {
      const d = state.drops[i];
      d.vy += 120 * dt; // gentle gravity
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      // Wall bounce
      if (d.x < d.radius) {
        d.x = d.radius;
        d.vx = Math.abs(d.vx) * 0.8;
      } else if (d.x > LOGICAL_W - d.radius) {
        d.x = LOGICAL_W - d.radius;
        d.vx = -Math.abs(d.vx) * 0.8;
      }

      // Collide with strokes
      for (const s of state.strokes) {
        if (collideDropWithStroke(d, s)) {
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

      // Check basin catch
      const inBasinX = Math.abs(d.x - basin.x) <= basin.width * 0.52;
      const inBasinY = d.y >= basin.y - 10 && d.y <= basin.y + basin.height;
      if (inBasinX && inBasinY) {
        if (d.type === "gold") {
          state.basinLevel = Math.min(100, state.basinLevel + 9);
          state.ink = Math.min(state.maxInk, state.ink + 8);
          state.score += 25 * state.combo;
          state.combo = Math.min(8, state.combo + 1);
          spawnParticles(d.x, d.y, "#c28b22", 14);
          playTone(660, 0.15, "sine", 0.06);
        } else {
          state.basinLevel -= 14;
          state.combo = 1;
          spawnParticles(d.x, d.y, "#9e2a2b", 16);
          playTone(130, 0.2, "sawtooth", 0.06);
        }
        state.drops.splice(i, 1);
        continue;
      }

      // Missed bottom
      if (d.y > LOGICAL_H + 20) {
        if (d.type === "gold") {
          state.combo = 1;
        }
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

    // Check game over
    if (state.basinLevel <= 0) {
      state.basinLevel = 0;
      state.running = false;
      state.gameOver = true;
      overlayTitle.textContent = "The Clepsydra Ran Dry";
      overlayDesc.innerHTML = `Final Score: <strong>${Math.floor(state.score)}</strong> &bull; Reached Cycle <strong>${state.level}</strong>`;
      startBtn.textContent = "Begin New Cycle";
      overlay.classList.remove("hidden");
    }

    updateHUD();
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

  function drawClepsydraBasin() {
    const { x, y, width, height } = basin;
    const left = x - width / 2;

    ctx.save();
    // Basin shadow
    ctx.fillStyle = "rgba(45, 32, 18, 0.14)";
    ctx.beginPath();
    ctx.ellipse(x, y + height + 6, width * 0.48, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Liquid fill inside basin
    const fillRatio = Math.max(0, Math.min(1, state.basinLevel / 100));
    const fillH = height * 0.78 * fillRatio;
    ctx.fillStyle = "rgba(194, 139, 34, 0.72)";
    ctx.fillRect(left + 10, y + height - fillH - 4, width - 20, fillH);

    // Vessel outline (ink-stroke style)
    ctx.strokeStyle = "#231c15";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + 14, y + height);
    ctx.lineTo(left + width - 14, y + height);
    ctx.lineTo(left + width, y);
    ctx.stroke();

    // Rim markings
    ctx.fillStyle = "#3a2d20";
    ctx.font = "12px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(`Clepsydra: ${Math.ceil(state.basinLevel)}%`, x, y + height + 22);
    ctx.restore();
  }

  function render() {
    // 1. Parchment background
    ctx.drawImage(parchmentCanvas, 0, 0);

    // 2. Clepsydra basin
    drawClepsydraBasin();

    // 3. Ink strokes
    for (const s of state.strokes) drawStroke(s);
    if (state.activeStroke) drawStroke(state.activeStroke);

    // 4. Drops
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

    // 5. Particles
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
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

  startBtn.addEventListener("click", () => {
    overlay.classList.add("hidden");
    resetGame();
  });

  pauseBtn.addEventListener("click", () => {
    if (!state.running) return;
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  });

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "Sound: Off" : "Sound: On";
  });

  // Initial render
  render();
  requestAnimationFrame(loop);
})();
