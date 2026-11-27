import { SPEECH_TIMES as T } from "./intro-timing.js";

/**
 * The cinematic intro as data.
 *
 * `stateAt(t)` is a pure function of the audio clock `t` (seconds). The Intro
 * component asks it what should be on screen at the current audio time, so the
 * picture can never drift away from the sound.
 *
 * Hit times below (slashes) were detected from the audio's high-frequency
 * transients: 0.40 1.03 1.42 1.60 2.08 2.38 2.66 | 5.58 8.43 11.57 | 18.39 20.05 21.78.
 */

export const AUDIO_SRC = "/audio/intro-hell-answers.mp3";
export const AUDIO_DURATION = 23.69;

// Image crops: [name, focusX%, focusY%, zoom]
export const FLURRY = [
  { t: 0.4, img: ["doom-fullbody-studio", 38, 24, 2.0] }, // medallion and pauldron
  { t: 1.03, img: ["doom-lightning-gauntlet", 29, 69, 1.9] }, // gauntlet
  { t: 1.42, img: ["doom-hood-sunlit", 50, 32, 2.2] }, // eyes
  { t: 1.6, img: ["doom-hood-doombots", 8, 12, 2.4] }, // doombot eyes
  { t: 2.08, img: ["doom-stained-glass", 70, 39, 1.8] }, // raised hand
  { t: 2.38, img: ["doom-ink-crossed-arms", 54, 32, 1.5] }, // crossed arms
  { t: 2.66, img: ["doom-chrome-halo", 49, 30, 1.9] }, // mask and halo
];
export const FLURRY_CLEAR_AT = 2.95;

export const PAGE = [
  { t: 3.0, img: ["doom-fullbody-studio", 50, 40, 1.0] },
  { t: 4.3, img: ["doom-hood-doombots", 88, 10, 1.7] },
  { t: 5.58, hit: true, img: ["doom-lightning-gauntlet", 80, 50, 1.6] },
  { t: 7.0, img: ["doom-stained-glass", 60, 30, 1.0] },
  { t: 8.43, hit: true, img: ["doom-hood-sunlit", 50, 31, 1.5] },
];
export const PAGE_PUSH_AT = 9.3;
export const PAGE_GLOW_AT = 10.5;

export const BIG_HIT_1 = { t: 11.57, dur: 0.13, img: ["doom-hood-doombots", 45, 37, 1.0] };
export const HERO_AT = 11.7;
export const HERO_PUSH_AT = 16.9;

export const INSETS = [
  { t: 18.39, dur: 0.62, img: ["doom-hood-sunlit", 50, 31, 2.1] }, // eyes
  { t: 20.05, dur: 0.62, img: ["doom-lightning-gauntlet", 29, 69, 1.6] }, // gauntlet
];

export const BIG_HIT_2_DUR = 0.15;
export const SHAKE_DUR = 0.28;
export const DOOM_IMPACT_IMG = ["doom-hood-sunlit", 50, 40, 1.0];
export const TITLE_AFTER = 1.0; // seconds after the DOOM hit
export const CTA_AFTER = 1.7;

/** The dialogue. Box + word timings derive from SPEECH_TIMES. */
export const SPEECH = [
  {
    id: "a",
    in: T.hell,
    out: T.meEnd,
    words: [
      { text: "HELL", t: T.hell },
      { text: "ANSWERS", t: T.answers },
      { text: "TO", t: T.to },
      { text: "ME,", t: T.me },
    ],
  },
  {
    id: "b",
    in: T.for,
    out: T.amEnd + 0.5,
    words: [
      { text: "FOR", t: T.for },
      { text: "I", t: T.i },
      { text: "…", t: T.iEnd },
    ],
  },
  {
    id: "c",
    in: T.am,
    out: T.amEnd + 1.0,
    words: [
      { text: "AM", t: T.am },
      { text: "…", t: T.amEnd },
    ],
  },
];

const doomAt = T.doom;

function impactList() {
  const list = [];
  FLURRY.forEach((f, i) => list.push({ key: `fl${i}`, t: f.t, dur: 0.11, kind: "band", variant: i % 4 }));
  PAGE.forEach((p, i) => p.hit && list.push({ key: `pg${i}`, t: p.t, dur: 0.11, kind: "band", variant: (i + 1) % 4 }));
  INSETS.forEach((p, i) => list.push({ key: `in${i}`, t: p.t, dur: 0.11, kind: "band", variant: (i + 2) % 4 }));
  list.push({ key: "big1", t: BIG_HIT_1.t, dur: BIG_HIT_1.dur, kind: "full", img: BIG_HIT_1.img, variant: 0 });
  list.push({ key: "big2", t: doomAt, dur: BIG_HIT_2_DUR, kind: "full", img: DOOM_IMPACT_IMG, variant: 1 });
  return list;
}
const IMPACTS = impactList();

/**
 * @param {number} t audio time in seconds (Infinity once the audio has ended)
 * @param {{reduced?: boolean}} opts reduced = calm version: no flashes, wipes, shakes or zooms
 */
export function stateAt(t, { reduced = false } = {}) {
  const afterDoom = t - doomAt;

  const heroMode = reduced ? (t >= HERO_AT ? "full" : t >= 0.5 ? "ghost" : "hidden") : t >= HERO_AT ? "full" : "hidden";

  const flurryCount = reduced ? 0 : FLURRY.filter((f) => t >= f.t).length;
  const flurryVisible = !reduced && flurryCount > 0 && t < FLURRY_CLEAR_AT;
  const pageCount = reduced ? 0 : PAGE.filter((p) => t >= p.t).length;
  // The page shows from its first panel until the big hit; afterwards it lingers as a dim ghost behind the hero.
  const pageMode = reduced || pageCount === 0 ? "off" : t >= HERO_AT ? "ghost" : t >= BIG_HIT_1.t ? "off" : "on";

  const inset = reduced ? -1 : INSETS.findIndex((p) => t >= p.t && t < p.t + p.dur);

  return {
    reduced,
    flurryVisible,
    flurryCount: flurryVisible ? flurryCount : 0,
    pageMode,
    pageCount,
    pagePush: !reduced && t >= PAGE_PUSH_AT,
    pageGlow: !reduced && t >= PAGE_GLOW_AT,
    heroMode,
    heroPush: !reduced && t >= HERO_PUSH_AT,
    heroDim: t >= doomAt + 0.3,
    inset,
    speech: SPEECH.map((box) => ({
      id: box.id,
      visible: t >= box.in && t < box.out,
      words: box.words.map((w) => t >= w.t),
    })),
    doom: t >= doomAt,
    shaking: !reduced && afterDoom >= 0 && afterDoom < SHAKE_DUR,
    title: afterDoom >= TITLE_AFTER,
    cta: afterDoom >= CTA_AFTER,
    impacts: reduced ? [] : IMPACTS.filter((e) => t >= e.t && t < e.t + e.dur).map(({ key, kind, variant, img }) => ({ key, kind, variant, img })),
  };
}

/** A string that changes only when something on screen should change. */
export function stateKey(state) {
  return JSON.stringify(state);
}
