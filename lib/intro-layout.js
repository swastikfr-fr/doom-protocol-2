/**
 * Comic-page geometry for the intro.
 *
 * Every panel is a rectangle in a *sheared* space: x_screen = u - k * (y - 50).
 * Because one shear is applied to everything, all panel edges lean at exactly
 * the same angle and every gutter keeps a constant width, which is what makes a
 * slanted page read as designed rather than randomly skewed.
 *
 * u is in vw, y in vh, k in vw per vh. A rect is [u0, u1, y0, y1].
 */

const fix = (n) => Number(n.toFixed(3));

export function rectStyle([u0, u1, y0, y1], k) {
  const shift = (y) => -k * (y - 50);
  const TLx = u0 + shift(y0);
  const TRx = u1 + shift(y0);
  const BRx = u1 + shift(y1);
  const BLx = u0 + shift(y1);
  const minX = Math.min(TLx, BLx);
  const maxX = Math.max(TRx, BRx);
  const width = maxX - minX;
  const pct = (x) => fix(((x - minX) / width) * 100);
  // The same polygon as SVG points (viewBox 0 0 100 100), used to draw the inked outline.
  const points = `${pct(TLx)},0 ${pct(TRx)},0 ${pct(BRx)},100 ${pct(BLx)},100`;
  return {
    points,
    left: `${fix(minX)}vw`,
    top: `${y0}vh`,
    width: `${fix(width)}vw`,
    height: `${fix(y1 - y0)}vh`,
    clipPath: `polygon(${pct(TLx)}% 0%, ${pct(TRx)}% 0%, ${pct(BRx)}% 100%, ${pct(BLx)}% 100%)`,
  };
}

export const LAYOUTS = {
  landscape: {
    k: 0.075,
    flurry: [
      [3, 30, 7, 50],
      [62, 95, 50, 93],
      [30, 66, 30, 64],
      [64, 94, 6, 44],
      [5, 36, 56, 94],
      [38, 62, 64, 95],
      [26, 74, 8, 78],
    ],
    page: [
      [-4, 33.2, -4, 104],
      [34.4, 66.2, -4, 45.2],
      [67.4, 104, -4, 57],
      [34.4, 66.2, 46.8, 104],
      [67.4, 104, 58.6, 104],
    ],
    inset: [
      [4, 40, 54, 96],
      [60, 96, 8, 52],
    ],
    hero: [30.5, 69.5, -4, 104],
  },
  portrait: {
    k: 0.09,
    flurry: [
      [4, 52, 6, 28],
      [46, 96, 60, 82],
      [8, 92, 34, 56],
      [50, 96, 8, 30],
      [4, 50, 62, 86],
      [20, 80, 84, 96],
      [10, 90, 14, 70],
    ],
    page: [
      [-4, 60, -4, 30],
      [61.4, 104, -4, 30],
      [-4, 38, 31.2, 62],
      [39.4, 104, 31.2, 62],
      [-4, 104, 63.2, 104],
    ],
    inset: [
      [4, 62, 62, 90],
      [38, 96, 10, 36],
    ],
    hero: [-4, 104, -4, 104],
  },
};

export function layoutStyles(name) {
  const l = LAYOUTS[name];
  return {
    flurry: l.flurry.map((r) => rectStyle(r, l.k)),
    page: l.page.map((r) => rectStyle(r, l.k)),
    inset: l.inset.map((r) => rectStyle(r, l.k)),
    hero: rectStyle(l.hero, l.k),
  };
}
