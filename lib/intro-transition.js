/**
 * Timing for the hand-off from the intro video to the title card.
 *
 * Everything is expressed as "seconds remaining in the video" so the picture can
 * never drift away from the footage. The numbers were measured on
 * public/video/doom-intro.mp4 (25.61s long): its last picture is on screen until
 * 24.93s, then it hard-cuts to pure black for the final ~0.68s.
 *
 *   remaining 2.20s  ARMED   letterbox bars close, camera pushes in, embers start
 *                            rising (they continue the fire in the last shot)
 *   remaining 0.72s  GATHER  the cut to black: the embers are drawn to the centre
 *                            and turn from orange to verdigris
 *   remaining 0.04s  IGNITE  the point of light detonates; the title is revealed
 *
 * If you swap the video, re-measure the moment its last picture ends and set
 * GATHER_REMAINING to (duration - that moment). A quick way to find it:
 *   ffmpeg -i video.mp4 -vf "blackdetect=d=0.2:pix_th=0.1" -an -f null -
 */
export const ARM_REMAINING = 2.2;
export const GATHER_REMAINING = 0.72;
export const IGNITE_REMAINING = 0.04;

/** How long the exit animation (bars slamming shut) runs before the chat mounts. */
export const EXIT_MS = 950;
/** The button takes keyboard focus once it has faded in (ms after the title ignites). */
export const CTA_FOCUS_MS = 2400;

const ORDER = ["video", "armed", "gather", "ignite"];

/** Position of a stage in the sequence; the sequence only ever moves forward. */
export function stageRank(stage) {
  const i = ORDER.indexOf(stage);
  return i < 0 ? 0 : i;
}

/**
 * Which stage the transition should be in, given the seconds left in the video.
 * With `reduced` (calm version) the only stage is the final one: no bars, embers,
 * push-in or flashes, just the title fading in once the video has finished.
 */
export function transitionStage(remaining, { reduced = false } = {}) {
  if (!Number.isFinite(remaining)) return "video";
  if (remaining <= IGNITE_REMAINING) return "ignite";
  if (reduced) return "video";
  if (remaining <= GATHER_REMAINING) return "gather";
  if (remaining <= ARM_REMAINING) return "armed";
  return "video";
}
