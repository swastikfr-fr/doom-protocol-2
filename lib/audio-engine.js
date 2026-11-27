/**
 * Audio for THE DOOM PROTOCOL.
 *
 * - The intro line is a recorded file played by an <audio> element (see Intro).
 * - Everything else is synthesized with the Web Audio API, so the project needs
 *   no extra audio files: a low ambient drone for the chat, and a handful of
 *   restrained interface sounds. Drop real files in later if you prefer.
 * - The AudioContext is only created after a user gesture (autoplay policy).
 * - Settings (master, music, effects) are a tiny external store consumed with
 *   useSyncExternalStore, and are remembered in localStorage.
 */

const KEY = "doom-protocol.audio.v1";

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.8,
  music: true,
  musicVolume: 0.5,
  sfx: true,
  sfxVolume: 0.7,
});

let settings = DEFAULT_SETTINGS;
let hydrated = false;
const listeners = new Set();

let ctx = null;
let bus = null; // { master, music, sfx }
let ambient = null;

const clamp01 = (n) => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0));

function sanitize(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === "object") {
    for (const k of ["master", "musicVolume", "sfxVolume"]) if (typeof raw[k] === "number") out[k] = clamp01(raw[k]);
    for (const k of ["music", "sfx"]) if (typeof raw[k] === "boolean") out[k] = raw[k];
  }
  return out;
}

function emit() {
  for (const l of listeners) l();
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage blocked: settings still work for this page view */
  }
}

function applyGains() {
  if (!ctx || !bus) return;
  const t = ctx.currentTime;
  bus.master.gain.setTargetAtTime(settings.master, t, 0.03);
  bus.music.gain.setTargetAtTime(settings.music ? settings.musicVolume : 0, t, 0.05);
  bus.sfx.gain.setTargetAtTime(settings.sfx ? settings.sfxVolume : 0, t, 0.03);
}

function ensureContext() {
  if (ctx) return ctx;
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  const master = ctx.createGain();
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  music.connect(master);
  sfx.connect(master);
  master.connect(ctx.destination);
  bus = { master, music, sfx };
  applyGains();
  return ctx;
}

function noiseBuffer(seconds) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// ---------- ambient drone ----------

function startAmbient() {
  if (!ctx || !bus || ambient) return;
  const t0 = ctx.currentTime;

  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(1, t0 + 5.2);
  out.connect(bus.music);

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = "lowpass";
  lowpass.frequency.value = 310;
  lowpass.Q.value = 0.72;
  lowpass.connect(out);

  // F minor, very low: F1, C2, F2 and a quiet A-flat so the chord is unmistakably minor.
  const voices = [
    ["sine", 32.7, 0.15, 0],       // deep, restrained foundation
    ["triangle", 43.65, 0.16, -3], // F1
    ["triangle", 65.41, 0.075, 4], // C2
    ["sawtooth", 87.31, 0.028, -5], // F2, filtered to a soft edge
    ["triangle", 103.83, 0.035, 3], // Ab2
    ["sine", 130.81, 0.018, -2],   // faint upper harmonic
    ["sine", 174.61, 0.009, 5],    // distant metallic air
  ];
  const sources = [];
  for (const [type, freq, gain, detune] of voices) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    g.gain.value = gain;
    osc.connect(g);
    g.connect(lowpass);
    osc.start(t0);
    sources.push(osc);
  }

  // Very slow filter breathing so the drone is not a static tone.
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.frequency.value = 0.045;
  lfoGain.gain.value = 70;
  lfo.connect(lfoGain);
  lfoGain.connect(lowpass.frequency);
  lfo.start(t0);
  sources.push(lfo);

  // A faint bed of band-passed air.
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(3);
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 520;
  band.Q.value = 0.5;
  const noiseGain = ctx.createGain();
  noiseGain.gain.value = 0.009;
  noise.connect(band);
  band.connect(noiseGain);
  noiseGain.connect(out);
  noise.start(t0);
  sources.push(noise);

  ambient = {
    stop() {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + 1.2);
      const stopAt = t + 1.3;
      for (const s of sources) {
        try {
          s.stop(stopAt);
        } catch {
          /* already stopped */
        }
      }
      setTimeout(() => {
        try {
          out.disconnect();
        } catch {
          /* ignore */
        }
      }, 1500);
    },
  };
}

function stopAmbient() {
  if (!ambient) return;
  ambient.stop();
  ambient = null;
}

function syncAmbient() {
  if (!ctx) return;
  if (settings.music && ctx.state === "running") startAmbient();
  else if (!settings.music) stopAmbient();
}

// ---------- interface sounds ----------

