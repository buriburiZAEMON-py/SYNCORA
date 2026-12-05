/**
 * The intro's last move: the big glowing "SYNCORA." flies into the login card
 * and lands exactly on the card's title. This works out that move (FLIP style):
 * how far to shift the big word and how much to shrink it.
 */

export type Box = { left: number; top: number; width: number; height: number };

export type Glide = { dx: number; dy: number; scale: number };

const center = (b: Box) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });

/**
 * @param from      where the big intro word sits now (untransformed)
 * @param to        where the card title sits
 * @param fromFont  the big word's font size in px
 * @param toFont    the card title's font size in px
 */
export function computeGlide(from: Box, to: Box, fromFont: number, toFont: number): Glide | null {
  if (!(fromFont > 0) || !(toFont > 0)) return null;
  const values = [
    from.left,
    from.top,
    from.width,
    from.height,
    to.left,
    to.top,
    to.width,
    to.height,
  ];
  if (!values.every(Number.isFinite)) return null;

  const a = center(from);
  const b = center(to);
  return { dx: b.x - a.x, dy: b.y - a.y, scale: toFont / fromFont };
}
