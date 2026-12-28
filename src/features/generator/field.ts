import { TEXELS_PER_TILE } from "../map/model/terrain"

/**
 * How far (tiles) each spot of the map is from the nearest one that's
 * `inside`: 0 in it. Good to about a tenth.
 */
export function distanceField(
  width: number,
  height: number,
  inside: (x: number, y: number) => boolean,
): (x: number, y: number) => number {
  const w = width * TEXELS_PER_TILE
  const h = height * TEXELS_PER_TILE
  const d = new Float32Array(w * h).fill(1e6)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (inside((i + 0.5) / TEXELS_PER_TILE, (j + 0.5) / TEXELS_PER_TILE)) d[j * w + i] = 0
  const relax = (at: number, i: number, j: number, di: number, dj: number, cost: number) => {
    const [x, y] = [i + di, j + dj]
    if (x < 0 || y < 0 || x >= w || y >= h) return
    d[at] = Math.min(d[at], d[y * w + x] + cost)
  }
  const steps: [number, number, number][] = [
    [-1, 0, 1],
    [0, -1, 1],
    [-1, -1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-2, -1, Math.sqrt(5)],
    [-1, -2, Math.sqrt(5)],
    [1, -2, Math.sqrt(5)],
    [2, -1, Math.sqrt(5)],
  ]
  // Twice over: down and to the right, then back up.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      for (const [di, dj, cost] of steps) relax(j * w + i, i, j, di, dj, cost)
  for (let j = h - 1; j >= 0; j--)
    for (let i = w - 1; i >= 0; i--)
      for (const [di, dj, cost] of steps) relax(j * w + i, i, j, -di, -dj, cost)
  return (x, y) => {
    const i = Math.min(w - 1, Math.max(0, Math.floor(x * TEXELS_PER_TILE)))
    const j = Math.min(h - 1, Math.max(0, Math.floor(y * TEXELS_PER_TILE)))
    return d[j * w + i] / TEXELS_PER_TILE
  }
}