function envTone({ type = "sine", freq, freqEnd, dur, gain, attack = 0.005, delay = 0, lowpass }) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = osc;
  if (lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = lowpass;
    osc.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(bus.sfx);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function envNoise({ dur, gain, type = "highpass", freq = 2000, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(Math.max(dur, 0.05));
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(bus.sfx);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const SOUNDS = {
  // The user sends a message: a low, dry strike.
  send() {
    envTone({ freq: 140, freqEnd: 46, dur: 0.24, gain: 0.55 });
    envNoise({ dur: 0.03, gain: 0.1 });
  },
  // Doom begins to answer: two soft, low latch tones.
  receive() {
    envTone({ type: "triangle", freq: 196, dur: 0.5, gain: 0.06, lowpass: 900 });
    envTone({ type: "triangle", freq: 293.66, dur: 0.5, gain: 0.04, lowpass: 900, delay: 0.07 });
  },
  // The reply is complete: a low bell.
  done() {
    envTone({ freq: 98, dur: 1.7, gain: 0.13, attack: 0.01 });
    envTone({ freq: 196, dur: 1.2, gain: 0.06, attack: 0.01 });
    envTone({ freq: 294, dur: 0.8, gain: 0.025, attack: 0.01 });
  },
  error() {
    envTone({ type: "sawtooth", freq: 66, freqEnd: 48, dur: 0.55, gain: 0.12, lowpass: 320 });
    envTone({ type: "sawtooth", freq: 70, freqEnd: 51, dur: 0.55, gain: 0.1, lowpass: 320 });
  },
  click() {
    envNoise({ dur: 0.018, gain: 0.05, type: "bandpass", freq: 3200 });
  },
  // The picture cuts to black: a low riser swelling toward the title.
  gather() {
    envTone({ type: "sawtooth", freq: 55, freqEnd: 220, dur: 0.78, gain: 0.07, attack: 0.55, lowpass: 420 });
    envTone({ freq: 110, freqEnd: 440, dur: 0.78, gain: 0.05, attack: 0.6 });
  },
  // The point of light detonates and the title appears: sub boom, air blast, bright shimmer.
  ignite() {
    envTone({ freq: 62, freqEnd: 27, dur: 2.2, gain: 0.62, attack: 0.012 });
    envTone({ type: "triangle", freq: 150, freqEnd: 60, dur: 0.6, gain: 0.3, attack: 0.008, lowpass: 700 });
    envNoise({ dur: 1.1, gain: 0.09, type: "lowpass", freq: 1400 });
    envTone({ freq: 880, dur: 1.6, gain: 0.018, attack: 0.02, delay: 0.05 });
    envTone({ freq: 1318.5, dur: 1.2, gain: 0.012, attack: 0.02, delay: 0.09 });
  },
  // Crossing the threshold from the intro into the chat.
  enter() {
    envTone({ freq: 58, freqEnd: 30, dur: 1.4, gain: 0.5, attack: 0.02 });
    envNoise({ dur: 0.9, gain: 0.05, type: "lowpass", freq: 600 });
  },
};

// ---------- public API ----------

export const audio = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot() {
    return settings;
  },
  getServerSnapshot() {
    return DEFAULT_SETTINGS;
  },

  /** Loads saved settings. Call once on the client after mount. */
  hydrate() {
    if (hydrated || typeof window === "undefined") return;
    hydrated = true;
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        settings = sanitize(JSON.parse(raw));
        emit();
      }
    } catch {
      /* ignore corrupt settings */
    }
  },

  update(patch) {
    const next = sanitize({ ...settings, ...patch });
    if (JSON.stringify(next) === JSON.stringify(settings)) return;
    settings = next;
    persist();
    if ((settings.music || settings.sfx) && !ctx) ensureContext();
    applyGains();
    if (ctx && ctx.state === "suspended") ctx.resume().then(syncAmbient, () => {});
    else syncAmbient();
    emit();
  },

  /**
   * Must be called from a user gesture. Creates/resumes the audio context and
   * starts the ambient bed if music is on. Safe to call repeatedly.
   */
  unlock() {
    if (!settings.music && !settings.sfx) return;
    const c = ensureContext();
    if (!c) return;
    if (c.state === "suspended") c.resume().then(syncAmbient, () => {});
    else syncAmbient();
  },

  /** True once an audio context exists and is running. */
  isRunning() {
    return !!ctx && ctx.state === "running";
  },

  /** Plays a named interface sound. A no-op when effects are off or audio is locked. */
  sfx(name) {
    if (!settings.sfx || !ctx || !bus || ctx.state !== "running") return;
    try {
      SOUNDS[name]?.();
    } catch {
      /* never let a sound effect break the interface */
    }
  },

  stopAll() {
    stopAmbient();
  },
};
