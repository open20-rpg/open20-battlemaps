import { drawnEntities } from "../map/model/rooms"
import { decodeWeights, TERRAIN_SLOTS, type TerrainData } from "../map/model/terrain"
import { type AssetSelection } from "../tools/params"
import { type BrushStroke, type MapEntity, type Vec2 } from "../map/model/types"
import { type GeneratedMap } from "./generate"
import { type GeneratorKit } from "./canvas"

/**
 * A plan of a generated map: every thing in it as a flat shape, in a color
 * that says what it's made of. Drawn at once, with no texture to load.
 */

/** By what an asset's name says, the first that matches. */
const COLORS: [RegExp, string][] = [
  [/lava|ember|molten|glowing/i, "#c8511f"],
  [/snow|frost|slush|permafrost/i, "#dfe7ec"],
  [/\bice\b|\bicy|glacier|frozen/i, "#9cc3dc"],
  [/carpet|red /i, "#8e2f32"],
  [/fey|bluebell|lavender/i, "#3f7f88"],
  [/autumn|yellow leaves|savanna|dry grass/i, "#a99a48"],
  [/sandstone/i, "#c2a06b"],
  [/flagstone|ashlar|cobble|slab|rubble|mossy stones/i, "#85817a"],
  [/swamp|marsh|bog|muck|peat|fungal|mushroom/i, "#56673b"],
  [/hedge/i, "#3c6a2c"],
  [/grass|lawn|meadow|moss|leaves|clover|jungle|forest|hay|straw|thatch/i, "#6f9a48"],
  [/sand|dune|desert|beach|shell/i, "#d6b778"],
  [/volcanic|basalt|obsidian|shadow|ash\b|amethyst|scorched|burnt/i, "#3a3942"],
  [/plank|oak|wood|board|log|walnut|cherry|pine|mahogany|parquet|chevron|deck/i, "#9a6a3e"],
  [/dirt|earth|soil|mud|clay|cart|road|trail|footpath|field/i, "#7d5f43"],
  [/marble|white|limestone|abbey/i, "#c9c4b8"],
  [/terracotta|brick|clay tiles/i, "#a65a3c"],
  [/blue|slate/i, "#5f7288"],
  [/crystal/i, "#7466a8"],
]
const STONE = "#8b8780"

export const colorOf = (asset: string | undefined): string => {
  const name = asset?.split("/").slice(-2).join(" ") ?? ""
  return COLORS.find(([word]) => word.test(name))?.[1] ?? STONE
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

type Pen = CanvasRenderingContext2D

const picked = (e: MapEntity, param: string): string | undefined =>
  (e.params[param] as AssetSelection | undefined)?.assets[0]

function trace(g: Pen, points: readonly Vec2[] | undefined, closed: boolean): void {
  g.beginPath()
  points?.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)))
  if (closed) g.closePath()
}

function fill(g: Pen, e: MapEntity, color: string): void {
  trace(g, e.points, true)
  g.fillStyle = color
  g.fill()
}

function line(g: Pen, e: MapEntity, color: string, width: number): void {
  trace(g, e.points, e.closed === true)
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke()
}

/** Everything a brush went over, in one go: its strokes don't add up where they overlap. */
function brushed(g: Pen, strokes: readonly BrushStroke[], color: string, grow: number): void {
  g.strokeStyle = color
  for (const s of strokes) {
    if (s.erase) continue
    // A stroke of a single point is a dot: a line that goes nowhere draws nothing.
    trace(g, s.points.length > 1 ? s.points : [s.points[0], { ...s.points[0] }], false)
    g.lineWidth = 2 * (s.radius + grow)
    g.stroke()
  }
}

function terrain(g: Pen, map: GeneratedMap, data: TerrainData): void {
  const { width, height } = data
  const weights = decodeWeights(data.weights)
  const colors = data.slots.map((slot) => rgb(colorOf(slot ?? undefined)))
  const image = new ImageData(width, height)
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) {
      let v = 0
      for (let s = 0; s < TERRAIN_SLOTS; s++) v += weights[i * TERRAIN_SLOTS + s] * colors[s][c]
      image.data[i * 4 + c] = v / 255
    }
    image.data[i * 4 + 3] = 255
  }
  const sheet = document.createElement("canvas")
  sheet.width = width
  sheet.height = height
  sheet.getContext("2d")?.putImageData(image, 0, 0)
  g.save()
  // Terrains go left to right, as seen; the map, the other way around.
  g.scale(-1, 1)
  g.drawImage(sheet, -map.width, 0, map.width, map.height)
  g.restore()
}

