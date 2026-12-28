import { type Vec2 } from "../map/model/types"
import { rectPoints, type Rect } from "../rooms/shapes"
import { Canvas, LAYERS, smooth, type GeneratorKit } from "./canvas"
import { LEVEL, type MapDraft } from "./dungeon"
import { type RoomChoice } from "./dungeonThemes"
import { type Resolved } from "./options"
import { type Rng } from "./rng"

/** Mazes: corridors two tiles wide on a grid, with chambers, traps and dead ends. */

interface MazeTheme {
  wall: string
  floor: string | null
  fine: string
  rock: { far: string; near: string }
  around: string[]
  gate: string
  door: string
  ambient: string
  torch: { item: string; color: string }
  litter: string[]
  finds: string[]
  traps: string[]
  middle: RoomChoice[]
  rooms: RoomChoice[]
}

const TRAPS = [
  "Dungeon/Pit Trap",
  "Dungeon/Spike Trap",
  "Dungeon/Pressure Plate",
  "Dungeon/Bear Trap",
]

export const MAZE_THEMES: Record<string, MazeTheme> = {
  stone: {
    wall: "White Ashlar Wall",
    floor: "Rough Stone",
    fine: "Grey Flagstones",
    rock: { far: "Shadow Ground", near: "Granite Ground" },
    around: ["Variants/Rock Cluster", "Cave and Ruins/Rock Formation"],
    gate: "Portcullis",
    door: "Stone Arch",
    ambient: "#b9b6c2",
    torch: { item: "Cave and Ruins/Wall Torch", color: "#ffb060" },
    litter: ["Cave and Ruins/Rubble Small", "Magic and Alchemy/Bones", "Dungeon/Blood Stain"],
    finds: [
      "Essentials/Chest",
      "Dungeon/Skeleton",
      "Dungeon/Skull Pile",
      "Essentials/Barrel",
      "Cave and Ruins/Broken Pottery",
    ],
    traps: TRAPS,
    middle: [
      { id: "treasury", props: [{ variant: "royal" }] },
      { id: "arena", props: [{ variant: "beast" }] },
    ],
    rooms: [
      { id: "puzzle-room", props: [{ variant: "stone" }] },
      { id: "crypt", props: [{ variant: "stone" }] },
      { id: "torture-chamber", props: [{ variant: "stone" }] },
      { id: "guard-post", props: [{ variant: "red", roof: false }] },
    ],
  },
  hedge: {
    wall: "Hedge",
    floor: null,
    fine: "Limestone Slabs",
    rock: { far: "Deep Green Grass", near: "Mowed Lawn" },
    around: ["Trees/Oak Tree", "Trees/Forest Tree", "Variants/Oak Tree (Large)", "Essentials/Bush"],
    gate: "Iron Gate",
    door: "Wooden Arch",
    ambient: "#ffffff",
    torch: { item: "Decor and Castle/Garden Lantern", color: "#ffd79a" },
    litter: [
      "Nature/White Flowers",
      "Nature/Grass Tuft",
      "Nature/Clover",
      "Nature/Yellow Flowers",
      "Nature/Fallen Leaves",
    ],
    finds: [
      "Stone and Fountains/Statue",
      "Decor and Castle/Garden Bench",
      "Decor and Castle/Topiary Ball",
      "Stone and Fountains/Birdbath",
      "Decor and Castle/Sundial",
    ],
    traps: ["Dungeon/Pit Trap", "Dungeon/Bear Trap", "Nature/Red Mushrooms"],
    middle: [
      {
        id: "garden",
        props: [
          { variant: "formal", center: "fountain", hedge: false },
          { variant: "rose", center: "gazebo", hedge: false },
        ],
      },
    ],
    rooms: [
      {
        id: "garden",
        props: [
          { variant: "green", center: "statue", hedge: false },
          { variant: "rose", center: "statue", hedge: false },
        ],
      },
    ],
  },
  ice: {
    wall: "Blue Ice Wall",
    floor: "Ice Floor",
    fine: "Granite Slabs",
    rock: { far: "Snow", near: "Icy Snow" },
    around: [
      "Variants/Snowy Pine",
      "Variants/Rock (Pale)",
      "Cave and Ruins/White Crystal Formation",
    ],
    gate: "Portcullis",
    door: "Stone Arch",
    ambient: "#a8b4d0",
    torch: { item: "Cave and Ruins/Blue Fire Brazier Iron", color: "#9fd0ff" },
    litter: [
      "Magic and Alchemy/Blue Crystals",
      "Cave and Ruins/Rubble Small",
      "Shading and Foliage/Ground Cracks 2",
    ],
    finds: [
      "Dungeon/Skeleton",
      "Essentials/Chest",
      "Cave and Ruins/Blue Crystal Formation",
      "Cave and Ruins/White Crystal Formation",
    ],
    traps: ["Dungeon/Pit Trap", "Dungeon/Spike Trap"],
    middle: [
      { id: "throne-room", props: [{ variant: "blue", windows: false }] },
      { id: "treasury", props: [{ variant: "royal" }] },
    ],
    rooms: [
      { id: "crypt", props: [{ variant: "noble" }] },
      { id: "puzzle-room", props: [{ variant: "stone" }] },
      { id: "chapel", props: [{ variant: "light", roof: false, windows: false }] },
    ],
  },
  crypt: {
    wall: "White Stone Wall",
    floor: "Granite Slabs",
    fine: "Slate Slabs",
    rock: { far: "Shadow Ground", near: "Cave Dirt" },
    around: ["Variants/Rock Cluster", "Cave and Ruins/Rock Formation"],
    gate: "Dark Portcullis",
    door: "Pointed Stone Arch",
    ambient: "#b0afc2",
    torch: { item: "Cave and Ruins/Green Fire Brazier", color: "#9df0a8" },
    litter: [
      "Dungeon/Skull Pile",
      "Magic and Alchemy/Bones",
      "Shops and Graveyard/Bone Scatter",
      "Cave and Ruins/Melted Candles",
    ],
    finds: [
      "Stone and Fountains/Sarcophagus",
      "Shops and Graveyard/Open Coffin",
      "Dungeon/Skeleton",
      "Essentials/Chest",
    ],
    traps: TRAPS,
    middle: [{ id: "necromancer-lair", props: [{ variant: "green" }] }],
    rooms: [
      { id: "crypt", props: [{ variant: "stone" }, { variant: "ruined" }] },
      { id: "ossuary", props: [{ variant: "old" }, { variant: "cursed" }] },
      { id: "ritual-chamber", props: [{ variant: "blood", round: false }] },
    ],
  },
}

