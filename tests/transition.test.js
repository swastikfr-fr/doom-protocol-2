import test from "node:test";
import assert from "node:assert/strict";

import {
  transitionStage,
  stageRank,
  ARM_REMAINING,
  GATHER_REMAINING,
  IGNITE_REMAINING,
} from "../lib/intro-transition.js";
import { createSim, MAX_PARTICLES } from "../lib/embers.js";

// A small seeded RNG so the simulation tests are deterministic.
function seeded(seed = 7) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("transition: stages follow the video's remaining time, in order", () => {
  assert.equal(transitionStage(20), "video");
  assert.equal(transitionStage(ARM_REMAINING + 0.01), "video");
  assert.equal(transitionStage(ARM_REMAINING), "armed");
  assert.equal(transitionStage(GATHER_REMAINING + 0.01), "armed");
  assert.equal(transitionStage(GATHER_REMAINING), "gather");
  assert.equal(transitionStage(IGNITE_REMAINING + 0.01), "gather");
  assert.equal(transitionStage(IGNITE_REMAINING), "ignite");
  assert.equal(transitionStage(0), "ignite");
  assert.equal(transitionStage(NaN), "video");
  assert.equal(transitionStage(Infinity), "video");
  assert.ok(ARM_REMAINING > GATHER_REMAINING && GATHER_REMAINING > IGNITE_REMAINING);
});

test("transition: reduced motion skips straight from the video to the title", () => {
  for (const r of [10, ARM_REMAINING, GATHER_REMAINING, 0.2]) assert.equal(transitionStage(r, { reduced: true }), "video");
  assert.equal(transitionStage(0, { reduced: true }), "ignite");
});

test("transition: stageRank only moves forward and tolerates junk", () => {
  assert.ok(stageRank("video") < stageRank("armed"));
  assert.ok(stageRank("armed") < stageRank("gather"));
  assert.ok(stageRank("gather") < stageRank("ignite"));
  assert.equal(stageRank("nonsense"), 0);
});

test("embers: nothing happens while off", () => {
  const sim = createSim({ rng: seeded() });
  for (let i = 0; i < 60; i += 1) sim.step(1 / 60);
  assert.equal(sim.particles.length, 0);
  assert.equal(sim.active(), false);
});

test("embers: rising sparks spawn at the bottom, drift up and stay finite and capped", () => {
  const sim = createSim({ rng: seeded() });
  sim.setMode("rise");
  for (let i = 0; i < 240; i += 1) sim.step(1 / 60);
  assert.ok(sim.particles.length > 50, "an ember field builds up");
  assert.ok(sim.particles.length <= MAX_PARTICLES);
  for (const p of sim.particles) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy));
    assert.ok(p.mix < 0.5, "rising embers are still warm");
  }
});

test("embers: gather pulls sparks into the centre, turns them green and lights the core", () => {
  const sim = createSim({ rng: seeded(3) });
  sim.setMode("rise");
  for (let i = 0; i < 120; i += 1) sim.step(1 / 60);
  sim.setMode("gather");
  for (let i = 0; i < 43; i += 1) sim.step(1 / 60); // ~0.72s: the black gap in the video
  const { w, h } = sim.size();
  assert.ok(sim.core > 0.6, "a point of light has formed");
  const near = sim.particles.filter((p) => Math.hypot(p.x - w / 2, p.y - h / 2) < 0.2 * w);
  assert.ok(near.length > 0, "sparks have arrived near the centre");
  assert.ok(sim.particles.some((p) => p.mix > 0.6), "sparks have shifted toward green");
  assert.ok(sim.particles.length <= MAX_PARTICLES);
});

test("embers: the burst fires once, then settles into a sparse idle drift and the light fades", () => {
  const sim = createSim({ rng: seeded(5) });
  sim.setMode("gather");
  for (let i = 0; i < 40; i += 1) sim.step(1 / 60);
  sim.setMode("burst");
  assert.equal(sim.getMode(), "idle");
  assert.ok(sim.core >= 1.4, "the flash spikes");
  assert.ok(sim.particles.filter((p) => p.kind === "burst").length >= 100);
  for (let i = 0; i < 180; i += 1) sim.step(1 / 60);
  assert.ok(sim.core < 0.01, "the core light has faded");
  assert.equal(sim.particles.filter((p) => p.kind === "burst").length, 0, "burst sparks have burned out");
  assert.ok(sim.particles.length < 120, "idle is sparse");
});

test("embers: huge or negative time steps cannot blow the simulation up", () => {
  const sim = createSim({ rng: seeded(9) });
  sim.setMode("gather");
  for (const dt of [5, 0, -1, 0.5, NaN]) sim.step(dt);
  for (const p of sim.particles) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  assert.ok(Number.isFinite(sim.core));
});
