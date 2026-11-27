"use client";

import { useEffect, useRef } from "react";
import styles from "./Chat.module.css";

const PRESENCE_TEXT = {
  idle: "Silent",
  considering: "Considering",
  speaking: "Speaking",
  error: "Channel disrupted",
};

/** Doom's portrait with a restrained pointer parallax, and a presence indicator. */
export default function DoomPortrait({ presence = "idle" }) {
  const frameRef = useRef(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || calm) return undefined;
    let raf = 0;
    let nx = 0;
    let ny = 0;
    const apply = () => {
      raf = 0;
      frameRef.current?.style.setProperty("--px", nx.toFixed(3));
      frameRef.current?.style.setProperty("--py", ny.toFixed(3));
    };
    const onMove = (e) => {
      nx = (e.clientX / window.innerWidth) * 2 - 1;
      ny = (e.clientY / window.innerHeight) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <figure className={styles.portrait}>
        <div className={styles.portraitFrame} ref={frameRef}>
          <img
            className={styles.portraitImg}
            src="/images/doom-hood-sunlit.jpg"
            alt="Doctor Doom in a hood and steel mask, lit from behind by a low sun."
            width="1108"
            height="1108"
            draggable={false}
          />
          <div className={styles.portraitShade} />
        </div>
        <figcaption className={styles.portraitCaption}>
          <span className={styles.name}>Victor von Doom</span>
          <span className={styles.realm}>Sovereign of Latveria</span>
        </figcaption>
      </figure>
      <div className={styles.presence} data-state={presence}>
        <span className={styles.presenceLine} aria-hidden="true" />
        <span>{PRESENCE_TEXT[presence] || PRESENCE_TEXT.idle}</span>
      </div>
    </>
  );
}