const CELL = 2
const MARGIN = 3
/** In cells. */
const SIZES: Record<string, { w: number; h: number }> = {
  small: { w: 15, h: 11 },
  medium: { w: 21, h: 15 },
  large: { w: 29, h: 21 },
  huge: { w: 39, h: 29 },
}
const STEPS = [
  { x: 0, y: -1, rot: 0 },
  { x: 1, y: 0, rot: 90 },
  { x: 0, y: 1, rot: 180 },
  { x: -1, y: 0, rot: 270 },
]

interface Chamber extends Rect {
  choice: RoomChoice
  doors: Vec2[]
}

export function makeMaze(o: Resolved, kit: GeneratorKit, rng: Rng): MapDraft {
  const { picks } = o
  const t = MAZE_THEMES[picks.theme] ?? MAZE_THEMES.stone
  const usual = SIZES[picks.size] ?? SIZES.medium
  const nx = o.custom ? Math.floor((o.custom.width - 2 * MARGIN) / CELL) : usual.w
  const ny = o.custom ? Math.floor((o.custom.height - 2 * MARGIN) / CELL) : usual.h
  const [w, h] = [
    o.custom?.width ?? nx * CELL + 2 * MARGIN,
    o.custom?.height ?? ny * CELL + 2 * MARGIN,
  ]
  const dice = rng.fork("layout")
  const chambers = placeChambers(t, nx, ny, picks.chambers, kit, dice)
  const { open, ends, entrance } = carve(nx, ny, chambers, dice)

  const c = new Canvas(w, h, rng, kit, LEVEL)
  const p = (x: number, y: number): Vec2 => ({ x: MARGIN + x * CELL, y: MARGIN + y * CELL })
  const whole = { x: MARGIN, y: MARGIN, w: nx * CELL, h: ny * CELL }
  const off = (x: number, y: number) =>
    Math.max(whole.x - x, whole.y - y, x - whole.x - whole.w, y - whole.y - whole.h)
  const n = c.noise("rock", 2.4)
  c.paint(t.rock.far, 1)
  c.paint(t.rock.near, (x, y) => 1 - smooth(0.6, 2.2, off(x, y) + (n(x, y) - 0.5) * 1.6))
  if (t.floor) c.floor(rectPoints(whole), t.floor)
  c.takeRect(whole.x - 0.6, whole.y - 0.6, whole.w + 1.2, whole.h + 1.2)
  for (const line of wallRuns(nx, ny, open, chambers))
    c.wall(
      line.map((q) => p(q.x, q.y)),
      t.wall,
    )
  const way = p(entrance + 0.5, ny)
  c.portal(t.gate, way, 0)
  if (!t.floor) c.path([way, { x: way.x, y: h + 1 }], "Gravel Path", 1.8)
  else {
    c.floor(rectPoints({ x: way.x - 1, y: way.y, w: 2, h: MARGIN + 1 }), t.floor)
    for (const s of [-1, 1])
      c.wall(
        [
          { x: way.x + s, y: way.y },
          { x: way.x + s, y: h + 1 },
        ],
        t.wall,
      )
  }
  c.takeRect(way.x - 1.4, way.y, 2.8, MARGIN)

  const furnish = rng.fork("rooms")
  for (const r of chambers) {
    const at = p(r.x, r.y)
    const outline = rectPoints({ ...at, w: r.w * CELL, h: r.h * CELL })
    c.room(r.choice.id, outline, {
      seed: furnish.int(1, 99999),
      props: r.choice.props && furnish.pick(r.choice.props),
      openings: r.doors.map((d) => ({ at: p(d.x, d.y), item: t.door, width: 1, clear: 1.4 })),
      wall: t.wall,
      floor: t.floor ? t.fine : false,
    })
  }
  scatter(c, t, { nx, ny, open, ends, chambers, p }, picks.traps)
  for (let i = 0; i < (w + h) * 3; i++) {
    const at = { x: dice.range(0, w), y: dice.range(0, h) }
    c.stand(
      dice.pick(t.around),
      at,
      { rot: dice.range(0, 360), scale: dice.range(0.7, 1.1), layer: LAYERS.high },
      0.05,
    )
  }
  const ambient = { bright: "#ffffff", dark: "#5a5a6a" }[picks.light] ?? t.ambient
  return { canvas: c, ambient }
}

