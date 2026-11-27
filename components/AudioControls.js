"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import styles from "./Chat.module.css";
import { IconVolume, IconVolumeOff } from "./Icons";
import { audio } from "@/lib/audio-engine";

function Row({ label, on, onToggle, value, onValue, toggleLabel }) {
  const id = useId();
  return (
    <div className={styles.row}>
      <label className={styles.rowLabel} htmlFor={`${id}-slider`}>
        {label}
      </label>
      {onToggle ? (
        <button type="button" role="switch" aria-checked={on} aria-label={toggleLabel} className={styles.switch} onClick={onToggle} />
      ) : (
        <span />
      )}
      <input
        id={`${id}-slider`}
        className={styles.slider}
        type="range"
        min="0"
        max="100"
        step="1"
        value={Math.round(value * 100)}
        onChange={(e) => onValue(Number(e.target.value) / 100)}
        aria-valuetext={`${Math.round(value * 100)} percent`}
      />
    </div>
  );
}

/** Header button plus popover with master, music and effects controls. */
export default function AudioControls() {
  const s = useSyncExternalStore(audio.subscribe, audio.getSnapshot, audio.getServerSnapshot);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const silent = s.master === 0 || (!s.music && !s.sfx);

  return (
    <div className={styles.popAnchor} ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={styles.iconBtn}
        aria-label="Sound settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Sound settings"
        onClick={() => {
          audio.unlock();
          audio.sfx("click");
          setOpen((v) => !v);
        }}
      >
        {silent ? <IconVolumeOff /> : <IconVolume />}
      </button>
      {open && (
        <div className={styles.popover} role="dialog" aria-label="Sound settings">
          <h2 className={styles.popTitle}>Sound</h2>
          <Row label="Master volume" value={s.master} onValue={(v) => audio.update({ master: v })} />
          <Row
            label="Background music"
            on={s.music}
            toggleLabel="Background music"
            onToggle={() => {
              audio.update({ music: !s.music });
              audio.unlock();
            }}
            value={s.musicVolume}
            onValue={(v) => audio.update({ musicVolume: v })}
          />
          <Row
            label="Sound effects"
            on={s.sfx}
            toggleLabel="Sound effects"
            onToggle={() => {
              audio.update({ sfx: !s.sfx });
              audio.unlock();
            }}
            value={s.sfxVolume}
            onValue={(v) => audio.update({ sfxVolume: v })}
          />
        </div>
      )}
    </div>
  );
}
