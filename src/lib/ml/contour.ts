/** Marching squares: line segments where a sampled field crosses `level`. */
export function isoSegments(
  field: Float32Array | Float64Array,
  nx: number,
  ny: number,
  level: number,
): [number, number, number, number][] {
  const segs: [number, number, number, number][] = [];
  const v = (i: number, j: number) => field[j * nx + i] - level;
  const lerp = (a: number, b: number) => a / (a - b);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      const pts: [number, number][] = [];
      if ((a > 0) !== (b > 0)) pts.push([i + lerp(a, b), j]);
      if ((b > 0) !== (c > 0)) pts.push([i + 1, j + lerp(b, c)]);
      if ((c > 0) !== (d > 0)) pts.push([i + 1 - lerp(c, d), j + 1]);
      if ((d > 0) !== (a > 0)) pts.push([i, j + 1 - lerp(d, a)]);
      if (pts.length === 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
      else if (pts.length === 4) {
        segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
        segs.push([pts[2][0], pts[2][1], pts[3][0], pts[3][1]]);
      }
    }
  }
  return segs;
}