function placeChambers(
  t: MazeTheme,
  nx: number,
  ny: number,
  amount: string,
  kit: GeneratorKit,
  rng: Rng,
): Chamber[] {
  if (amount === "none") return []
  const out: Chamber[] = []
  const sized = (choice: RoomChoice, most: number) => {
    const size = kit.recipe(choice.id)?.loaded.recipe.size.default
    if (!size) return null
    const fit = (v: number, room: number) =>
      Math.min(most, Math.max(3, Math.min(room, Math.round(v / CELL))))
    return { w: fit(size[0], Math.floor(nx / 2.6)), h: fit(size[1], Math.floor(ny / 2.2)) }
  }
  const heart = rng.pick(t.middle)
  const core = sized(heart, 6)
  if (core)
    out.push({
      x: Math.floor((nx - core.w) / 2),
      y: Math.floor((ny - core.h) / 2),
      ...core,
      choice: heart,
      doors: [],
    })
  const more = Math.round(((nx * ny) / 85) * (amount === "many" ? 2 : 1))
  let left: RoomChoice[] = []
  for (let i = 0; i < more; i++) {
    if (left.length === 0) left = rng.shuffle(t.rooms)
    const choice = left.pop()
    const size = choice && sized(choice, 4)
    if (!choice || !size) continue
    for (let k = 0; k < 50; k++) {
      const r = { x: rng.int(1, nx - size.w - 1), y: rng.int(1, ny - size.h - 1), ...size }
      if (
        out.some(
          (q) =>
            r.x < q.x + q.w + 1 &&
            r.x + r.w + 1 > q.x &&
            r.y < q.y + q.h + 1 &&
            r.y + r.h + 1 > q.y,
        )
      )
        continue
      out.push({ ...r, choice, doors: [] })
      break
    }
  }
  return out
}

