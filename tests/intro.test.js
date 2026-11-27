import test from "node:test";
import assert from "node:assert/strict";
import { stateAt, stateKey, SPEECH, FLURRY, PAGE, AUDIO_DURATION, INSETS } from "../lib/intro-timeline.js";
import { SPEECH_TIMES as T } from "../lib/intro-timing.js";
import { LAYOUTS, rectStyle, layoutStyles } from "../lib/intro-layout.js";

test("timeline: every cue lies inside the audio and cues are ordered", () => {
  for (const arr of [FLURRY, PAGE, INSETS]) {
    let last = -1;
    for (const c of arr) {
      assert.ok(c.t > last && c.t < AUDIO_DURATION);
      last = c.t;
    }
  }
  const order = ["hell", "answers", "to", "me", "meEnd", "for", "i", "iEnd", "am", "amEnd", "doom"];
  for (let i = 1; i < order.length; i += 1) assert.ok(T[order[i]] > T[order[i - 1]], `${order[i]} after ${order[i - 1]}`);
  assert.ok(T.doom < AUDIO_DURATION - 1);
});

test("timeline: starts black and ends on the title card with the button", () => {
  const s0 = stateAt(0);
  assert.equal(s0.flurryCount, 0);
  assert.equal(s0.heroMode, "hidden");
  assert.equal(s0.doom, false);
  const end = stateAt(Infinity);
  assert.equal(end.doom, true);
  assert.equal(end.title, true);
  assert.equal(end.cta, true);
  assert.equal(end.heroMode, "full");
  assert.deepEqual(end.impacts, []);
  assert.ok(end.speech.every((b) => !b.visible));
});

test("timeline: dialogue words appear exactly at their timestamps", () => {
  const before = stateAt(T.hell - 0.01).speech[0];
  assert.equal(before.visible, false);
  const atHell = stateAt(T.hell + 0.01).speech[0];
  assert.equal(atHell.visible, true);
  assert.deepEqual(atHell.words, [true, false, false, false]);
  const atMe = stateAt(T.me + 0.01).speech[0];
  assert.deepEqual(atMe.words, [true, true, true, true]);
  assert.equal(stateAt(T.meEnd + 0.01).speech[0].visible, false, "box a cuts out with the audio gate");
  // "FOR" then "I" then the ellipsis
  assert.deepEqual(stateAt(T.for + 0.01).speech[1].words, [true, false, false]);
  assert.deepEqual(stateAt(T.i + 0.01).speech[1].words, [true, true, false]);
  assert.deepEqual(stateAt(T.iEnd + 0.01).speech[1].words, [true, true, true]);
  assert.deepEqual(stateAt(T.am + 0.01).speech[2].words, [true, false]);
  assert.deepEqual(stateAt(T.amEnd + 0.01).speech[2].words, [true, true]);
  assert.equal(stateAt(T.doom - 0.01).doom, false);
  assert.equal(stateAt(T.doom + 0.01).doom, true);
});

test("timeline: impact frames are brief and only fire on hits", () => {
  const at = (t) => stateAt(t).impacts.map((i) => i.key);
  assert.deepEqual(at(0.45), ["fl0"]);
  assert.deepEqual(at(0.6), []);
  assert.deepEqual(at(5.6), ["pg2"]);
  assert.deepEqual(at(11.6), ["big1"]);
  assert.deepEqual(at(11.75), []);
  assert.deepEqual(at(T.doom + 0.05), ["big2"]);
  assert.deepEqual(at(18.42), ["in0"]);
  assert.deepEqual(at(20.08), ["in1"]);
  // Full-frame (bright) impacts are limited to two, far apart: photosensitivity safety.
  const full = [];
  for (let t = 0; t < 24; t += 0.01) for (const i of stateAt(t).impacts) if (i.kind === "full" && !full.includes(i.key)) full.push(i.key);
  assert.deepEqual(full, ["big1", "big2"]);
});

test("timeline: page builds, cuts to the hero, then ghosts behind it", () => {
  assert.equal(stateAt(3.1).pageMode, "on");
  assert.equal(stateAt(3.1).pageCount, 1);
  assert.equal(stateAt(9).pageCount, 5);
  assert.equal(stateAt(11.65).pageMode, "off");
  assert.equal(stateAt(12).pageMode, "ghost");
  assert.equal(stateAt(12).heroMode, "full");
  assert.equal(stateAt(2).flurryCount, 4);
  assert.equal(stateAt(2.7).flurryCount, 7);
  assert.equal(stateAt(3.0).flurryVisible, false);
});

test("timeline: reduced-motion version has no flashes, wipes, zooms or shake", () => {
  for (let t = 0; t < 25; t += 0.02) {
    const s = stateAt(t, { reduced: true });
    assert.deepEqual(s.impacts, []);
    assert.equal(s.flurryVisible, false);
    assert.equal(s.pageMode, "off");
    assert.equal(s.shaking, false);
    assert.equal(s.heroPush, false);
    assert.equal(s.inset, -1);
  }
  assert.equal(stateAt(5, { reduced: true }).heroMode, "ghost");
  assert.equal(stateAt(13, { reduced: true }).speech[0].visible, true, "the dialogue still plays in sync");
});

test("timeline: state key only changes at cue boundaries (cheap per-frame check)", () => {
  let changes = 0;
  let prev = stateKey(stateAt(0));
  for (let t = 0; t < AUDIO_DURATION; t += 1 / 60) {
    const k = stateKey(stateAt(t));
    if (k !== prev) changes += 1;
    prev = k;
  }
  assert.ok(changes < 140, `only ${changes} visual changes across the whole intro`);
});

test("speech word lists match the dialogue the user specified", () => {
  const text = SPEECH.map((b) => b.words.map((w) => w.text).join(" ")).join(" ");
  assert.equal(text, "HELL ANSWERS TO ME, FOR I … AM …");
});

test("layout: panels share one slant and keep constant gutters", () => {
  for (const name of ["landscape", "portrait"]) {
    const { k, page } = LAYOUTS[name];
    // x of a panel's right edge and the next panel's left edge at height y
    const edge = (rect, side, y) => (side === "r" ? rect[1] : rect[0]) - k * (y - 50);
    const [p1, p2] = page;
    if (name === "landscape") {
      const gaps = [0, 20, 40].map((y) => edge(p2, "l", y) - edge(p1, "r", y));
      assert.ok(Math.abs(gaps[0] - gaps[2]) < 1e-9, "gutter is constant along the full height");
      assert.ok(Math.abs(gaps[0] - 1.2) < 1e-9);
    }
    const styles = layoutStyles(name);
    for (const s of [...styles.flurry, ...styles.page, ...styles.inset]) {
      assert.match(s.clipPath, /^polygon\(/);
      assert.ok(!s.clipPath.includes("NaN"));
    }
    assert.equal(styles.flurry.length, 7);
    assert.equal(styles.page.length, 5);
  }
  const s = rectStyle([0, 50, 0, 100], 0.1);
  assert.equal(s.height, "100vh");
});
