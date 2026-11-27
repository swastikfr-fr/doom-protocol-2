/**
 * The embers that carry the intro across the cut to black.
 *
 *  - createSim():    a pure particle simulation with no DOM, so it is unit-tested.
 *  - createEmbers(): draws that simulation onto a <canvas> (browser only).
 *
 * Modes (set by the Intro as the video nears its end):
 *   rise    sparks drift upward from the bottom edge, continuing the fire in the
 *           video's last shot (orange).
 *   gather  every spark is pulled into the centre while more stream in from the
 *           edges in a vortex. They shift orange -> bone -> verdigris as they close in.
 *   burst   one-shot: the point of light detonates into a ring of green sparks,
 *           then the sim settles into `idle`.
 *   idle    a few slow green embers keep drifting behind the title card.
 */

export const MAX_PARTICLES = 320;
const SPRITE_STEPS = 5;
// Warm ember -> amber -> bone -> mint -> Doom green.
const PALETTE = [
  [255, 128, 52],
  [255, 188, 104],
  [236, 230, 212],
  [160, 232, 196],
  [96, 190, 154],
];

export function createSim({ width = 1920, height = 1080, rng = Math.random } = {}) {
  let w = width;
  let h = height;
  let mode = "off";
  let intensity = 0;
  let gatherT = 0;
  let carry = 0;
  const sim = { particles: [], core: 0, time: 0 };

  const rand = (a, b) => a + (b - a) * rng();
  const scale = () => Math.max(0.5, Math.min(1.4, h / 1080));
  const density = () => Math.max(0.4, Math.min(1.2, (w * h) / (1920 * 1080)));

  function add(p) {
    if (sim.particles.length < MAX_PARTICLES) sim.particles.push({ age: 0, seed: rng() * 6.283, tw: rand(5, 11), bright: rand(0.7, 1), ...p });
  }

  function spawnRise(idle) {
    const s = scale();
    add({
      kind: "rise",
      x: rand(-0.02, 1.02) * w,
      y: h + 12,
      vx: rand(-18, 18) * s,
      vy: -rand(idle ? 20 : 50, idle ? 70 : 150) * s,
      life: idle ? rand(4, 8) : rand(2.5, 4.5),
      size: rand(idle ? 1.4 : 2.6, idle ? 3.2 : 6.5) * s,
      mix: idle ? rand(0.75, 1) : rand(0, 0.12),
    });
  }

  function spawnGather() {
    const s = scale();
    const a = rand(0, Math.PI * 2);
    const r = rand(0.26, 0.5) * Math.max(w, h);
    add({
      kind: "pull",
      x: w / 2 + Math.cos(a) * r,
      y: h / 2 + Math.sin(a) * r * 0.62,
      vx: -Math.sin(a) * rand(80, 220) * s,
      vy: Math.cos(a) * rand(80, 220) * s,
      life: 1.6,
      size: rand(2.6, 5.6) * s,
      mix: rand(0, 0.25),
    });
  }

  function burst() {
    const s = scale();
    // The detonation must always have its full ring: make room by dropping the oldest sparks.
    sim.particles.splice(0, Math.max(0, sim.particles.length + 110 - MAX_PARTICLES));
    for (let i = 0; i < 110; i += 1) {
      const a = rand(0, Math.PI * 2);
      const speed = rand(260, 1100) * s;
      add({
        kind: "burst",
        x: w / 2,
        y: h / 2,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed * 0.7,
        life: rand(0.5, 1.5),
        size: rand(2, 7.5) * s,
        mix: rand(0.45, 1),
      });
    }
    sim.core = 1.4;
  }

  sim.setMode = (next) => {
    if (next === "burst") {
      burst();
      mode = "idle";
    } else {
      mode = next;
    }
    if (next === "gather") gatherT = 0;
  };
  sim.getMode = () => mode;
  sim.resize = (nw, nh) => {
    w = nw;
    h = nh;
  };
  sim.size = () => ({ w, h });
  sim.active = () => mode !== "off" || sim.particles.length > 0 || sim.core > 0.01;

  sim.step = (rawDt) => {
    const dt = Number.isFinite(rawDt) ? Math.max(0, Math.min(rawDt, 0.05)) : 0;
    const s = scale();
    sim.time += dt;
    intensity += ((mode === "off" ? 0 : 1) - intensity) * Math.min(1, dt * 1.6);
    if (mode === "gather") {
      gatherT += dt;
      sim.core = Math.max(sim.core, Math.min(1, gatherT / 0.7) * 0.7);
    }

    // Spawning.
    let rate = 0;
    if (mode === "rise") rate = 190 * intensity * density();
    else if (mode === "gather") rate = 420 * density();
    else if (mode === "idle") rate = 16 * density();
    carry += rate * dt;
    while (carry >= 1) {
      carry -= 1;
      if (mode === "gather") spawnGather();
      else spawnRise(mode === "idle");
    }

    const cx = w / 2;
    const cy = h / 2;
    const pullStrength = (900 + 3200 * Math.min(1, gatherT / 0.5)) * s;
    for (let i = sim.particles.length - 1; i >= 0; i -= 1) {
      const p = sim.particles[i];
      p.age += dt;
      let dead = p.age >= p.life;

      if (p.kind === "burst") {
        const drag = Math.exp(-2.4 * dt);
        p.vx *= drag;
        p.vy *= drag;
      } else if (mode === "gather") {
        const dx = cx - p.x;
        const dy = cy - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        p.vx += (dx / dist) * pullStrength * dt;
        p.vy += (dy / dist) * pullStrength * dt;
        const damp = Math.exp(-1.2 * dt);
        p.vx *= damp;
        p.vy *= damp;
        p.mix = Math.max(p.mix, 1 - Math.min(1, dist / (0.45 * w)));
        if (dist < 12 * s) {
          dead = true;
          sim.core = Math.min(1, sim.core + 0.01);
        }
      } else {
        p.vx += Math.sin(sim.time * 0.7 + p.y * 0.004 + p.seed) * 24 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (dead || p.y < -20 || p.x < -60 || p.x > w + 60) {
        sim.particles[i] = sim.particles[sim.particles.length - 1];
        sim.particles.pop();
      }
    }

    // After the detonation the light fades fast.
    if (mode !== "gather") sim.core *= Math.exp(-3.2 * dt);
  };

  return sim;
}

// ───────── Canvas renderer (browser only) ─────────

function makeSprite(rgb, size = 64) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  const [r, gr, b] = rgb;
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, `rgba(${r},${gr},${b},0.95)`);
  grad.addColorStop(0.5, `rgba(${r},${gr},${b},0.25)`);
  grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function createEmbers(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { setMode() {}, destroy() {} };
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sprites = PALETTE.map((rgb) => makeSprite(rgb));
  const coreSprite = makeSprite([150, 240, 205], 128);
  const sim = createSim({ width: canvas.clientWidth || window.innerWidth, height: canvas.clientHeight || window.innerHeight });
  let raf = 0;
  let last = 0;
  let destroyed = false;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    sim.resize(w, h);
  }

  function draw() {
    const { w, h } = sim.size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    for (const p of sim.particles) {
      const life = Math.max(0, 1 - p.age / p.life);
      const fadeIn = Math.min(1, p.age / 0.25);
      const twinkle = 0.75 + 0.25 * Math.sin(sim.time * p.tw + p.seed);
      ctx.globalAlpha = life ** 0.7 * fadeIn * twinkle * p.bright;
      const size = p.size * (0.6 + 0.4 * life) * 7;
      const sprite = sprites[Math.max(0, Math.min(SPRITE_STEPS - 1, Math.round(p.mix * (SPRITE_STEPS - 1))))];
      const alpha = ctx.globalAlpha;
      ctx.drawImage(sprite, p.x - size / 2, p.y - size / 2, size, size);
      if (p.kind !== "rise") {
        // Fast sparks leave a short fading tail along their path.
        for (let k = 1; k <= 3; k += 1) {
          ctx.globalAlpha = alpha * (1 - k * 0.27);
          const ts = size * (1 - k * 0.16);
          ctx.drawImage(sprite, p.x - p.vx * 0.014 * k - ts / 2, p.y - p.vy * 0.014 * k - ts / 2, ts, ts);
        }
      }
    }
    if (sim.core > 0.01) {
      const r = (36 + 190 * Math.min(1.4, sim.core)) * Math.max(0.5, h / 1080);
      ctx.globalAlpha = Math.min(1, sim.core);
      ctx.drawImage(coreSprite, w / 2 - r, h / 2 - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    if (destroyed) return;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    sim.step(dt);
    draw();
    if (sim.active()) raf = requestAnimationFrame(frame);
    else {
      raf = 0;
      last = 0;
      const { w, h } = sim.size();
      ctx.clearRect(0, 0, w, h);
    }
  }

  resize();
  window.addEventListener("resize", resize);

  return {
    setMode(mode) {
      if (destroyed) return;
      sim.setMode(mode);
      if (!raf) raf = requestAnimationFrame(frame);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    },
  };
}