const inside = (r: Rect, x: number, y: number) =>
  x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h

/** Which walls between cells are open. Every cell can be reached; some dead ends are opened up. */
function carve(nx: number, ny: number, chambers: Chamber[], rng: Rng) {
  const open = new Set<string>()
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < nx && y < ny && !chambers.some((r) => inside(r, x, y))
  const link = (x: number, y: number, k: number) => {
    open.add(`${x},${y},${k}`)
    open.add(`${x + STEPS[k].x},${y + STEPS[k].y},${(k + 2) % 4}`)
  }
  const entrance = rng.int(Math.floor(nx * 0.3), Math.floor(nx * 0.7))
  const seen = new Set<number>([(ny - 1) * nx + entrance])
  const stack: [number, number, number][] = [[entrance, ny - 1, 0]]
  while (stack.length > 0) {
    const [x, y, came] = stack[stack.length - 1]
    const ways = STEPS.map((_, k) => k).filter((k) => {
      const [i, j] = [x + STEPS[k].x, y + STEPS[k].y]
      return free(i, j) && !seen.has(j * nx + i)
    })
    if (ways.length === 0) {
      stack.pop()
      continue
    }
    // Straight on more often than not: long corridors read better than zigzags.
    const k = ways.includes(came) && rng.chance(0.35) ? came : rng.pick(ways)
    link(x, y, k)
    seen.add((y + STEPS[k].y) * nx + x + STEPS[k].x)
    stack.push([x + STEPS[k].x, y + STEPS[k].y, k])
  }
  for (const r of chambers) {
    const sides: Vec2[][] = [[], [], [], []]
    for (let x = r.x; x < r.x + r.w; x++) {
      if (free(x, r.y - 1)) sides[0].push({ x: x + 0.5, y: r.y })
      if (free(x, r.y + r.h)) sides[2].push({ x: x + 0.5, y: r.y + r.h })
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      if (free(r.x + r.w, y)) sides[1].push({ x: r.x + r.w, y: y + 0.5 })
      if (free(r.x - 1, y)) sides[3].push({ x: r.x, y: y + 0.5 })
    }
    // The front first: recipes leave room there.
    const usable = [sides[2], ...rng.shuffle([sides[0], sides[1], sides[3]])].filter(
      (s) => s.length > 0,
    )
    r.doors = usable.slice(0, r === chambers[0] ? 2 : 1).map((s) => s[Math.floor(s.length / 2)])
  }
  const count = (x: number, y: number) => STEPS.filter((_, k) => open.has(`${x},${y},${k}`)).length
  const ends: { x: number; y: number; rot: number }[] = []
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      if (!free(x, y) || count(x, y) !== 1 || (x === entrance && y === ny - 1)) continue
      const shut = STEPS.map((_, k) => k).filter(
        (k) => !open.has(`${x},${y},${k}`) && free(x + STEPS[k].x, y + STEPS[k].y),
      )
      if (shut.length > 0 && rng.chance(0.35)) link(x, y, rng.pick(shut))
      else {
        const way = STEPS.findIndex((_, k) => open.has(`${x},${y},${k}`))
        ends.push({ x, y, rot: STEPS[(way + 2) % 4].rot })
      }
    }
  }
  return { open, ends, entrance }
}

