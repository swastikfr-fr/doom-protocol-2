import { useEffect, useState } from "react";

const GLYPHS = "▓▒░#/\\<>01";

/**
 * Reveals `text` like an incoming transmission: characters resolve left to right
 * out of scrambled glyphs. Returns "" until `active`, and the full text at once
 * when `reduced` is set. Spaces and slashes are never scrambled so the layout
 * does not jump.
 */
export function useDecodeText(text, active, reduced, { delay = 380, duration = 1100 } = {}) {
  const [out, setOut] = useState("");

  useEffect(() => {
    if (!active) {
      setOut("");
      return undefined;
    }
    if (reduced) {
      setOut(text);
      return undefined;
    }
    let frame = 0;
    let lastPaint = 0;
    const start = performance.now();
    const tick = (now) => {
      const t = now - start - delay;
      if (t >= duration) {
        setOut(text);
        return;
      }
      if (t >= 0 && now - lastPaint > 45) {
        lastPaint = now;
        const locked = Math.floor((t / duration) * text.length);
        let s = "";
        for (let i = 0; i < text.length; i += 1) {
          const ch = text[i];
          s += i < locked || ch === " " || ch === "/" ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
        setOut(s);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text, active, reduced, delay, duration]);

  return out;
}