const STONES = /boulder|rock|stone pile|stones|pebble|rubble/i
const PLANTS = /tree|bush|shrub|pine|oak|willow|palm|fern|birch|cypress/i

function object(g: Pen, e: MapEntity, kit: GeneratorKit): void {
  const name = (e.params.asset as string).replace(/^.*?objects\//, "").replace(/\.webp$/, "")
  const box = kit.box(name)
  const scale = e.scale ?? 1
  const [w, h] = [(box?.bw ?? 0.6) * scale, (box?.bh ?? 0.6) * scale]
  // Nothing smaller would be seen.
  if (Math.max(w, h) < 0.7) return
  g.save()
  g.translate(e.position.x, e.position.y)
  g.rotate((-e.rotation * Math.PI) / 180)
  g.beginPath()
  const plant = PLANTS.test(name)
  const stone = STONES.test(name)
  if (plant || stone) g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
  else g.rect(-w / 2, -h / 2, w, h)
  g.fillStyle = plant ? "#3f6b34c0" : stone ? "#7f7c78c0" : "#2e221ab0"
  g.fill()
  g.restore()
}

/** How each kind of thing is drawn, by the tool that places it. */
const DRAW: Record<string, (g: Pen, e: MapEntity, map: GeneratedMap, kit: GeneratorKit) => void> = {
  terrainBrush: (g, e, map) => terrain(g, map, e.params.terrain as TerrainData),
  build: (g, e) => fill(g, e, colorOf(picked(e, "floor"))),
  pattern: (g, e) => {
    const tint = e.params.customColor as string
    const texture = picked(e, "pattern")
    // Dyed, its color says more than what it's woven of; greys only shade it.
    const [r, green, b] = rgb(tint)
    const dyed = Math.max(r, green, b) - Math.min(r, green, b) > 40
    fill(g, e, texture && !dyed ? colorOf(texture) : tint)
  },
  water: (g, e) => fill(g, e, e.params.deepColor as string),
  roof: (g, e) => {
    fill(g, e, colorOf(picked(e, "roof")))
    line(g, { ...e, closed: true }, "#00000060", 0.2)
  },
  wall: (g, e) => line(g, e, /hedge/i.test(picked(e, "wall") ?? "") ? "#2f5523" : "#26221f", 0.35),
  path: (g, e) => {
    const asset = e.params.asset as string
    if (/shadow|foam/i.test(asset)) return
    line(g, e, colorOf(asset), (e.params.width as number) * 0.8)
  },
  material: (g, e) => brushed(g, e.strokes ?? [], colorOf(picked(e, "material")), 0),
  cave: (g, e) => {
    brushed(g, e.strokes ?? [], "#26221f", 0.3)
    brushed(g, e.strokes ?? [], colorOf(picked(e, "style")), 0)
  },
  portal: (g, e) => {
    g.save()
    g.translate(e.position.x, e.position.y)
    g.rotate((-e.rotation * Math.PI) / 180)
    g.fillStyle = "#d9a45b"
    g.fillRect(-0.5, -0.17, 1, 0.34)
    g.restore()
  },
  object: (g, e, _map, kit) => object(g, e, kit),
}

/** Draws the map's plan on `canvas`, at most `side` pixels long. */
export function drawPreview(
  canvas: HTMLCanvasElement,
  map: GeneratedMap,
  kit: GeneratorKit,
  side: number,
): void {
  const g = canvas.getContext("2d")
  if (!g) return
  const k = side / Math.max(map.width, map.height)
  canvas.width = Math.round(map.width * k)
  canvas.height = Math.round(map.height * k)
  g.setTransform(-k, 0, 0, k, canvas.width, 0)
  g.lineCap = "round"
  g.lineJoin = "round"
  const main = map.levels[0].id
  const seen = drawnEntities(map.entities).filter((e) => e.level === main)
  // By layer, as the map draws them; things on the same one keep their order.
  for (const e of [...seen].sort((a, b) => a.layer - b.layer)) DRAW[e.toolId]?.(g, e, map, kit)
  g.globalCompositeOperation = "multiply"
  g.fillStyle = map.ambient
  g.fillRect(0, 0, map.width, map.height)
  g.globalCompositeOperation = "source-over"
}