/** The closed walls, as few and as long as can be (in cells). */
function wallRuns(nx: number, ny: number, open: Set<string>, chambers: Chamber[]): Vec2[][] {
  const within = (x: number, y: number) => chambers.findIndex((r) => inside(r, x, y))
  const out: Vec2[][] = []
  const runs = (
    n: number,
    m: number,
    shut: (i: number, j: number) => boolean,
    at: (i: number, j: number) => Vec2,
  ) => {
    for (let j = 0; j <= m; j++) {
      let from = -1
      for (let i = 0; i <= n; i++) {
        const wall = i < n && shut(i, j)
        if (wall && from < 0) from = i
        if (!wall && from >= 0) {
          out.push([at(from, j), at(i, j)])
          from = -1
        }
      }
    }
  }
  // A chamber draws its own walls.
  const bounds = (a: number, b: number) => a >= 0 || b >= 0
  runs(
    nx,
    ny,
    (x, y) => !bounds(within(x, y - 1), within(x, y)) && !open.has(`${x},${y},0`),
    (x, y) => ({ x, y }),
  )
  runs(
    ny,
    nx,
    (y, x) => !bounds(within(x - 1, y), within(x, y)) && !open.has(`${x},${y},3`),
    (y, x) => ({ x, y }),
  )
  return out
}

interface Grid {
  nx: number
  ny: number
  open: Set<string>
  ends: { x: number; y: number; rot: number }[]
  chambers: Chamber[]
  p: (x: number, y: number) => Vec2
}

function scatter(c: Canvas, t: MazeTheme, g: Grid, traps: string): void {
  const rng = c.rng.fork("scatter")
  const used = new Set<string>()
  const atDoor = (x: number, y: number) =>
    g.chambers.some((r) =>
      r.doors.some((d) => Math.abs(d.x - x - 0.5) < 1.1 && Math.abs(d.y - y - 0.5) < 1.1),
    )
  for (const e of g.ends) {
    used.add(`${e.x},${e.y}`)
    if (!rng.chance(0.75) || atDoor(e.x, e.y)) continue
    const name = rng.pick(t.finds)
    const size = c.size(name)
    const scale = Math.min(1, 1.45 / size.w, 1.5 / size.h)
    const r = (e.rot * Math.PI) / 180
    const back = CELL / 2 - 0.22 - (size.h * scale) / 2
    const m = g.p(e.x + 0.5, e.y + 0.5)
    c.object(
      name,
      { x: m.x + Math.sin(r) * back, y: m.y - Math.cos(r) * back },
      { rot: e.rot, scale },
    )
  }
  const cells = rng.shuffle(
    Array.from({ length: g.nx * g.ny }, (_, i) => ({
      x: i % g.nx,
      y: Math.floor(i / g.nx),
    })).filter(
      ({ x, y }) =>
        !g.chambers.some((r) => inside(r, x, y)) && !used.has(`${x},${y}`) && !atDoor(x, y),
    ),
  )
  const lit: Vec2[] = []
  for (const { x, y } of cells) {
    const m = g.p(x + 0.5, y + 0.5)
    const shut = STEPS.filter((_, k) => !g.open.has(`${x},${y},${k}`))
    if (shut.length === 0 || lit.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < 7)) continue
    const wall = rng.pick(shut)
    const off = CELL / 2 - 0.14 - c.size(t.torch.item).h / 2
    const at = { x: m.x + wall.x * off, y: m.y + wall.y * off }
    c.object(t.torch.item, at, { rot: wall.rot, layer: LAYERS.mid })
    if (t.ambient !== "#ffffff") c.light(at, { range: 5, intensity: 0.65, color: t.torch.color })
    lit.push(m)
    used.add(`${x},${y}`)
  }
  let left = Math.round((g.nx * g.ny * ({ none: 0, some: 1, many: 3 }[traps] ?? 1)) / 42)
  for (const { x, y } of cells) {
    if (used.has(`${x},${y}`)) continue
    const m = g.p(x + 0.5, y + 0.5)
    if (left > 0) {
      const name = rng.pick(t.traps)
      const scale = Math.min(1, 1.4 / Math.max(c.size(name).w, c.size(name).h))
      c.object(name, m, { scale, rot: rng.pick([0, 90, 180, 270]) })
      left--
    } else if (rng.chance(0.3)) {
      const name = rng.pick(t.litter)
      const at = { x: m.x + rng.range(-0.35, 0.35), y: m.y + rng.range(-0.35, 0.35) }
      const scale = Math.min(0.9, 1 / Math.max(c.size(name).w, c.size(name).h))
      c.object(name, at, { rot: rng.range(0, 360), scale })
    }
    used.add(`${x},${y}`)
  }
}
