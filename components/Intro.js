"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import styles from "./Intro.module.css";
import { IconVolume, IconVolumeOff } from "./Icons";
import { audio } from "@/lib/audio-engine";
import { createEmbers } from "@/lib/embers";
import { transitionStage, stageRank, EXIT_MS, CTA_FOCUS_MS } from "@/lib/intro-transition";
import { useDecodeText } from "@/lib/use-decode-text";

const VIDEO_SRC = "/video/doom-intro.mp4";
const CROSSFADE_SECONDS = 5.2;
const EYEBROW = "LATVERIA // CONNECTION ESTABLISHED";

export default function Intro({ onEnter, defaultReduced = false }) {
  const settings = useSyncExternalStore(audio.subscribe, audio.getSnapshot, audio.getServerSnapshot);
  const [stage, setStage] = useState("gate");
  const [soundOn, setSoundOn] = useState(true);
  const [reduced, setReduced] = useState(defaultReduced);
  const [complete, setComplete] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState("");
  const videoRef = useRef(null);
  const crossfadeStarted = useRef(false);
  const leavingRef = useRef(false);
  const fadeFrame = useRef(0);

  // The hand-off from the video to the title card (see lib/intro-transition.js).
  const [phase, setPhase] = useState("video"); // video -> armed -> gather -> ignite
  const phaseRef = useRef("video");
  const reducedRef = useRef(reduced);
  const watchFrame = useRef(0);
  const canvasRef = useRef(null);
  const embersRef = useRef(null);
  const ctaRef = useRef(null);
  const eyebrow = useDecodeText(EYEBROW, complete, reduced);

  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  useEffect(() => {
    audio.hydrate();
    return () => {
      cancelAnimationFrame(fadeFrame.current);
      cancelAnimationFrame(watchFrame.current);
      embersRef.current?.destroy();
      videoRef.current?.pause();
    };
  }, []);

  // Moves the sequence forward (never back) and fires each stage's side effects once.
  const advance = useCallback((next) => {
    if (stageRank(next) <= stageRank(phaseRef.current)) return;
    phaseRef.current = next;
    setPhase(next);
    if (!reducedRef.current && !embersRef.current && canvasRef.current) {
      embersRef.current = createEmbers(canvasRef.current);
    }
    if (next === "armed") {
      embersRef.current?.setMode("rise");
    } else if (next === "gather") {
      embersRef.current?.setMode("gather");
      audio.sfx("gather");
    } else if (next === "ignite") {
      embersRef.current?.setMode("burst");
      audio.sfx("ignite");
      setComplete(true);
      cancelAnimationFrame(watchFrame.current);
    }
  }, []);

  // Reads the video clock every frame (timeupdate only fires ~4x a second, too coarse for the final 0.7s).
  const watch = useCallback(() => {
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      advance(transitionStage(video.duration - video.currentTime, { reduced: reducedRef.current }));
    }
    watchFrame.current = requestAnimationFrame(watch);
  }, [advance]);

  // Focus the button once it has faded in, so keyboard users can just press Enter.
  useEffect(() => {
    if (!complete) return undefined;
    const id = window.setTimeout(() => ctaRef.current?.focus({ preventScroll: true }), reduced ? 700 : CTA_FOCUS_MS);
    return () => window.clearTimeout(id);
  }, [complete, reduced]);

  const startBed = useCallback(() => {
    if (crossfadeStarted.current) return;
    crossfadeStarted.current = true;
    // The ambient score fades in under the final Doom shot, then continues in chat.
    audio.update({ music: true });
  }, []);

  const begin = useCallback((withSound) => {
    const video = videoRef.current;
    if (!video) return;
    setSoundOn(withSound);
    setStage("playing");
    setComplete(false);
    crossfadeStarted.current = false;
    cancelAnimationFrame(watchFrame.current);
    embersRef.current?.destroy();
    embersRef.current = null;
    phaseRef.current = "video";
    setPhase("video");
    reducedRef.current = reduced;
    audio.hydrate();
    audio.update({ music: false, sfx: withSound });
    if (withSound) audio.unlock();
    video.muted = !withSound;
    video.volume = withSound ? settings.master : 0;
    video.currentTime = 0;
    const play = video.play();
    watchFrame.current = requestAnimationFrame(watch);
    if (play?.catch) {
      play.catch(() => {
        cancelAnimationFrame(watchFrame.current);
        setNotice("Playback was blocked. Use the play control to begin the sequence.");
        setStage("gate");
      });
    }
  }, [settings.master, reduced, watch]);

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const remaining = video.duration - video.currentTime;
    if (soundOn && remaining <= CROSSFADE_SECONDS) {
      startBed();
      // Ease the edit's soundtrack down while the continuous ambient bed rises.
      const mix = Math.max(0, Math.min(1, remaining / CROSSFADE_SECONDS));
      video.volume = settings.master * (0.16 + 0.84 * mix);
    } else if (soundOn) {
      video.volume = settings.master;
    }
  }, [settings.master, soundOn, startBed]);

  const finish = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    cancelAnimationFrame(watchFrame.current);
    const video = videoRef.current;
    const fromCard = phaseRef.current === "ignite";
    const exitMs = reduced ? 100 : fromCard ? EXIT_MS : 620;
    if (soundOn && !crossfadeStarted.current) startBed();
    if (fromCard) audio.sfx("enter");
    setLeaving(true);
    if (video && !video.paused && soundOn) {
      const started = performance.now();
      const initial = video.volume;
      const fade = (now) => {
        const progress = Math.min(1, (now - started) / 520);
        video.volume = initial * (1 - progress);
        if (progress < 1) fadeFrame.current = requestAnimationFrame(fade);
        else {
          video.pause();
          window.setTimeout(() => onEnter?.(), exitMs);
        }
      };
      fadeFrame.current = requestAnimationFrame(fade);
    } else {
      video?.pause();
      window.setTimeout(() => onEnter?.(), exitMs);
    }
  }, [onEnter, reduced, soundOn, startBed]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    const video = videoRef.current;
    if (video) {
      video.muted = !next;
      video.volume = next ? settings.master : 0;
    }
    audio.update({ sfx: next, music: next && (crossfadeStarted.current || complete) });
    if (next) audio.unlock();
  };

  const onEnded = () => {
    if (soundOn) startBed();
    if (videoRef.current) videoRef.current.volume = 0;
    advance("ignite"); // normally already fired by the frame watcher just before the end
  };

  const phaseClass = { armed: styles.phaseArmed, gather: styles.phaseGather, ignite: styles.phaseIgnite }[phase] || "";
  const leavingClass = leaving ? (phase === "ignite" ? styles.leavingCard : styles.leaving) : "";
  const rootClass = [styles.root, styles.videoIntro, phaseClass, reduced ? styles.reducedMotion : "", leavingClass].filter(Boolean).join(" ");

  return (
    <section className={rootClass} aria-label="The Doom Protocol introduction">
      <video
        ref={videoRef}
        className={styles.introVideo}
        src={VIDEO_SRC}
        playsInline
        preload="auto"
        onTimeUpdate={handleTimeUpdate}
        onEnded={onEnded}
        onError={() => setNotice("The intro video could not be loaded. Check that the video asset is in public/video.")}
      />
      <div className={styles.videoVignette} aria-hidden="true" />
      <div className={styles.tint} aria-hidden="true" />
      <canvas ref={canvasRef} className={styles.embers} aria-hidden="true" />
      <div className={styles.letterbox} aria-hidden="true">
        <i className={styles.barTop} />
        <i className={styles.barBottom} />
      </div>
      {complete && (
        <div className={styles.ignition} aria-hidden="true">
          <i className={styles.flash} />
          <i className={styles.ringA} />
          <i className={styles.ringB} />
          <i className={styles.streak} />
          <i className={styles.seam} />
        </div>
      )}
      {stage === "gate" && (
        <div className={styles.gate}>
          <p className={styles.videoEyebrow}>LATVERIA // SECURE TRANSMISSION</p>
          <h1 className={styles.gateTitle}>THE DOOM PROTOCOL</h1>
          <p className={styles.gateNote}>A presence has entered the room.</p>
          <div className={styles.gateActions}>
            <button type="button" className={styles.gatePrimary} onClick={() => begin(true)}>Initiate protocol</button>
            <button type="button" className={styles.gateSecondary} onClick={() => begin(false)}>Enter without sound</button>
          </div>
          <label className={styles.gateCheck}>
            <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />
            <span>Reduce motion</span>
          </label>
        </div>
      )}
      {stage === "playing" && (
        <>
          <div className={styles.controls}>
            <button type="button" className={styles.ctrl} onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? "Mute intro" : "Enable intro sound"}>
              {soundOn ? <IconVolume size={18} /> : <IconVolumeOff size={18} />}
            </button>
            <button type="button" className={styles.ctrl} onClick={finish}>Skip intro</button>
          </div>
          {complete && (
            <div className={styles.titleCard} role="group" aria-label="The Doom Protocol">
              <div className={styles.halo} aria-hidden="true" />
              <div className={styles.tcTop}>
                <p className={styles.tcEyebrow} aria-label={EYEBROW}>
                  <span aria-hidden="true">{eyebrow}</span>
                  <span className={styles.caret} aria-hidden="true" />
                </p>
              </div>
              <h2 className={styles.tcTitle}>THE DOOM PROTOCOL</h2>
              <div className={styles.tcBottom}>
                <p className={styles.tcSub}>The throne awaits.</p>
                <button ref={ctaRef} type="button" className={styles.tcCta} onClick={finish}>Enter the domain</button>
              </div>
            </div>
          )}
        </>
      )}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <div className={styles.grain} aria-hidden="true" />
    </section>
  );
}
